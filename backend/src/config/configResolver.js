'use strict';

/**
 * Centralized configuration resolver.
 *
 * Admin Dashboard (AppSettings DB) is the single source of truth for AI
 * providers, models, paid authorization, Free Only Mode, and credentials.
 *
 * .env is used only for:
 *   - server / DB / encryption infrastructure
 *   - initial bootstrap defaults when Admin has not set a value yet
 *   - credential fallback when no Admin credential override exists
 *
 * Paid generation is a single Admin flag: paidGenerationAuthorized.
 *
 * Never silently fall back to another API key, auto-rotate accounts, or
 * switch providers. Existing jobs stay sticky on provider/model.
 */

const { env } = require('./env');
const {
  decryptSecret,
  isEncrypted,
  maskSecret,
} = require('../utils/secretCrypto');

/** @typedef {'admin' | 'environment' | 'none'} ConfigSource */

const SOURCE_LABEL = {
  admin: 'Admin Configuration',
  environment: 'Environment Default',
  none: 'Not set',
};

/** Mutable resolved snapshot — updated by applyResolvedSettings / runtime.applySettingsRow */
const resolved = {
  replicateApiToken: env.replicateApiToken || '',
  falApiKey: env.falKey || '',
  replicateTokenSource: /** @type {ConfigSource} */ (
    env.replicateApiToken ? 'environment' : 'none'
  ),
  falKeySource: /** @type {ConfigSource} */ (env.falKey ? 'environment' : 'none'),
  geminiApiKey: env.geminiApiKey || '',
  geminiKeySource: /** @type {ConfigSource} */ (env.geminiApiKey ? 'environment' : 'none'),
  runwareApiKey: env.runwareApiKey || '',
  runwareKeySource: /** @type {ConfigSource} */ (env.runwareApiKey ? 'environment' : 'none'),
  openrouterApiKey: env.openrouterApiKey || '',
  openrouterKeySource: /** @type {ConfigSource} */ (env.openrouterApiKey ? 'environment' : 'none'),
  /** True when AppSettings has a non-empty credential field (even if decrypt fails) */
  replicateAdminOverride: false,
  falAdminOverride: false,
  imageProvider: env.aiProvider || 'replicate',
  videoProvider: env.aiProvider || 'replicate',
  imageProviderSource: /** @type {ConfigSource} */ ('environment'),
  videoProviderSource: /** @type {ConfigSource} */ ('environment'),
  imageModelId:
    (env.aiProvider || 'replicate') === 'fal' ? env.falImageModel : env.replicateImageModel,
  videoModelId:
    (env.aiProvider || 'replicate') === 'fal' ? env.falVideoModel : env.replicateVideoModel,
  imageModelSource: /** @type {ConfigSource} */ ('environment'),
  videoModelSource: /** @type {ConfigSource} */ ('environment'),
  /** Single Admin toggle for chargeable generation */
  paidGenerationAuthorized: false,
  credentialDecryptError: /** @type {string|null} */ (null),
  /** Active ProviderApiKey id when multi-key Admin storage is used */
  activeReplicateKeyId: /** @type {string|null} */ (null),
  activeFalKeyId: /** @type {string|null} */ (null),
  activeReplicateKeyName: /** @type {string|null} */ (null),
  activeFalKeyName: /** @type {string|null} */ (null),
  activeGeminiKeyId: /** @type {string|null} */ (null),
  activeRunwareKeyId: /** @type {string|null} */ (null),
  activeGeminiKeyName: /** @type {string|null} */ (null),
  activeRunwareKeyName: /** @type {string|null} */ (null),
  activeOpenrouterKeyId: /** @type {string|null} */ (null),
  activeOpenrouterKeyName: /** @type {string|null} */ (null),
};

function decodeDbSecret(stored) {
  if (!stored) return { ok: false, value: null, error: null };
  try {
    return { ok: true, value: decryptSecret(stored), error: null };
  } catch (err) {
    return { ok: false, value: null, error: err.message };
  }
}

function envCredential(provider) {
  if (provider === 'replicate') return env.replicateApiToken || '';
  if (provider === 'fal') return env.falKey || '';
  if (provider === 'gemini') return env.geminiApiKey || '';
  if (provider === 'runware') return env.runwareApiKey || '';
  if (provider === 'openrouter') return env.openrouterApiKey || '';
  return '';
}

