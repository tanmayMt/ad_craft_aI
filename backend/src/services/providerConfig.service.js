'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { runtime, applySettingsRow, maskSecret } = require('../config/runtime');
const { clearProviderCache } = require('../providers/factory');
const { AppError } = require('../utils/AppError');
const {
  VERIFIED_MODELS,
  findVerified,
  validateModelIdFormat,
  sanitizeCapabilities,
  defaultModelId,
  modelBelongsToProvider,
} = require('../providers/modelCatalog');
const { verifyReplicateAccount } = require('./replicateMonitor.service');
const { getAllCreditStatuses } = require('./freeCredits.service');
const { ensureSettings } = require('./settings.service');

const SETTINGS_ID = 'default';

async function writeAudit(adminUserId, action, details) {
  return prisma.providerConfigAudit.create({
    data: {
      adminUserId: adminUserId || null,
      action,
      details: details || {},
    },
  });
}

async function seedVerifiedModels() {
  for (const m of VERIFIED_MODELS) {
    await prisma.aiModelConfig.upsert({
      where: { provider_modelId: { provider: m.provider, modelId: m.modelId } },
      create: {
        provider: m.provider,
        modelId: m.modelId,
        displayName: m.displayName,
        kind: m.kind,
        enabled: true,
        verified: true,
        docsUrl: m.docsUrl,
        capabilities: m.capabilities,
        pricing: m.pricing,
        notes: m.notes || null,
      },
      update: {
        displayName: m.displayName,
        kind: m.kind,
        verified: true,
        docsUrl: m.docsUrl,
        capabilities: m.capabilities,
        pricing: m.pricing,
        notes: m.notes || null,
      },
    });
  }
}

async function ensureProviderConfig() {
  const settings = await ensureSettings();
  await seedVerifiedModels();

  // Seed model IDs into Admin settings only when unset (env bootstrap → Admin).
  // Never re-copy env paid flags into DB — that overwrote Admin "paid=false".
  const patch = {};
  if (!settings.activeImageModelId) {
    patch.activeImageModelId =
      (settings.imageProvider || 'replicate') === 'fal'
        ? env.falImageModel
        : env.replicateImageModel;
  }
  if (!settings.activeVideoModelId) {
    patch.activeVideoModelId =
      (settings.videoProvider || 'replicate') === 'fal'
        ? env.falVideoModel
        : env.replicateVideoModel;
  }

  let row = settings;
  if (Object.keys(patch).length) {
    row = await prisma.appSettings.update({
      where: { id: SETTINGS_ID },
      data: patch,
    });
  }
  applySettingsRow(row);
  return row;
}

function publicModel(row) {
  return {
    id: row.id,
    provider: row.provider,
    modelId: row.modelId,
    displayName: row.displayName,
    kind: row.kind,
    enabled: row.enabled,
    verified: row.verified,
    docsUrl: row.docsUrl,
    capabilities: row.capabilities,
    pricing: row.pricing,
    notes: row.notes,
    creditCost: row.creditCost,
    qualityTier: row.qualityTier,
    paidEligible: row.paidEligible,
    freeEligible: row.freeEligible,
    lastVerifiedAt: row.lastVerifiedAt,
    lastVerificationStatus: row.lastVerificationStatus,
    isDefault: row.isDefault,
    updatedAt: row.updatedAt,
  };
}

async function getActiveModel(kind) {
  await ensureProviderConfig();
  const provider = kind === 'video' ? runtime.videoProvider : runtime.imageProvider;
  const modelId = kind === 'video' ? runtime.videoModelId : runtime.imageModelId;
  const row = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider, modelId } },
  });
  if (row) return publicModel(row);
  const verified = findVerified(provider, modelId);
  if (verified) {
    return {
      id: null,
      provider: verified.provider,
      modelId: verified.modelId,
      displayName: verified.displayName,
      kind: verified.kind,
      enabled: true,
      verified: true,
      docsUrl: verified.docsUrl,
      capabilities: verified.capabilities,
      pricing: verified.pricing,
      notes: verified.notes,
    };
  }
  return {
    id: null,
    provider,
    modelId,
    displayName: modelId,
    kind,
    enabled: true,
    verified: false,
    docsUrl: null,
    capabilities: sanitizeCapabilities(provider, modelId, kind, {}),
    pricing: { paid: true, note: 'Custom / unverified model' },
    notes: null,
  };
}

