'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { runtime, applySettingsRow, maskSecret } = require('../config/runtime');
const { clearProviderCache } = require('../providers/factory');
const { AppError } = require('../utils/AppError');

const SETTINGS_ID = 'default';

async function ensureSettings() {
  const existing = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  if (existing) {
    // Prefer Asia/Kolkata if still on old UTC default from earlier installs and env says Kolkata
    applySettingsRow(existing);
    return existing;
  }

  // First-time bootstrap only: copy env paid flags / providers into Admin row.
  // Later Admin changes are authoritative and are never overwritten from .env.
  const created = await prisma.appSettings.create({
    data: {
      id: SETTINGS_ID,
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
      usageTimezone: process.env.USAGE_TIMEZONE || 'Asia/Kolkata',
      replicateApiToken: null,
      falApiKey: null,
      imageProvider: env.aiProvider || 'replicate',
      videoProvider: env.aiProvider || 'replicate',
      replicatePaidAuthorized: Boolean(env.replicatePaidAuthorized),
      falPaidAuthorized: Boolean(env.falPaidAuthorized),
    },
  });
  applySettingsRow(created);
  return created;
}

async function getPublicSettings() {
  const row = await ensureSettings();
  return {
    dailyImageLimit: row.dailyImageLimit,
    dailyVideoLimit: row.dailyVideoLimit,
    monthlyImageLimit: row.monthlyImageLimit,
    monthlyVideoLimit: row.monthlyVideoLimit,
    maxConcurrentPerUser: row.maxConcurrentPerUser,
    globalDailyImageLimit: row.globalDailyImageLimit,
    globalDailyVideoLimit: row.globalDailyVideoLimit,
    imageGenerationEnabled: row.imageGenerationEnabled,
    videoGenerationEnabled: row.videoGenerationEnabled,
    generationsPaused: row.generationsPaused,
    pauseReason: row.pauseReason,
    creditAlert: {
      active: Boolean(row.creditAlertActive),
      message: row.creditAlertMessage || null,
      at: row.creditAlertAt || null,
      jobId: row.creditAlertJobId || null,
    },
    usageTimezone: row.usageTimezone,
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
    imageProvider: runtime.imageProvider,
    videoProvider: runtime.videoProvider,
    activeImageModelId: runtime.imageModelId,
    activeVideoModelId: runtime.videoModelId,
    imageProviderSource: runtime.imageProviderSource,
    videoProviderSource: runtime.videoProviderSource,
    replicatePaidAuthorized: runtime.replicatePaidAuthorized,
    falPaidAuthorized: runtime.falPaidAuthorized,
    activeProvider: runtime.videoProvider || runtime.imageProvider,
    autoRotateAccounts: false,
    autoSwitchPaidProvider: false,
    configPriority: 'Admin Configuration overrides Environment Default',
    updatedAt: row.updatedAt,
  };
}

function intField(name, value, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new AppError(`${name} must be an integer ${min}–${max}`, 400, 'VALIDATION_ERROR');
  }
  return n;
}