function envModel(provider, kind) {
  if (provider === 'fal') {
    return kind === 'video' ? env.falVideoModel : env.falImageModel;
  }
  if (provider === 'gemini') {
    if (kind === 'video') return env.geminiVideoModel;
    if (kind === 'chat') return env.geminiChatModel;
    if (kind === 'audio') return env.geminiTtsModel;
    if (kind === 'music') return env.geminiMusicModel;
    return env.geminiImageModel;
  }
  if (provider === 'runware') {
    return kind === 'video' ? env.runwareVideoModel : env.runwareImageModel;
  }
  return kind === 'video' ? env.replicateVideoModel : env.replicateImageModel;
}

/**
 * Resolve one credential from an AppSettings row.
 * Admin override exists when the DB field is non-null/non-empty.
 * Decrypt failure does NOT fall back to env (would mix keys silently).
 */
function resolveCredentialFromRow(provider, stored) {
  const hasAdmin = Boolean(stored && String(stored).trim());
  if (hasAdmin) {
    const text = String(stored);
    // Corrupt / undecryptable Admin ciphertext must NOT fall back to env
    if (isEncrypted(text)) {
      const decoded = decodeDbSecret(text);
      if (decoded.ok && decoded.value) {
        return {
          token: decoded.value,
          source: /** @type {ConfigSource} */ ('admin'),
          adminOverride: true,
          decryptError: null,
        };
      }
      return {
        token: '',
        source: /** @type {ConfigSource} */ ('admin'),
        adminOverride: true,
        decryptError:
          decoded.error ||
          `Admin ${provider} credential could not be decrypted. Environment key was NOT used.`,
      };
    }
    // Legacy plaintext Admin value (migrate on boot) — still Admin, never mix with env
    return {
      token: text,
      source: /** @type {ConfigSource} */ ('admin'),
      adminOverride: true,
      decryptError: null,
    };
  }
  const envToken = envCredential(provider);
  return {
    token: envToken,
    source: /** @type {ConfigSource} */ (envToken ? 'environment' : 'none'),
    adminOverride: false,
    decryptError: null,
  };
}

/**
 * Apply AppSettings into the resolved snapshot (and sync helpers).
 * @param {object|null} row
 */