async function listModels({ provider, kind } = {}) {
  await ensureProviderConfig();
  const rows = await prisma.aiModelConfig.findMany({
    where: {
      ...(provider ? { provider } : {}),
      ...(kind ? { kind } : {}),
    },
    orderBy: [{ provider: 'asc' }, { kind: 'asc' }, { displayName: 'asc' }],
  });
  return rows.map(publicModel);
}

async function getProviderDashboard() {
  const settings = await ensureProviderConfig();
  const models = await listModels();
  const imageModel = await getActiveModel('image');
  const videoModel = await getActiveModel('video');
  const audit = await prisma.providerConfigAudit.findMany({
    orderBy: { createdAt: 'desc' },
    take: 40,
  });

  let replicateConnection = null;
  let freeCredits = { replicate: null, fal: null };
  try {
    const [repConn, credits] = await Promise.all([
      verifyReplicateAccount(),
      getAllCreditStatuses(),
    ]);
    replicateConnection = repConn;
    freeCredits = credits;
  } catch (err) {
    replicateConnection = { connected: false, error: err.message };
    try {
      freeCredits = await getAllCreditStatuses();
    } catch {
      freeCredits = { replicate: null, fal: null };
    }
  }

  const settingsRow = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  const prefs = normalizePrefs(settingsRow?.providerModelPrefs);

  let apiKeys = null;
  try {
    const { getApiKeysDashboard } = require('./apiKeys.service');
    apiKeys = await getApiKeysDashboard();
  } catch (err) {
    apiKeys = { error: err.message, keys: { replicate: [], fal: [] } };
  }

  return {
    apiKeys,
    routing: {
      imageProvider: runtime.imageProvider,
      videoProvider: runtime.videoProvider,
      imageModelId: runtime.imageModelId,
      videoModelId: runtime.videoModelId,
      envFallbackProvider: env.aiProvider,
      providerModelPrefs: prefs,
      defaults: {
        replicate: {
          image: defaultModelId('replicate', 'image'),
          video: defaultModelId('replicate', 'video'),
        },
        fal: {
          image: defaultModelId('fal', 'image'),
          video: defaultModelId('fal', 'video'),
        },
      },
    },
    paid: require('../config/configResolver').publicPaidStatus(),
    effective: {
      imageProvider: runtime.imageProvider,
      videoProvider: runtime.videoProvider,
      imageModelId: runtime.imageModelId,
      videoModelId: runtime.videoModelId,
      paidGenerationAuthorized: runtime.paidGenerationAuthorized,
      appliedImmediately: true,
    },
    secrets: {
      replicateApiTokenMasked: maskSecret(runtime.replicateApiToken),
      replicateTokenSource: runtime.replicateTokenSource || 'none',
      replicateTokenSourceLabel:
        runtime.replicateTokenSource === 'admin'
          ? 'Admin Configuration'
          : runtime.replicateTokenSource === 'environment'
            ? 'Environment Default'
            : 'Not set',
      falApiKeyMasked: maskSecret(runtime.falApiKey),
      falKeySource: runtime.falKeySource || 'none',
      falKeySourceLabel:
        runtime.falKeySource === 'admin'
          ? 'Admin Configuration'
          : runtime.falKeySource === 'environment'
            ? 'Environment Default'
            : 'Not set',
      encryptedAtRest: runtime.replicateTokenSource === 'admin' || runtime.falKeySource === 'admin',
      fullSecretsNeverReturned: true,
      priority: 'Admin Configuration overrides Environment Default',
      note: 'Manage credentials via API Keys. Active key never silently falls back to another key.',
    },
    configSources: {
      imageProvider: runtime.imageProviderSource,
      videoProvider: runtime.videoProviderSource,
      imageModel: runtime.imageModelSource,
      videoModel: runtime.videoModelSource,
    },
    creditAlert: {
      active: Boolean(settings.creditAlertActive),
      message: settings.creditAlertMessage,
      at: settings.creditAlertAt,
      jobId: settings.creditAlertJobId,
    },
    generationsPaused: settings.generationsPaused,
    pauseReason: settings.pauseReason,
    activeModels: { image: imageModel, video: videoModel },
    models,
    verifiedCatalog: VERIFIED_MODELS.map((m) => ({
      provider: m.provider,
      modelId: m.modelId,
      displayName: m.displayName,
      kind: m.kind,
      docsUrl: m.docsUrl,
      capabilities: m.capabilities,
      pricing: m.pricing,
    })),
    connections: {
      replicate: replicateConnection,
      fal: {
        configured: Boolean(runtime.falApiKey),
        note: 'fal connection test uses a lightweight authenticated ping when testing.',
        billingUrl: 'https://fal.ai/dashboard/billing',
      },
    },
    freeCredits: {
      replicate: freeCredits.replicate,
      fal: freeCredits.fal,
      note:
        'Balances shown only when returned by the provider API. Prepaid ≠ free trial. Fake balances are never invented.',
    },
    audit: await enrichAuditRows(audit),
  };
}

