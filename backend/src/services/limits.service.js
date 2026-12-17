'use strict';

const { prisma } = require('../config/db');
const { runtime } = require('../config/runtime');
const { AppError } = require('../utils/AppError');
const { adminExemptFromUserLimits } = require('./adminAccess.service');
const {
  dailyKeyInTimezone,
  monthlyKeyInTimezone,
} = require('../utils/timezone');

function dailyKey(date = new Date()) {
  return dailyKeyInTimezone(runtime.usageTimezone, date);
}

function monthlyKey(date = new Date()) {
  return monthlyKeyInTimezone(runtime.usageTimezone, date);
}

async function getUserLimits(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      dailyImageLimitOverride: true,
      dailyVideoLimitOverride: true,
    },
  });
  return {
    dailyImage:
      user?.dailyImageLimitOverride != null
        ? user.dailyImageLimitOverride
        : runtime.dailyImageLimit,
    dailyVideo:
      user?.dailyVideoLimitOverride != null
        ? user.dailyVideoLimitOverride
        : runtime.dailyVideoLimit,
  };
}

async function getOrCreateUserCounter(userId, periodType, periodKey) {
  return prisma.usageCounter.upsert({
    where: {
      userId_periodType_periodKey: { userId, periodType, periodKey },
    },
    create: {
      userId,
      periodType,
      periodKey,
      imageCount: 0,
      videoCount: 0,
      imageReserved: 0,
      videoReserved: 0,
    },
    update: {},
  });
}

async function getOrCreateGlobalCounter(periodKey) {
  return prisma.globalUsageCounter.upsert({
    where: { periodKey },
    create: {
      periodKey,
      imageCount: 0,
      videoCount: 0,
      imageReserved: 0,
      videoReserved: 0,
    },
    update: {},
  });
}

function assertFeatureEnabled(type) {
  if (runtime.generationsPaused) {
    throw new AppError(
      runtime.pauseReason ||
        'New generations are paused by an administrator (often due to provider billing/credits).',
      503,
      'GENERATIONS_PAUSED'
    );
  }
  if (type === 'image' && !runtime.imageGenerationEnabled) {
    throw new AppError('Image generation is disabled by an administrator.', 403, 'IMAGE_DISABLED');
  }
  if (type === 'video' && !runtime.videoGenerationEnabled) {
    throw new AppError('Video generation is disabled by an administrator.', 403, 'VIDEO_DISABLED');
  }
}

/**
 * Enforce app limits and reserve quota BEFORE provider submit.
 * Effective usage = committed + reserved (blocks concurrent bypass).
 */
async function reserveQuota(userId, type) {
  assertFeatureEnabled(type);

  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const userLimits = await getUserLimits(userId);

  const daily = await getOrCreateUserCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateUserCounter(userId, 'monthly', monthKey);
  const global = await getOrCreateGlobalCounter(dayKey);

  const dailyLimit = type === 'image' ? userLimits.dailyImage : userLimits.dailyVideo;
  const monthlyLimit =
    type === 'image' ? runtime.monthlyImageLimit : runtime.monthlyVideoLimit;
  const globalLimit =
    type === 'image' ? runtime.globalDailyImageLimit : runtime.globalDailyVideoLimit;

  const dailyUsed =
    type === 'image'
      ? daily.imageCount + daily.imageReserved
      : daily.videoCount + daily.videoReserved;
  const monthlyUsed =
    type === 'image'
      ? monthly.imageCount + monthly.imageReserved
      : monthly.videoCount + monthly.videoReserved;
  const globalUsed =
    type === 'image'
      ? global.imageCount + global.imageReserved
      : global.videoCount + global.videoReserved;

  const adminExempt = await adminExemptFromUserLimits(userId);

  if (!adminExempt && dailyUsed >= dailyLimit) {
    throw new AppError(
      `Daily ${type} limit reached (${dailyUsed}/${dailyLimit}). Resets at midnight (${runtime.usageTimezone}). Application limit — not a provider credit error.`,
      429,
      'APP_DAILY_LIMIT'
    );
  }
  if (!adminExempt && monthlyUsed >= monthlyLimit) {
    throw new AppError(
      `Monthly ${type} limit reached (${monthlyUsed}/${monthlyLimit}). Application limit.`,
      429,
      'APP_MONTHLY_LIMIT'
    );
  }
  if (globalUsed >= globalLimit) {
    throw new AppError(
      `Global daily ${type} limit reached (${globalUsed}/${globalLimit}). Try again after midnight (${runtime.usageTimezone}).`,
      429,
      'APP_GLOBAL_DAILY_LIMIT'
    );
  }

  const active = await prisma.generationJob.count({
    where: {
      userId,
      status: { in: ['queued', 'processing'] },
    },
  });
  if (!adminExempt && active >= runtime.maxConcurrentPerUser) {
    throw new AppError(
      `Too many active jobs (max ${runtime.maxConcurrentPerUser}).`,
      429,
      'APP_CONCURRENT_LIMIT'
    );
  }

  const reservedField = type === 'image' ? 'imageReserved' : 'videoReserved';
  await Promise.all([
    prisma.usageCounter.update({
      where: { id: daily.id },
      data: { [reservedField]: { increment: 1 } },
    }),
    prisma.usageCounter.update({
      where: { id: monthly.id },
      data: { [reservedField]: { increment: 1 } },
    }),
    prisma.globalUsageCounter.update({
      where: { id: global.id },
      data: { [reservedField]: { increment: 1 } },
    }),
  ]);

  return { dayKey, monthKey, reserved: true };
}