async function updateSettings(patch, adminUserId) {
  await ensureSettings();
  const data = {};

  if (patch.dailyImageLimit != null) data.dailyImageLimit = intField('dailyImageLimit', patch.dailyImageLimit, 0, 100000);
  if (patch.dailyVideoLimit != null) data.dailyVideoLimit = intField('dailyVideoLimit', patch.dailyVideoLimit, 0, 100000);
  if (patch.monthlyImageLimit != null) data.monthlyImageLimit = intField('monthlyImageLimit', patch.monthlyImageLimit, 0, 1000000);
  if (patch.monthlyVideoLimit != null) data.monthlyVideoLimit = intField('monthlyVideoLimit', patch.monthlyVideoLimit, 0, 1000000);
  if (patch.maxConcurrentPerUser != null) data.maxConcurrentPerUser = intField('maxConcurrentPerUser', patch.maxConcurrentPerUser, 1, 100);
  if (patch.globalDailyImageLimit != null) data.globalDailyImageLimit = intField('globalDailyImageLimit', patch.globalDailyImageLimit, 0, 1000000);
  if (patch.globalDailyVideoLimit != null) data.globalDailyVideoLimit = intField('globalDailyVideoLimit', patch.globalDailyVideoLimit, 0, 1000000);

  if (patch.imageGenerationEnabled != null) data.imageGenerationEnabled = Boolean(patch.imageGenerationEnabled);
  if (patch.videoGenerationEnabled != null) data.videoGenerationEnabled = Boolean(patch.videoGenerationEnabled);
  if (patch.generationsPaused != null) {
    data.generationsPaused = Boolean(patch.generationsPaused);
    if (!data.generationsPaused) {
      data.pauseReason = null;
      // Restoring access clears the admin credit alert
      data.creditAlertActive = false;
      data.creditAlertMessage = null;
      data.creditAlertAt = null;
      data.creditAlertJobId = null;
    }
  }
  if (patch.pauseReason !== undefined) data.pauseReason = patch.pauseReason;
  if (patch.acknowledgeCreditAlert === true) {
    data.creditAlertActive = false;
  }

  if (patch.usageTimezone != null) {
    const tz = String(patch.usageTimezone).trim();
    try {
      Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    } catch {
      throw new AppError(`Invalid usageTimezone: ${tz}`, 400, 'VALIDATION_ERROR');
    }
    data.usageTimezone = tz;
  }

  if (
    Object.prototype.hasOwnProperty.call(patch, 'replicateApiToken') ||
    Object.prototype.hasOwnProperty.call(patch, 'falApiKey')
  ) {
    throw new AppError(
      'Use Admin → API Keys (credentials API) to update API credentials. Test before save; Admin overrides environment.',
      400,
      'USE_CREDENTIALS_API'
    );
  }

  data.updatedByUserId = adminUserId || null;
  const updated = await prisma.appSettings.update({ where: { id: SETTINGS_ID }, data });
  applySettingsRow(updated);
  clearProviderCache();
  return getPublicSettings();
}

/**
 * Pause all NEW generations and notify admins.
 * Does not switch providers or enable paid usage.
 * @param {string} reason
 * @param {{ jobId?: string }} [meta]
 */
async function pauseForInsufficientCredits(reason, meta = {}) {
  await ensureSettings();
  const message =
    reason ||
    'Paused: provider reported insufficient credits / billing required. Free accounts are never auto-rotated.';
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      generationsPaused: true,
      pauseReason: message,
      creditAlertActive: true,
      creditAlertMessage: message,
      creditAlertAt: new Date(),
      creditAlertJobId: meta.jobId || null,
    },
  });
  applySettingsRow(updated);
  console.warn(
    '[admin-notify] Insufficient provider credits — generations paused.',
    meta.jobId ? `job=${meta.jobId}` : '',
    message
  );
  return updated;
}

async function setUserDailyLimits(userId, { dailyImageLimitOverride, dailyVideoLimitOverride }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

  const data = {};
  if (dailyImageLimitOverride === null) data.dailyImageLimitOverride = null;
  else if (dailyImageLimitOverride !== undefined) {
    data.dailyImageLimitOverride = intField('dailyImageLimitOverride', dailyImageLimitOverride, 0, 100000);
  }
  if (dailyVideoLimitOverride === null) data.dailyVideoLimitOverride = null;
  else if (dailyVideoLimitOverride !== undefined) {
    data.dailyVideoLimitOverride = intField('dailyVideoLimitOverride', dailyVideoLimitOverride, 0, 100000);
  }

  return prisma.user.update({
    where: { id: userId },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      dailyImageLimitOverride: true,
      dailyVideoLimitOverride: true,
    },
  });
}

module.exports = {
  ensureSettings,
  getPublicSettings,
  updateSettings,
  pauseForInsufficientCredits,
  setUserDailyLimits,
};
