'use strict';

const { env } = require('./env');
const {
  applyResolvedSettings,
  resolved,
  maskSecret,
  isEncrypted,
} = require('./configResolver');

/**
 * Mutable runtime mirror used by services.
 * Always kept in sync with configResolver via applySettingsRow.
 */
const runtime = {
  dailyImageLimit: env.limits.dailyImage,
  dailyVideoLimit: env.limits.dailyVideo,
  monthlyImageLimit: env.limits.monthlyImage,
  monthlyVideoLimit: env.limits.monthlyVideo,
  maxConcurrentPerUser: env.limits.maxConcurrentPerUser,
  globalDailyImageLimit: 500,
  globalDailyVideoLimit: 100,
  imageGenerationEnabled: true,
  videoGenerationEnabled: true,
  generationsPaused: false,
  pauseReason: null,
  usageTimezone: process.env.USAGE_TIMEZONE || 'Asia/Kolkata',
  replicateApiToken: resolved.replicateApiToken,
  /** @deprecated use replicateTokenSource === 'admin' */
  replicateTokenFromDb: false,
  replicateTokenSource: resolved.replicateTokenSource,
  falApiKey: resolved.falApiKey,
  falKeyFromDb: false,
  falKeySource: resolved.falKeySource,
  imageProvider: resolved.imageProvider,
  videoProvider: resolved.videoProvider,
  imageProviderSource: resolved.imageProviderSource,
  videoProviderSource: resolved.videoProviderSource,
  imageModelId: resolved.imageModelId,
  videoModelId: resolved.videoModelId,
  imageModelSource: resolved.imageModelSource,
  videoModelSource: resolved.videoModelSource,
  replicatePaidAuthorized: resolved.replicatePaidAuthorized,
  falPaidAuthorized: resolved.falPaidAuthorized,
  replicateAdminEnabled: resolved.replicateAdminEnabled,
  falAdminEnabled: resolved.falAdminEnabled,
  freeOnlyMode: resolved.freeOnlyMode,
  activeReplicateKeyId: resolved.activeReplicateKeyId,
  activeFalKeyId: resolved.activeFalKeyId,
  activeReplicateKeyName: resolved.activeReplicateKeyName,
  activeFalKeyName: resolved.activeFalKeyName,
  /** @type {Record<string, { previous?: string, current?: string, updatedAt?: Date }>} */
  credentialEpoch: {},
};

function syncRuntimeFromResolved() {
  runtime.replicateApiToken = resolved.replicateApiToken;
  runtime.replicateTokenSource = resolved.replicateTokenSource;
  runtime.replicateTokenFromDb = resolved.replicateTokenSource === 'admin';
  runtime.falApiKey = resolved.falApiKey;
  runtime.falKeySource = resolved.falKeySource;
  runtime.falKeyFromDb = resolved.falKeySource === 'admin';
  runtime.imageProvider = resolved.imageProvider;
  runtime.videoProvider = resolved.videoProvider;
  runtime.imageProviderSource = resolved.imageProviderSource;
  runtime.videoProviderSource = resolved.videoProviderSource;
  runtime.imageModelId = resolved.imageModelId;
  runtime.videoModelId = resolved.videoModelId;
  runtime.imageModelSource = resolved.imageModelSource;
  runtime.videoModelSource = resolved.videoModelSource;
  runtime.replicatePaidAuthorized = resolved.replicatePaidAuthorized;
  runtime.falPaidAuthorized = resolved.falPaidAuthorized;
  runtime.replicateAdminEnabled = resolved.replicateAdminEnabled;
  runtime.falAdminEnabled = resolved.falAdminEnabled;
  runtime.freeOnlyMode = resolved.freeOnlyMode;
  runtime.activeReplicateKeyId = resolved.activeReplicateKeyId;
  runtime.activeFalKeyId = resolved.activeFalKeyId;
  runtime.activeReplicateKeyName = resolved.activeReplicateKeyName;
  runtime.activeFalKeyName = resolved.activeFalKeyName;
}

/**
 * Apply AppSettings row → centralized resolver → runtime mirror.
 * Admin overrides beat .env. No silent credential fallback on decrypt failure.
 */
function applySettingsRow(row) {
  if (row) {
    runtime.dailyImageLimit = row.dailyImageLimit;
    runtime.dailyVideoLimit = row.dailyVideoLimit;
    runtime.monthlyImageLimit = row.monthlyImageLimit;
    runtime.monthlyVideoLimit = row.monthlyVideoLimit;
    runtime.maxConcurrentPerUser = row.maxConcurrentPerUser;
    runtime.globalDailyImageLimit = row.globalDailyImageLimit ?? runtime.globalDailyImageLimit;
    runtime.globalDailyVideoLimit = row.globalDailyVideoLimit ?? runtime.globalDailyVideoLimit;
    runtime.imageGenerationEnabled = row.imageGenerationEnabled !== false;
    runtime.videoGenerationEnabled = row.videoGenerationEnabled !== false;
    runtime.generationsPaused = Boolean(row.generationsPaused);
    runtime.pauseReason = row.pauseReason || null;
    runtime.usageTimezone = row.usageTimezone || runtime.usageTimezone;
  }

  applyResolvedSettings(row);
  syncRuntimeFromResolved();
  return runtime;
}

// Initialize from env before DB loads
applyResolvedSettings(null);
syncRuntimeFromResolved();

const ESTIMATED_USD = {
  'black-forest-labs/flux-kontext-pro': 0.04,
  'minimax/video-01': 0.5,
  'fal-ai/nano-banana/edit': 0.08,
  'fal-ai/kling-video/v2.5-turbo/pro/image-to-video': 0.7,
};

const SEEDANCE_USD_PER_SEC = {
  '480p': 0.1028,
  '720p': 0.2312,
  '4k': 1.1,
};

function estimateCostUsd(model) {
  if (!model) return null;
  if (/seedance/i.test(model)) return null;
  if (ESTIMATED_USD[model] != null) return ESTIMATED_USD[model];
  const key = Object.keys(ESTIMATED_USD).find((k) => model.includes(k) || k.includes(model));
  return key ? ESTIMATED_USD[key] : null;
}

function estimateSeedanceCostUsd({ durationSec, resolution = '720p' }) {
  const rate = SEEDANCE_USD_PER_SEC[resolution] ?? SEEDANCE_USD_PER_SEC['720p'];
  const seconds = Math.max(4, Math.min(30, Number(durationSec) || 5));
  return Number((rate * seconds).toFixed(4));
}

function estimateVideoCostUsd({ model, durationSec, resolution = '720p' }) {
  if (/seedance/i.test(model || '')) {
    return estimateSeedanceCostUsd({ durationSec, resolution });
  }
  const unit = estimateCostUsd(model);
  if (unit == null) return null;
  const clips = Math.max(1, Math.ceil((Number(durationSec) || 6) / 6));
  return Number((unit * clips).toFixed(4));
}

module.exports = {
  runtime,
  applySettingsRow,
  syncRuntimeFromResolved,
  maskSecret,
  estimateCostUsd,
  estimateSeedanceCostUsd,
  estimateVideoCostUsd,
  ESTIMATED_USD,
  SEEDANCE_USD_PER_SEC,
  isEncrypted,
};
