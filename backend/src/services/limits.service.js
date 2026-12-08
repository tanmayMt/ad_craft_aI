'use strict';

const { prisma } = require('../config/db');
const { runtime } = require('../config/runtime');
const { AppError } = require('../utils/AppError');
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

async function getOrCreateCounter(userId, periodType, periodKey) {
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
    },
    update: {},
  });
}

/**
 * Application-level limits (separate from provider rate limits / credits).
 */
async function assertWithinLimits(userId, type) {
  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const daily = await getOrCreateCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateCounter(userId, 'monthly', monthKey);

  const dailyLimit =
    type === 'image' ? runtime.dailyImageLimit : runtime.dailyVideoLimit;
  const monthlyLimit =
    type === 'image' ? runtime.monthlyImageLimit : runtime.monthlyVideoLimit;
  const dailyCount = type === 'image' ? daily.imageCount : daily.videoCount;
  const monthlyCount = type === 'image' ? monthly.imageCount : monthly.videoCount;

  if (dailyCount >= dailyLimit) {
    throw new AppError(
      `Daily ${type} generation limit reached (${dailyCount}/${dailyLimit}). ` +
        `Limits reset at midnight (${runtime.usageTimezone}). ` +
        `This is an application limit — not a Replicate credit or rate-limit error.`,
      429,
      'APP_DAILY_LIMIT'
    );
  }
  if (monthlyCount >= monthlyLimit) {
    throw new AppError(
      `Monthly ${type} generation limit reached (${monthlyCount}/${monthlyLimit}). ` +
        `This is an application limit — not a provider credit error.`,
      429,
      'APP_MONTHLY_LIMIT'
    );
  }

  const active = await prisma.generationJob.count({
    where: {
      userId,
      status: { in: ['queued', 'processing'] },
    },
  });
  if (active >= runtime.maxConcurrentPerUser) {
    throw new AppError(
      `Too many active jobs (max ${runtime.maxConcurrentPerUser}). Wait for one to finish.`,
      429,
      'APP_CONCURRENT_LIMIT'
    );
  }
}

async function incrementUsage(userId, type) {
  const field = type === 'image' ? 'imageCount' : 'videoCount';
  const day = dailyKey();
  const month = monthlyKey();

  await Promise.all([
    prisma.usageCounter.upsert({
      where: {
        userId_periodType_periodKey: {
          userId,
          periodType: 'daily',
          periodKey: day,
        },
      },
      create: {
        userId,
        periodType: 'daily',
        periodKey: day,
        imageCount: type === 'image' ? 1 : 0,
        videoCount: type === 'video' ? 1 : 0,
      },
      update: { [field]: { increment: 1 } },
    }),
    prisma.usageCounter.upsert({
      where: {
        userId_periodType_periodKey: {
          userId,
          periodType: 'monthly',
          periodKey: month,
        },
      },
      create: {
        userId,
        periodType: 'monthly',
        periodKey: month,
        imageCount: type === 'image' ? 1 : 0,
        videoCount: type === 'video' ? 1 : 0,
      },
      update: { [field]: { increment: 1 } },
    }),
  ]);
}

async function getUsageSummary(userId) {
  const dayKey = dailyKey();
  const monthKey = monthlyKey();
  const daily = await getOrCreateCounter(userId, 'daily', dayKey);
  const monthly = await getOrCreateCounter(userId, 'monthly', monthKey);
  return {
    timezone: runtime.usageTimezone,
    periodKey: dayKey,
    daily: {
      images: daily.imageCount,
      videos: daily.videoCount,
      imageLimit: runtime.dailyImageLimit,
      videoLimit: runtime.dailyVideoLimit,
    },
    monthly: {
      images: monthly.imageCount,
      videos: monthly.videoCount,
      imageLimit: runtime.monthlyImageLimit,
      videoLimit: runtime.monthlyVideoLimit,
    },
    maxConcurrentJobs: runtime.maxConcurrentPerUser,
    note:
      'Daily counters reset automatically at midnight in the configured timezone. Past usage rows are retained.',
  };
}

module.exports = {
  assertWithinLimits,
  incrementUsage,
  getUsageSummary,
  dailyKey,
  monthlyKey,
};