const AUDIT_LABELS = {
  'routing.update': 'Updated AI provider routing',
  'model.upsert': 'Saved a model in the catalog',
  'model.enable': 'Enabled a model',
  'model.disable': 'Disabled a model',
  'model.remove': 'Removed a custom model',
  'credentials.update': 'Updated API credentials',
  'credentials.restore_env': 'Restored environment API credentials',
  'credentials.remove_db': 'Removed database API credentials',
  'credentials.test_failed': 'API credential test failed',
  'api_key.create': 'Added an API key',
  'api_key.update': 'Updated an API key',
  'api_key.enable': 'Enabled an API key',
  'api_key.disable': 'Disabled an API key',
  'api_key.activate': 'Set active API key',
  'api_key.delete': 'Deleted an API key',
  'api_key.test_ok': 'API key connection test succeeded',
  'api_key.test_failed': 'API key connection test failed',
  'api_key.reveal': 'Revealed an API key after re-authentication',
  'api_key.reveal_denied': 'API key reveal denied (wrong password)',
  'admin.generation': 'Admin generation',
  'capability.routing.update': 'Updated capability routing',
};

async function enrichAuditRows(audit) {
  const adminIds = [...new Set(audit.map((a) => a.adminUserId).filter(Boolean))];
  const admins = adminIds.length
    ? await prisma.user.findMany({
        where: { id: { in: adminIds } },
        select: { id: true, email: true, name: true },
      })
    : [];
  const adminMap = Object.fromEntries(admins.map((u) => [u.id, u]));

  return audit.map((a) => {
    const details = a.details && typeof a.details === 'object' ? a.details : {};
    const applied = details.applied || details.patch || {};
    const provider =
      applied.imageProvider ||
      applied.videoProvider ||
      details.provider ||
      (typeof details.provider === 'string' ? details.provider : null) ||
      null;
    const admin = a.adminUserId ? adminMap[a.adminUserId] : null;
    return {
      id: a.id,
      action: a.action,
      label: AUDIT_LABELS[a.action] || a.action.replace(/\./g, ' '),
      status: details.error || details.outcome === 'failed' ? 'failed' : 'success',
      provider: provider || null,
      details: a.details,
      adminUserId: a.adminUserId,
      adminEmail: admin?.email || null,
      adminName: admin?.name || null,
      createdAt: a.createdAt,
    };
  });
}

function emptyPrefs() {
  return {
    replicate: { imageModelId: null, videoModelId: null },
    fal: { imageModelId: null, videoModelId: null },
  };
}

function normalizePrefs(raw) {
  const base = emptyPrefs();
  if (!raw || typeof raw !== 'object') return base;
  for (const provider of ['replicate', 'fal']) {
    const slot = raw[provider] || {};
    base[provider] = {
      imageModelId: slot.imageModelId || null,
      videoModelId: slot.videoModelId || null,
    };
  }
  return base;
}

/**
 * Resolve a model for provider+kind: preferred ID if valid for that provider, else verified default.
 */