function applyResolvedSettings(row) {
  resolved.credentialDecryptError = null;

  if (!row) {
    // Boot before DB: environment only
    const rep = resolveCredentialFromRow('replicate', null);
    const fal = resolveCredentialFromRow('fal', null);
    const gemini = resolveCredentialFromRow('gemini', null);
    const runware = resolveCredentialFromRow('runware', null);
    resolved.replicateApiToken = rep.token;
    resolved.replicateTokenSource = rep.source;
    resolved.replicateAdminOverride = false;
    resolved.falApiKey = fal.token;
    resolved.falKeySource = fal.source;
    resolved.falAdminOverride = false;
    resolved.geminiApiKey = gemini.token;
    resolved.geminiKeySource = gemini.source;
    resolved.runwareApiKey = runware.token;
    resolved.runwareKeySource = runware.source;
    resolved.imageProvider = env.aiProvider || 'replicate';
    resolved.videoProvider = env.aiProvider || 'replicate';
    resolved.imageProviderSource = 'environment';
    resolved.videoProviderSource = 'environment';
    resolved.imageModelId = envModel(resolved.imageProvider, 'image');
    resolved.videoModelId = envModel(resolved.videoProvider, 'video');
    resolved.imageModelSource = 'environment';
    resolved.videoModelSource = 'environment';
    resolved.paidGenerationAuthorized = false;
    return getResolvedSnapshot();
  }

  const rep = resolveCredentialFromRow('replicate', row.replicateApiToken);
  const fal = resolveCredentialFromRow('fal', row.falApiKey);
  resolved.replicateApiToken = rep.token;
  resolved.replicateTokenSource = rep.source;
  resolved.replicateAdminOverride = rep.adminOverride;
  resolved.falApiKey = fal.token;
  resolved.falKeySource = fal.source;
  resolved.falAdminOverride = fal.adminOverride;
  const gemini = resolveCredentialFromRow('gemini', null);
  const runware = resolveCredentialFromRow('runware', null);
  if (!resolved.activeGeminiKeyId) {
    resolved.geminiApiKey = gemini.token;
    resolved.geminiKeySource = gemini.source;
  }
  if (!resolved.activeRunwareKeyId) {
    resolved.runwareApiKey = runware.token;
    resolved.runwareKeySource = runware.source;
  }
  if (rep.decryptError || fal.decryptError) {
    resolved.credentialDecryptError = rep.decryptError || fal.decryptError;
    console.error('[config] ' + resolved.credentialDecryptError);
  }

  // Providers: DB string always present (schema default). Treat as Admin once settings row exists.
  const imgP = String(row.imageProvider || env.aiProvider || 'replicate').toLowerCase();
  const vidP = String(row.videoProvider || env.aiProvider || 'replicate').toLowerCase();
  resolved.imageProvider = imgP === 'fal' ? 'fal' : 'replicate';
  resolved.videoProvider = vidP === 'fal' ? 'fal' : 'replicate';
  resolved.imageProviderSource = row.imageProvider ? 'admin' : 'environment';
  resolved.videoProviderSource = row.videoProvider ? 'admin' : 'environment';

  if (row.activeImageModelId && String(row.activeImageModelId).trim()) {
    resolved.imageModelId = String(row.activeImageModelId).trim();
    resolved.imageModelSource = 'admin';
  } else {
    resolved.imageModelId = envModel(resolved.imageProvider, 'image');
    resolved.imageModelSource = 'environment';
  }

  if (row.activeVideoModelId && String(row.activeVideoModelId).trim()) {
    resolved.videoModelId = String(row.activeVideoModelId).trim();
    resolved.videoModelSource = 'admin';
  } else {
    resolved.videoModelId = envModel(resolved.videoProvider, 'video');
    resolved.videoModelSource = 'environment';
  }

  resolved.paidGenerationAuthorized = Boolean(row.paidGenerationAuthorized);

  return getResolvedSnapshot();
}

function getResolvedSnapshot() {
  return { ...resolved };
}

/**
 * Push a resolved credential into the snapshot (used by multi-key sync).
 * Never logs the token.
 */
function setResolvedCredential(provider, { token, source, activeKeyId, activeKeyName, decryptError }) {
  const name = String(provider || '').toLowerCase();
  const src = source || (token ? 'admin' : 'none');
  if (name === 'replicate') {
    resolved.replicateApiToken = token || '';
    resolved.replicateTokenSource = src;
    resolved.replicateAdminOverride = src === 'admin';
    resolved.activeReplicateKeyId = activeKeyId || null;
    resolved.activeReplicateKeyName = activeKeyName || null;
    if (decryptError) resolved.credentialDecryptError = decryptError;
    return;
  }
  if (name === 'fal') {
    resolved.falApiKey = token || '';
    resolved.falKeySource = src;
    resolved.falAdminOverride = src === 'admin';
    resolved.activeFalKeyId = activeKeyId || null;
    resolved.activeFalKeyName = activeKeyName || null;
    if (decryptError) resolved.credentialDecryptError = decryptError;
    return;
  }
  if (name === 'gemini') {
    resolved.geminiApiKey = token || '';
    resolved.geminiKeySource = src;
    resolved.activeGeminiKeyId = activeKeyId || null;
    resolved.activeGeminiKeyName = activeKeyName || null;
    if (decryptError) resolved.credentialDecryptError = decryptError;
    return;
  }
  if (name === 'runware') {
    resolved.runwareApiKey = token || '';
    resolved.runwareKeySource = src;
    resolved.activeRunwareKeyId = activeKeyId || null;
    resolved.activeRunwareKeyName = activeKeyName || null;
    if (decryptError) resolved.credentialDecryptError = decryptError;
    return;
  }
  if (name === 'openrouter') {
    resolved.openrouterApiKey = token || '';
    resolved.openrouterKeySource = src;
    resolved.activeOpenrouterKeyId = activeKeyId || null;
    resolved.activeOpenrouterKeyName = activeKeyName || null;
    if (decryptError) resolved.credentialDecryptError = decryptError;
    return;
  }
  throw new Error(`Unknown provider: ${provider}`);
}

