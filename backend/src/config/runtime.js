'use strict';

const { env } = require('./env');

/**
 * In-memory runtime config hydrated from AppSettings + env defaults.
 * Token/limit changes update this object and clear provider caches —
 * they never wipe generation history or usage rows.
 */
const runtime = {
  dailyImageLimit: env.limits.dailyImage,
  dailyVideoLimit: env.limits.dailyVideo,
  monthlyImageLimit: env.limits.monthlyImage,
  monthlyVideoLimit: env.limits.monthlyVideo,
  maxConcurrentPerUser: env.limits.maxConcurrentPerUser,
  usageTimezone: process.env.USAGE_TIMEZONE || 'UTC',
  /** Effective Replicate token (DB override wins over env). */
  replicateApiToken: env.replicateApiToken || '',
  /** True when token comes from AppSettings override. */
  replicateTokenFromDb: false,
};

function applySettingsRow(row) {
  if (!row) return runtime;
  runtime.dailyImageLimit = row.dailyImageLimit;
  runtime.dailyVideoLimit = row.dailyVideoLimit;
  runtime.monthlyImageLimit = row.monthlyImageLimit;
  runtime.monthlyVideoLimit = row.monthlyVideoLimit;
  runtime.maxConcurrentPerUser = row.maxConcurrentPerUser;
  runtime.usageTimezone = row.usageTimezone || runtime.usageTimezone;

  if (row.replicateApiToken && row.replicateApiToken.trim()) {
    runtime.replicateApiToken = row.replicateApiToken.trim();
    runtime.replicateTokenFromDb = true;
  } else {
    runtime.replicateApiToken = env.replicateApiToken || '';
    runtime.replicateTokenFromDb = false;
  }
  return runtime;
}

function maskSecret(value) {
  if (!value) return null;
  const s = String(value);
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

module.exports = {
  runtime,
  applySettingsRow,
  maskSecret,
};