function resolveModelForProvider(provider, kind, preferredId) {
  if (preferredId && modelBelongsToProvider(provider, preferredId)) {
    const verified = findVerified(provider, preferredId);
    if (!verified || verified.kind === kind) return preferredId;
  }
  const fallback = defaultModelId(provider, kind);
  if (!fallback) {
    throw new AppError(
      `No default ${kind} model for provider ${provider}`,
      500,
      'NO_DEFAULT_MODEL'
    );
  }
  return fallback;
}

async function assertModelActivatable(provider, modelId, kind) {
  if (!modelBelongsToProvider(provider, modelId)) {
    throw new AppError(
      `Model "${modelId}" is not valid for provider "${provider}". ` +
        `Never reuse Replicate model IDs on fal.ai (or vice versa).`,
      400,
      'MODEL_PROVIDER_MISMATCH'
    );
  }

  const fmt = validateModelIdFormat(provider, modelId);
  if (!fmt.ok) throw new AppError(fmt.error, 400, 'MODEL_ID_INVALID');

  let row = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider, modelId } },
  });
  if (!row) {
    const verified = findVerified(provider, modelId);
    if (!verified) {
      throw new AppError(
        `Model "${modelId}" is not in the catalog. Add it under Admin models first (with documented capabilities).`,
        400,
        'MODEL_NOT_IN_CATALOG'
      );
    }
    if (verified.kind !== kind) {
      throw new AppError(
        `Model "${modelId}" is a ${verified.kind} model, not ${kind}.`,
        400,
        'MODEL_KIND_MISMATCH'
      );
    }
    row = await prisma.aiModelConfig.upsert({
      where: { provider_modelId: { provider, modelId } },
      create: {
        provider,
        modelId,
        displayName: verified.displayName,
        kind: verified.kind,
        enabled: true,
        verified: true,
        docsUrl: verified.docsUrl,
        capabilities: verified.capabilities,
        pricing: verified.pricing,
        notes: verified.notes,
      },
      update: {},
    });
  }
  if (row.provider !== provider) {
    throw new AppError(
      `Model "${modelId}" belongs to ${row.provider}, not ${provider}.`,
      400,
      'MODEL_PROVIDER_MISMATCH'
    );
  }
  if (row.kind !== kind) {
    throw new AppError(
      `Model "${modelId}" is kind=${row.kind}, expected ${kind}.`,
      400,
      'MODEL_KIND_MISMATCH'
    );
  }
  if (!row.enabled) {
    throw new AppError(`Model "${modelId}" is disabled.`, 400, 'MODEL_DISABLED');
  }

  // Model activation is always allowed; generation billing is gated at request time.
  return row;
}

/**
 * Update runtime routing / paid flags. Applies immediately (no restart).
 * Maintains separate image/video model prefs per provider so switching
 * Replicate ↔ fal never reuses the other vendor's model IDs.
 */