/** Commit reserved quota after successful provider submit. */
async function commitQuota(userId, type) {
  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const countField = type === 'image' ? 'imageCount' : 'videoCount';
  const reservedField = type === 'image' ? 'imageReserved' : 'videoReserved';

  const daily = await getOrCreateUserCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateUserCounter(userId, 'monthly', monthKey);
  const global = await getOrCreateGlobalCounter(dayKey);

  await Promise.all([
    prisma.usageCounter.update({
      where: { id: daily.id },
      data: {
        [countField]: { increment: 1 },
        [reservedField]: { set: Math.max(0, daily[reservedField] - 1) },
      },
    }),
    prisma.usageCounter.update({
      where: { id: monthly.id },
      data: {
        [countField]: { increment: 1 },
        [reservedField]: { set: Math.max(0, monthly[reservedField] - 1) },
      },
    }),
    prisma.globalUsageCounter.update({
      where: { id: global.id },
      data: {
        [countField]: { increment: 1 },
        [reservedField]: { set: Math.max(0, global[reservedField] - 1) },
      },
    }),
  ]);
}

/** Release reservation when provider submit fails. */
async function releaseQuota(userId, type) {
  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const reservedField = type === 'image' ? 'imageReserved' : 'videoReserved';

  const daily = await getOrCreateUserCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateUserCounter(userId, 'monthly', monthKey);
  const global = await getOrCreateGlobalCounter(dayKey);

  await Promise.all([
    prisma.usageCounter.update({
      where: { id: daily.id },
      data: {
        [reservedField]: { set: Math.max(0, daily[reservedField] - 1) },
      },
    }),
    prisma.usageCounter.update({
      where: { id: monthly.id },
      data: {
        [reservedField]: { set: Math.max(0, monthly[reservedField] - 1) },
      },
    }),
    prisma.globalUsageCounter.update({
      where: { id: global.id },
      data: {
        [reservedField]: { set: Math.max(0, global[reservedField] - 1) },
      },
    }),
  ]);
}

/** @deprecated use reserve/commit/release — kept for summary helpers */
async function assertWithinLimits(userId, type) {
  await reserveQuota(userId, type);
  await releaseQuota(userId, type);
}

async function incrementUsage(userId, type) {
  await commitQuota(userId, type);
}

async function getUsageSummary(userId) {
  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const userLimits = await getUserLimits(userId);
  const daily = await getOrCreateUserCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateUserCounter(userId, 'monthly', monthKey);
  const global = await getOrCreateGlobalCounter(dayKey);

  return {
    timezone: runtime.usageTimezone,
    periodKey: dayKey,
    features: {
      imageEnabled: runtime.imageGenerationEnabled,
      videoEnabled: runtime.videoGenerationEnabled,
      paused: runtime.generationsPaused,
      pauseReason: runtime.pauseReason,
    },
    daily: {
      images: daily.imageCount,
      videos: daily.videoCount,
      imageReserved: daily.imageReserved,
      videoReserved: daily.videoReserved,
      imageLimit: userLimits.dailyImage,
      videoLimit: userLimits.dailyVideo,
    },
    monthly: {
      images: monthly.imageCount,
      videos: monthly.videoCount,
      imageLimit: runtime.monthlyImageLimit,
      videoLimit: runtime.monthlyVideoLimit,
    },
    globalDaily: {
      images: global.imageCount,
      videos: global.videoCount,
      imageLimit: runtime.globalDailyImageLimit,
      videoLimit: runtime.globalDailyVideoLimit,
    },
    maxConcurrentJobs: runtime.maxConcurrentPerUser,
    note: `Daily counters reset at midnight (${runtime.usageTimezone}).`,
  };
}

module.exports = {
  assertWithinLimits,
  incrementUsage,
  getUsageSummary,
  reserveQuota,
  commitQuota,
  releaseQuota,
  getUserLimits,
  dailyKey,
  monthlyKey,
  assertFeatureEnabled,
};