function resolveActiveCredential(provider) {
  const name = String(provider || '').toLowerCase();
  if (name === 'replicate') {
    return {
      provider: 'replicate',
      token: resolved.replicateApiToken,
      source: resolved.replicateTokenSource,
      sourceLabel: SOURCE_LABEL[resolved.replicateTokenSource],
      adminOverride: resolved.replicateAdminOverride,
      masked: maskSecret(resolved.replicateApiToken),
      activeKeyId: resolved.activeReplicateKeyId,
      activeKeyName: resolved.activeReplicateKeyName,
    };
  }
  if (name === 'fal') {
    return {
      provider: 'fal',
      token: resolved.falApiKey,
      source: resolved.falKeySource,
      sourceLabel: SOURCE_LABEL[resolved.falKeySource],
      adminOverride: resolved.falAdminOverride,
      masked: maskSecret(resolved.falApiKey),
      activeKeyId: resolved.activeFalKeyId,
      activeKeyName: resolved.activeFalKeyName,
    };
  }
  if (name === 'gemini') {
    return {
      provider: 'gemini',
      token: resolved.geminiApiKey,
      source: resolved.geminiKeySource,
      sourceLabel: SOURCE_LABEL[resolved.geminiKeySource] || resolved.geminiKeySource,
      adminOverride: resolved.geminiKeySource === 'admin',
      masked: maskSecret(resolved.geminiApiKey),
      activeKeyId: resolved.activeGeminiKeyId,
      activeKeyName: resolved.activeGeminiKeyName,
    };
  }
  if (name === 'runware') {
    return {
      provider: 'runware',
      token: resolved.runwareApiKey,
      source: resolved.runwareKeySource,
      sourceLabel: SOURCE_LABEL[resolved.runwareKeySource] || resolved.runwareKeySource,
      adminOverride: resolved.runwareKeySource === 'admin',
      masked: maskSecret(resolved.runwareApiKey),
      activeKeyId: resolved.activeRunwareKeyId,
      activeKeyName: resolved.activeRunwareKeyName,
    };
  }
  if (name === 'openrouter') {
    return {
      provider: 'openrouter',
      token: resolved.openrouterApiKey,
      source: resolved.openrouterKeySource,
      sourceLabel: SOURCE_LABEL[resolved.openrouterKeySource] || resolved.openrouterKeySource,
      adminOverride: resolved.openrouterKeySource === 'admin',
      masked: maskSecret(resolved.openrouterApiKey),
      activeKeyId: resolved.activeOpenrouterKeyId,
      activeKeyName: resolved.activeOpenrouterKeyName,
    };
  }
  throw new Error(`Unknown provider: ${provider}`);
}

function resolveRouting(kind = 'image') {
  const isVideo = kind === 'video';
  return {
    kind: isVideo ? 'video' : 'image',
    provider: isVideo ? resolved.videoProvider : resolved.imageProvider,
    providerSource: isVideo ? resolved.videoProviderSource : resolved.imageProviderSource,
    providerSourceLabel:
      SOURCE_LABEL[isVideo ? resolved.videoProviderSource : resolved.imageProviderSource],
    modelId: isVideo ? resolved.videoModelId : resolved.imageModelId,
    modelSource: isVideo ? resolved.videoModelSource : resolved.imageModelSource,
    modelSourceLabel:
      SOURCE_LABEL[isVideo ? resolved.videoModelSource : resolved.imageModelSource],
  };
}

function resolvePaidAuthorized(_provider) {
  const authorized = Boolean(resolved.paidGenerationAuthorized);
  return {
    authorized,
    adminEnabled: authorized,
    paidGenerationAuthorized: authorized,
    source: 'admin',
    sourceLabel: SOURCE_LABEL.admin,
  };
}

function publicPaidStatus() {
  const authorized = Boolean(resolved.paidGenerationAuthorized);
  return {
    paidGenerationAuthorized: authorized,
    /** @deprecated aliases for older UI/clients */
    replicateAuthorized: authorized,
    falAuthorized: authorized,
    replicate: { adminEnabled: authorized, effective: authorized },
    fal: { adminEnabled: authorized, effective: authorized },
    autoSwitchPaidProvider: false,
    autoRotateAccounts: false,
    autoRotateApiKeys: false,
    sourceOfTruth: 'Admin Dashboard',
    note:
      'One Allow Paid Generation toggle. Selected provider + active key only. Balances never invented; keys never auto-rotated.',
  };
}

