'use strict';

const { env } = require('./env');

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
  replicateApiToken: env.replicateApiToken || '',
  replicateTokenFromDb: false,
  falApiKey: env.falKey || '',
  falKeyFromDb: false,
  // Runtime routing (DB overrides env for NEW jobs)
  imageProvider: env.aiProvider || 'replicate',
  videoProvider: env.aiProvider || 'replicate',
  imageModelId: env.replicateImageModel,
  videoModelId: env.replicateVideoModel,
  replicatePaidAuthorized: env.replicatePaidAuthorized,
  falPaidAuthorized: env.falPaidAuthorized,
};

function applySettingsRow(row) {
  if (!row) return runtime;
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

  if (row.replicateApiToken && row.replicateApiToken.trim()) {
    runtime.replicateApiToken = row.replicateApiToken.trim();
    runtime.replicateTokenFromDb = true;
  } else {
    runtime.replicateApiToken = env.replicateApiToken || '';
    runtime.replicateTokenFromDb = false;
  }

  if (row.falApiKey && String(row.falApiKey).trim()) {
    runtime.falApiKey = String(row.falApiKey).trim();
    runtime.falKeyFromDb = true;
  } else {
    runtime.falApiKey = env.falKey || '';
    runtime.falKeyFromDb = false;
  }

  if (row.imageProvider) runtime.imageProvider = String(row.imageProvider).toLowerCase();
  if (row.videoProvider) runtime.videoProvider = String(row.videoProvider).toLowerCase();
  if (row.activeImageModelId) runtime.imageModelId = row.activeImageModelId;
  else {
    runtime.imageModelId =
      runtime.imageProvider === 'fal' ? env.falImageModel : env.replicateImageModel;
  }
  if (row.activeVideoModelId) runtime.videoModelId = row.activeVideoModelId;
  else {
    runtime.videoModelId =
      runtime.videoProvider === 'fal' ? env.falVideoModel : env.replicateVideoModel;
  }

  // DB paid flags override env when present on row (schema defaults false)
  if (typeof row.replicatePaidAuthorized === 'boolean') {
    runtime.replicatePaidAuthorized =
      row.replicatePaidAuthorized || env.replicatePaidAuthorized;
  }
  if (typeof row.falPaidAuthorized === 'boolean') {
    runtime.falPaidAuthorized = row.falPaidAuthorized || env.falPaidAuthorized;
  }

  return runtime;
}

function maskSecret(value) {
  if (!value) return null;
  const s = String(value);
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

/** Documented list prices for estimates only — not actual billing. */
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
  maskSecret,
  estimateCostUsd,
  estimateSeedanceCostUsd,
  estimateVideoCostUsd,
  ESTIMATED_USD,
  SEEDANCE_USD_PER_SEC,
};