async function updateRouting(patch, adminUserId) {
  await ensureProviderConfig();
  const current = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  const prefs = normalizePrefs(current?.providerModelPrefs);

  // Snapshot current active models into the CURRENT providers' preference slots
  const prevImageProvider = current?.imageProvider || runtime.imageProvider || 'replicate';
  const prevVideoProvider = current?.videoProvider || runtime.videoProvider || 'replicate';
  if (current?.activeImageModelId && modelBelongsToProvider(prevImageProvider, current.activeImageModelId)) {
    prefs[prevImageProvider] = prefs[prevImageProvider] || {};
    prefs[prevImageProvider].imageModelId = current.activeImageModelId;
  }
  if (current?.activeVideoModelId && modelBelongsToProvider(prevVideoProvider, current.activeVideoModelId)) {
    prefs[prevVideoProvider] = prefs[prevVideoProvider] || {};
    prefs[prevVideoProvider].videoModelId = current.activeVideoModelId;
  }

  const data = {};

  if (patch.imageProvider != null) {
    const p = String(patch.imageProvider).toLowerCase();
    if (!['replicate', 'fal'].includes(p)) {
      throw new AppError('imageProvider must be replicate or fal', 400, 'VALIDATION_ERROR');
    }
    data.imageProvider = p;
  }
  if (patch.videoProvider != null) {
    const p = String(patch.videoProvider).toLowerCase();
    if (!['replicate', 'fal'].includes(p)) {
      throw new AppError('videoProvider must be replicate or fal', 400, 'VALIDATION_ERROR');
    }
    data.videoProvider = p;
  }

  const nextImageProvider = data.imageProvider || prevImageProvider;
  const nextVideoProvider = data.videoProvider || prevVideoProvider;

  // Resolve image model: request → prefs for that provider → verified default
  let imageModelId =
    patch.activeImageModelId != null ? String(patch.activeImageModelId).trim() : null;
  if (!imageModelId || !modelBelongsToProvider(nextImageProvider, imageModelId)) {
    imageModelId = resolveModelForProvider(
      nextImageProvider,
      'image',
      prefs[nextImageProvider]?.imageModelId
    );
  }
  await assertModelActivatable(nextImageProvider, imageModelId, 'image');
  data.activeImageModelId = imageModelId;
  prefs[nextImageProvider] = prefs[nextImageProvider] || {};
  prefs[nextImageProvider].imageModelId = imageModelId;

  // Resolve video model independently
  let videoModelId =
    patch.activeVideoModelId != null ? String(patch.activeVideoModelId).trim() : null;
  if (!videoModelId || !modelBelongsToProvider(nextVideoProvider, videoModelId)) {
    videoModelId = resolveModelForProvider(
      nextVideoProvider,
      'video',
      prefs[nextVideoProvider]?.videoModelId
    );
  }
  await assertModelActivatable(nextVideoProvider, videoModelId, 'video');
  data.activeVideoModelId = videoModelId;
  prefs[nextVideoProvider] = prefs[nextVideoProvider] || {};
  prefs[nextVideoProvider].videoModelId = videoModelId;

  data.providerModelPrefs = prefs;

  if (typeof patch.paidGenerationAuthorized === 'boolean') {
    data.paidGenerationAuthorized = Boolean(patch.paidGenerationAuthorized);
  }
  // Legacy per-provider / mode fields → single toggle
  if (
    typeof patch.paidGenerationAuthorized !== 'boolean' &&
    (typeof patch.replicatePaidAuthorized === 'boolean' ||
      typeof patch.falPaidAuthorized === 'boolean')
  ) {
    data.paidGenerationAuthorized = Boolean(
      patch.replicatePaidAuthorized || patch.falPaidAuthorized
    );
  }

  if (
    Object.prototype.hasOwnProperty.call(patch, 'replicateApiToken') ||
    Object.prototype.hasOwnProperty.call(patch, 'falApiKey')
  ) {
    throw new AppError(
      'Use the Credentials endpoints to update API keys (test before save, AES-256-GCM at rest).',
      400,
      'USE_CREDENTIALS_API'
    );
  }

  // Soft credential presence check (does not auto-enable paid usage)
  if (nextImageProvider === 'fal' || nextVideoProvider === 'fal') {
    if (!runtime.falApiKey) {
      throw new AppError(
        'fal.ai is selected but no fal API key is configured. Add/test a key before activating fal.',
        400,
        'CREDENTIAL_REQUIRED'
      );
    }
  }
  if (nextImageProvider === 'replicate' || nextVideoProvider === 'replicate') {
    if (!runtime.replicateApiToken) {
      throw new AppError(
        'Replicate is selected but no Replicate API token is configured. Add/test a token before activating.',
        400,
        'CREDENTIAL_REQUIRED'
      );
    }
  }

  data.updatedByUserId = adminUserId || null;
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data,
  });
  applySettingsRow(updated);
  clearProviderCache();

  await writeAudit(adminUserId, 'routing.update', {
    patch: {
      imageProvider: patch.imageProvider,
      videoProvider: patch.videoProvider,
      // requested models may have been replaced with provider-safe IDs
      requestedImageModelId: patch.activeImageModelId || null,
      requestedVideoModelId: patch.activeVideoModelId || null,
    },
    applied: {
      imageProvider: updated.imageProvider,
      videoProvider: updated.videoProvider,
      activeImageModelId: updated.activeImageModelId,
      activeVideoModelId: updated.activeVideoModelId,
      providerModelPrefs: prefs,
      paidGenerationAuthorized: updated.paidGenerationAuthorized,
    },
  });

  return getProviderDashboard();
}

