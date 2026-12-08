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
} = require('../providers/modelCatalog');
const { verifyReplicateAccount } = require('./replicateMonitor.service');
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

  // Initialize active models from env/runtime if unset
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
  // Bootstrap paid flags from env once if still false
  if (!settings.replicatePaidAuthorized && env.replicatePaidAuthorized) {
    patch.replicatePaidAuthorized = true;
  }
  if (!settings.falPaidAuthorized && env.falPaidAuthorized) {
    patch.falPaidAuthorized = true;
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
  try {
    replicateConnection = await verifyReplicateAccount();
  } catch (err) {
    replicateConnection = { connected: false, error: err.message };
  }

  return {
    routing: {
      imageProvider: runtime.imageProvider,
      videoProvider: runtime.videoProvider,
      imageModelId: runtime.imageModelId,
      videoModelId: runtime.videoModelId,
      envFallbackProvider: env.aiProvider,
    },
    paid: {
      replicateAuthorized: runtime.replicatePaidAuthorized,
      falAuthorized: runtime.falPaidAuthorized,
      autoSwitchPaidProvider: false,
      autoRotateAccounts: false,
    },
    secrets: {
      replicateApiTokenMasked: maskSecret(runtime.replicateApiToken),
      replicateTokenSource: runtime.replicateTokenFromDb ? 'database' : 'environment',
      falApiKeyMasked: maskSecret(runtime.falApiKey),
      falKeySource: runtime.falKeyFromDb ? 'database' : 'environment',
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
    audit: audit.map((a) => ({
      id: a.id,
      action: a.action,
      details: a.details,
      adminUserId: a.adminUserId,
      createdAt: a.createdAt,
    })),
  };
}

async function assertModelActivatable(provider, modelId, kind) {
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

  const pricing = row.pricing || {};
  if (pricing.paid !== false) {
    if (provider === 'replicate' && !runtime.replicatePaidAuthorized) {
      throw new AppError(
        'Paid Replicate usage is disabled. Enable it in Admin before activating this model.',
        403,
        'PAID_NOT_AUTHORIZED'
      );
    }
    if (provider === 'fal' && !runtime.falPaidAuthorized) {
      throw new AppError(
        'Paid fal.ai usage is disabled. Enable it in Admin before activating this model.',
        403,
        'PAID_NOT_AUTHORIZED'
      );
    }
  }
  return row;
}

/**
 * Update runtime routing / paid flags / secrets. Applies immediately (no restart).
 * Never auto-switches providers on credit failure — admin must call this manually.
 */
async function updateRouting(patch, adminUserId) {
  await ensureProviderConfig();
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

  if (patch.activeImageModelId != null) {
    const provider = data.imageProvider || runtime.imageProvider;
    await assertModelActivatable(provider, patch.activeImageModelId, 'image');
    data.activeImageModelId = patch.activeImageModelId;
  }
  if (patch.activeVideoModelId != null) {
    const provider = data.videoProvider || runtime.videoProvider;
    await assertModelActivatable(provider, patch.activeVideoModelId, 'video');
    data.activeVideoModelId = patch.activeVideoModelId;
  }

  if (typeof patch.replicatePaidAuthorized === 'boolean') {
    data.replicatePaidAuthorized = patch.replicatePaidAuthorized;
  }
  if (typeof patch.falPaidAuthorized === 'boolean') {
    data.falPaidAuthorized = patch.falPaidAuthorized;
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'replicateApiToken')) {
    const raw = patch.replicateApiToken;
    if (raw === null || raw === '') data.replicateApiToken = null;
    else if (typeof raw === 'string' && raw.trim()) {
      if (raw.includes('•')) {
        throw new AppError('Paste a full Replicate API token (masked values rejected).', 400, 'VALIDATION_ERROR');
      }
      data.replicateApiToken = raw.trim();
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'falApiKey')) {
    const raw = patch.falApiKey;
    if (raw === null || raw === '') data.falApiKey = null;
    else if (typeof raw === 'string' && raw.trim()) {
      if (raw.includes('•')) {
        throw new AppError('Paste a full fal API key (masked values rejected).', 400, 'VALIDATION_ERROR');
      }
      data.falApiKey = raw.trim();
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
      ...patch,
      replicateApiToken: patch.replicateApiToken ? '[redacted]' : undefined,
      falApiKey: patch.falApiKey ? '[redacted]' : undefined,
    },
    applied: {
      imageProvider: updated.imageProvider,
      videoProvider: updated.videoProvider,
      activeImageModelId: updated.activeImageModelId,
      activeVideoModelId: updated.activeVideoModelId,
      replicatePaidAuthorized: updated.replicatePaidAuthorized,
      falPaidAuthorized: updated.falPaidAuthorized,
    },
  });

  return getProviderDashboard();
}

async function upsertModel(body, adminUserId) {
  await ensureProviderConfig();
  const provider = String(body.provider || '').toLowerCase();
  const modelId = String(body.modelId || '').trim();
  const kind = String(body.kind || '').toLowerCase();
  if (!['replicate', 'fal'].includes(provider)) {
    throw new AppError('provider must be replicate or fal', 400, 'VALIDATION_ERROR');
  }
  if (!['image', 'video'].includes(kind)) {
    throw new AppError('kind must be image or video', 400, 'VALIDATION_ERROR');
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
  throw new AppError('provider must be replicate or fal', 400, 'VALIDATION_ERROR');
}

/** Public capabilities for Studio / provider meta */
async function getPublicGenerationCapabilities() {
  await ensureProviderConfig();
  const image = await getActiveModel('image');
  const video = await getActiveModel('video');
  const caps = video.capabilities || {};
  const seedance = caps.engine === 'seedance';
  const multiScene = Boolean(caps.multiScenePromo) && !seedance;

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
      replicate: runtime.replicatePaidAuthorized,
      fal: runtime.falPaidAuthorized,
    },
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