function hasCredential(provider) {
  return Boolean(resolveActiveCredential(provider).token);
}

function publicCredentialStatus() {
  const replicate = resolveActiveCredential('replicate');
  const fal = resolveActiveCredential('fal');
  return {
    replicate: {
      masked: replicate.masked,
      source: replicate.source,
      sourceLabel: replicate.sourceLabel,
      hasDatabaseValue: replicate.adminOverride,
      hasEnvironmentValue: Boolean(env.replicateApiToken),
      encryptedAtRest: replicate.source === 'admin',
    },
    fal: {
      masked: fal.masked,
      source: fal.source,
      sourceLabel: fal.sourceLabel,
      hasDatabaseValue: fal.adminOverride,
      hasEnvironmentValue: Boolean(env.falKey),
      encryptedAtRest: fal.source === 'admin',
    },
    gemini: {
      masked: maskSecret(resolved.geminiApiKey),
      source: resolved.geminiKeySource,
      sourceLabel: SOURCE_LABEL[resolved.geminiKeySource] || resolved.geminiKeySource,
      hasDatabaseValue: resolved.geminiKeySource === 'admin',
      hasEnvironmentValue: Boolean(env.geminiApiKey),
      encryptedAtRest: resolved.geminiKeySource === 'admin',
    },
    runware: {
      masked: maskSecret(resolved.runwareApiKey),
      source: resolved.runwareKeySource,
      sourceLabel: SOURCE_LABEL[resolved.runwareKeySource] || resolved.runwareKeySource,
      hasDatabaseValue: resolved.runwareKeySource === 'admin',
      hasEnvironmentValue: Boolean(env.runwareApiKey),
      encryptedAtRest: resolved.runwareKeySource === 'admin',
    },
    openrouter: {
      masked: maskSecret(resolved.openrouterApiKey),
      source: resolved.openrouterKeySource,
      sourceLabel: SOURCE_LABEL[resolved.openrouterKeySource] || resolved.openrouterKeySource,
      hasDatabaseValue: resolved.openrouterKeySource === 'admin',
      hasEnvironmentValue: Boolean(env.openrouterApiKey),
      encryptedAtRest: resolved.openrouterKeySource === 'admin',
    },
    priority: 'Admin Configuration overrides Environment Default when set.',
    note: 'Full secrets are never returned. Active key never silently falls back to another key on failure/credits.',
    paidUsageUnchanged:
      'Updating credentials never enables paid usage or rotates free accounts.',
    neverAutoRotate: true,
    neverAutoSwitchPaidProvider: true,
    decryptError: resolved.credentialDecryptError,
  };
}

function publicRoutingStatus() {
  const image = resolveRouting('image');
  const video = resolveRouting('video');
  return {
    imageProvider: image.provider,
    videoProvider: video.provider,
    imageModelId: image.modelId,
    videoModelId: video.modelId,
    imageProviderSource: image.providerSource,
    videoProviderSource: video.providerSource,
    imageProviderSourceLabel: image.providerSourceLabel,
    videoProviderSourceLabel: video.providerSourceLabel,
    imageModelSource: image.modelSource,
    videoModelSource: video.modelSource,
    imageModelSourceLabel: image.modelSourceLabel,
    videoModelSourceLabel: video.modelSourceLabel,
    paidGenerationAuthorized: resolved.paidGenerationAuthorized,
    envBootstrapProvider: env.aiProvider,
    appliedImmediately: true,
  };
}

module.exports = {
  SOURCE_LABEL,
  resolved,
  applyResolvedSettings,
  getResolvedSnapshot,
  resolveActiveCredential,
  setResolvedCredential,
  resolveCredentialFromRow,
  resolveRouting,
  resolvePaidAuthorized,
  publicPaidStatus,
  hasCredential,
  publicCredentialStatus,
  publicRoutingStatus,
  envCredential,
  envModel,
  isEncrypted,
  maskSecret,
};