async function upsertModel(body, adminUserId) {
  await ensureProviderConfig();
  const provider = String(body.provider || '').toLowerCase();
  const modelId = String(body.modelId || '').trim();
  const kind = String(body.kind || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(provider)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  if (!['image', 'video', 'chat', 'audio', 'music', 'document'].includes(kind)) {
    throw new AppError('kind must be image, video, chat, audio, music, or document', 400, 'VALIDATION_ERROR');
  }
  const fmt = validateModelIdFormat(provider, modelId);
  if (!fmt.ok) throw new AppError(fmt.error, 400, 'MODEL_ID_INVALID');

  const verified = findVerified(provider, modelId);
  const capabilities = sanitizeCapabilities(
    provider,
    modelId,
    kind,
    verified ? verified.capabilities : body.capabilities || {}
  );
  const pricing = verified
    ? verified.pricing
    : {
        paid: true,
        estimatedUsdPerRun: body.pricing?.estimatedUsdPerRun ?? null,
        note:
          body.pricing?.note ||
          'Custom model — capabilities declared by admin; not assumed free or long-form.',
      };

  const row = await prisma.aiModelConfig.upsert({
    where: { provider_modelId: { provider, modelId } },
    create: {
      provider,
      modelId,
      displayName: body.displayName || verified?.displayName || modelId,
      kind: verified?.kind || kind,
      enabled: body.enabled !== false,
      verified: Boolean(verified),
      docsUrl: body.docsUrl || verified?.docsUrl || null,
      capabilities,
      pricing,
      notes: body.notes || verified?.notes || null,
    },
    update: {
      displayName: body.displayName || undefined,
      enabled: body.enabled != null ? Boolean(body.enabled) : undefined,
      docsUrl: body.docsUrl !== undefined ? body.docsUrl : undefined,
      capabilities: verified ? verified.capabilities : capabilities,
      pricing: verified ? verified.pricing : pricing,
      notes: body.notes !== undefined ? body.notes : undefined,
    },
  });

  await writeAudit(adminUserId, 'model.upsert', {
    provider,
    modelId,
    kind: row.kind,
    enabled: row.enabled,
    verified: row.verified,
  });
  return publicModel(row);
}

async function setModelEnabled(id, enabled, adminUserId) {
  const row = await prisma.aiModelConfig.findUnique({ where: { id } });
  if (!row) throw new AppError('Model not found', 404, 'NOT_FOUND');

  // Prevent disabling the currently active model
  if (
    !enabled &&
    ((row.kind === 'image' &&
      row.provider === runtime.imageProvider &&
      row.modelId === runtime.imageModelId) ||
      (row.kind === 'video' &&
        row.provider === runtime.videoProvider &&
        row.modelId === runtime.videoModelId))
  ) {
    throw new AppError(
      'Cannot disable the currently active model. Switch to another model first.',
      400,
      'MODEL_IN_USE'
    );
  }

  const updated = await prisma.aiModelConfig.update({
    where: { id },
    data: { enabled: Boolean(enabled) },
  });
  await writeAudit(adminUserId, enabled ? 'model.enable' : 'model.disable', {
    provider: updated.provider,
    modelId: updated.modelId,
  });
  return publicModel(updated);
}

async function removeModel(id, adminUserId) {
  const row = await prisma.aiModelConfig.findUnique({ where: { id } });
  if (!row) throw new AppError('Model not found', 404, 'NOT_FOUND');
  if (row.verified) {
    throw new AppError(
      'Verified catalog models cannot be removed. Disable them instead.',
      400,
      'VERIFIED_PROTECTED'
    );
  }
  if (
    (row.kind === 'image' &&
      row.provider === runtime.imageProvider &&
      row.modelId === runtime.imageModelId) ||
    (row.kind === 'video' &&
      row.provider === runtime.videoProvider &&
      row.modelId === runtime.videoModelId)
  ) {
    throw new AppError('Cannot remove the currently active model.', 400, 'MODEL_IN_USE');
  }
  await prisma.aiModelConfig.delete({ where: { id } });
  await writeAudit(adminUserId, 'model.remove', {
    provider: row.provider,
    modelId: row.modelId,
  });
  return { removed: true };
}

async function testProviderConnection(providerName) {
  const name = String(providerName || '').toLowerCase();
  if (name === 'replicate') {
    const result = await verifyReplicateAccount();
    return {
      provider: 'replicate',
      ok: Boolean(result.connected),
      ...result,
      testedAt: new Date().toISOString(),
    };
  }
  if (name === 'fal') {
    if (!runtime.falApiKey) {
      return {
        provider: 'fal',
        ok: false,
        connected: false,
        error: 'fal API key is not configured on the backend.',
        testedAt: new Date().toISOString(),
      };
    }
    try {
      // Lightweight authenticated request — no generation / no spend
      const res = await fetch('https://api.fal.ai/v1/models', {
        headers: { Authorization: `Key ${runtime.falApiKey}` },
      });
      const text = await res.text();
      if (!res.ok) {
        return {
          provider: 'fal',
          ok: false,
          connected: false,
          httpStatus: res.status,
          error: text.slice(0, 300) || `HTTP ${res.status}`,
          testedAt: new Date().toISOString(),
        };
      }
      return {
        provider: 'fal',
        ok: true,
        connected: true,
        httpStatus: res.status,
        error: null,
        note: 'Authenticated successfully. No generation was run.',
        testedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        provider: 'fal',
        ok: false,
        connected: false,
        error: err.message,
        testedAt: new Date().toISOString(),
      };
    }
  }
  if (provider === 'gemini' || provider === 'runware') {
    const { testCandidateCredential } = require('./credentials.service');
    const { resolveActiveCredential } = require('../config/configResolver');
    const token = resolveActiveCredential(provider).token;
    if (!token) {
      return {
        provider,
        ok: false,
        connected: false,
        error: `${provider} key is not configured`,
        testedAt: new Date().toISOString(),
      };
    }
    return testCandidateCredential(provider, token);
  }
  throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
}

/** Public capabilities for Studio / provider meta */
async function getPublicGenerationCapabilities() {
  await ensureProviderConfig();
  const image = await getActiveModel('image');
  const video = await getActiveModel('video');
  const caps = video.capabilities || {};
  const seedance = caps.engine === 'seedance';
  const multiScene = Boolean(caps.multiScenePromo) && !seedance;

  let freeCredits = null;
  try {
    freeCredits = await getAllCreditStatuses();
  } catch {
    freeCredits = null;
  }

  return {
    imageProvider: runtime.imageProvider,
    videoProvider: runtime.videoProvider,
    imageModel: image.modelId,
    videoModel: video.modelId,
    image: image,
    video: {
      ...video,
      engine: caps.engine || (multiScene ? 'legacy_promo' : 'simple'),
      singleRequest: Boolean(caps.singleRequest) && !multiScene,
      nativeAudio: Boolean(caps.nativeAudio || caps.audio),
      allowedDurations: caps.durations?.length
        ? caps.durations
        : multiScene
          ? [5, 10, 15, 20, 29]
          : [5],
      minDuration: caps.minDurationSec ?? 5,
      maxDuration: caps.maxDurationSec ?? (multiScene ? 29 : 5),
      resolutions: caps.resolutions || [],
      aspectRatios: caps.aspectRatios || [],
      inputTypes: caps.inputTypes || [],
      imageToVideo: caps.imageToVideo !== false,
      textToVideo: Boolean(caps.textToVideo),
      multiScenePromo: multiScene,
      pricing: video.pricing,
    },
    paidAuthorized: {
      paidGenerationAuthorized: runtime.paidGenerationAuthorized,
      replicate: runtime.paidGenerationAuthorized,
      fal: runtime.paidGenerationAuthorized,
    },
    paidGenerationAuthorized: runtime.paidGenerationAuthorized,
    freeCredits,
  };
}

module.exports = {
  ensureProviderConfig,
  getProviderDashboard,
  updateRouting,
  listModels,
  upsertModel,
  setModelEnabled,
  removeModel,
  testProviderConnection,
  getActiveModel,
  getPublicGenerationCapabilities,
  writeAudit,
};
