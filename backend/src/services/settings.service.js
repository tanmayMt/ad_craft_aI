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
    applySettingsRow(existing);
    return existing;
  }

  const created = await prisma.appSettings.create({
    data: {
      id: SETTINGS_ID,
      dailyImageLimit: env.limits.dailyImage,
      dailyVideoLimit: env.limits.dailyVideo,
      monthlyImageLimit: env.limits.monthlyImage,
      monthlyVideoLimit: env.limits.monthlyVideo,
      maxConcurrentPerUser: env.limits.maxConcurrentPerUser,
      usageTimezone: process.env.USAGE_TIMEZONE || 'UTC',
      replicateApiToken: null,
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
    usageTimezone: row.usageTimezone,
    replicateApiTokenMasked: maskSecret(runtime.replicateApiToken),
    replicateTokenSource: runtime.replicateTokenFromDb ? 'database' : 'environment',
    // Explicit: we never auto-rotate tokens or free accounts
    autoRotateAccounts: false,
    updatedAt: row.updatedAt,
  };
}

/**
 * Admin update. Preserves all GenerationJob + UsageCounter records.
 * Token replacement only refreshes the in-memory Replicate client.
 */
async function updateSettings(patch, adminUserId) {
  await ensureSettings();

  const data = {};
  if (patch.dailyImageLimit != null) {
    const n = Number(patch.dailyImageLimit);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      throw new AppError('dailyImageLimit must be an integer 0–100000', 400, 'VALIDATION_ERROR');
    }
    data.dailyImageLimit = n;
  }
  if (patch.dailyVideoLimit != null) {
    const n = Number(patch.dailyVideoLimit);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      throw new AppError('dailyVideoLimit must be an integer 0–100000', 400, 'VALIDATION_ERROR');
    }
    data.dailyVideoLimit = n;
  }
  if (patch.monthlyImageLimit != null) {
    const n = Number(patch.monthlyImageLimit);
    if (!Number.isInteger(n) || n < 0 || n > 1000000) {
      throw new AppError('monthlyImageLimit must be an integer 0–1000000', 400, 'VALIDATION_ERROR');
    }
    data.monthlyImageLimit = n;
  }
  if (patch.monthlyVideoLimit != null) {
    const n = Number(patch.monthlyVideoLimit);
    if (!Number.isInteger(n) || n < 0 || n > 1000000) {
      throw new AppError('monthlyVideoLimit must be an integer 0–1000000', 400, 'VALIDATION_ERROR');
    }
    data.monthlyVideoLimit = n;
  }
  if (patch.maxConcurrentPerUser != null) {
    const n = Number(patch.maxConcurrentPerUser);
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      throw new AppError('maxConcurrentPerUser must be an integer 1–100', 400, 'VALIDATION_ERROR');
    }
    data.maxConcurrentPerUser = n;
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

  let tokenChanged = false;
  if (Object.prototype.hasOwnProperty.call(patch, 'replicateApiToken')) {
    const raw = patch.replicateApiToken;
    if (raw === null || raw === '') {
      // Clear override → fall back to env token (never invents another account)
      data.replicateApiToken = null;
      tokenChanged = true;
    } else if (typeof raw === 'string' && raw.trim()) {
      if (raw.includes('•')) {
        throw new AppError(
          'Paste a full Replicate API token to replace it (masked values are not accepted).',
          400,
          'VALIDATION_ERROR'
        );
      }
      data.replicateApiToken = raw.trim();
      tokenChanged = true;
    }
  }

  data.updatedByUserId = adminUserId || null;

  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data,
  });

  applySettingsRow(updated);

  // Rebuild provider clients with the new token; do NOT touch jobs/history
  if (tokenChanged) {
    clearProviderCache();
  }

  return getPublicSettings();
}

module.exports = {
  ensureSettings,
  getPublicSettings,
  updateSettings,
};
