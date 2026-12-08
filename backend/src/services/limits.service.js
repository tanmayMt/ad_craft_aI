'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');

function dailyKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function monthlyKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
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

async function assertWithinLimits(userId, type) {
  const daily = await getOrCreateCounter(userId, 'daily', dailyKey());
  const monthly = await getOrCreateCounter(userId, 'monthly', monthlyKey());

  const dailyLimit = type === 'image' ? env.limits.dailyImage : env.limits.dailyVideo;
  const monthlyLimit = type === 'image' ? env.limits.monthlyImage : env.limits.monthlyVideo;
  const dailyCount = type === 'image' ? daily.imageCount : daily.videoCount;
  const monthlyCount = type === 'image' ? monthly.imageCount : monthly.videoCount;

  if (dailyCount >= dailyLimit) {
    throw new AppError(
      `Daily ${type} generation limit reached (${dailyLimit}). Try again tomorrow.`,
      429,
      'DAILY_LIMIT'
    );
  }
  if (monthlyCount >= monthlyLimit) {
    throw new AppError(
      `Monthly ${type} generation limit reached (${monthlyLimit}).`,
      429,
      'MONTHLY_LIMIT'
    );
  }

  const active = await prisma.generationJob.count({
    where: {
      userId,
      status: { in: ['queued', 'processing'] },
    },
  });
  if (active >= env.limits.maxConcurrentPerUser) {
    throw new AppError(
      `Too many active jobs (max ${env.limits.maxConcurrentPerUser}). Wait for one to finish.`,
      429,
      'CONCURRENT_LIMIT'
    );
  }
}

async function incrementUsage(userId, type) {
  const field = type === 'image' ? 'imageCount' : 'videoCount';
  const daily = dailyKey();
  const monthly = monthlyKey();

  await Promise.all([
    prisma.usageCounter.upsert({
      where: {
        userId_periodType_periodKey: {
          userId,
          periodType: 'daily',
          periodKey: daily,
        },
      },
      create: {
        userId,
        periodType: 'daily',
        periodKey: daily,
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
          periodKey: monthly,
        },
      },
      create: {
        userId,
        periodType: 'monthly',
        periodKey: monthly,
        imageCount: type === 'image' ? 1 : 0,
        videoCount: type === 'video' ? 1 : 0,
      },
      update: { [field]: { increment: 1 } },
    }),
  ]);
}

async function getUsageSummary(userId) {
  const daily = await getOrCreateCounter(userId, 'daily', dailyKey());
  const monthly = await getOrCreateCounter(userId, 'monthly', monthlyKey());
  return {
    daily: {
      images: daily.imageCount,
      videos: daily.videoCount,
      imageLimit: env.limits.dailyImage,
      videoLimit: env.limits.dailyVideo,
    },
    monthly: {
      images: monthly.imageCount,
      videos: monthly.videoCount,
      imageLimit: env.limits.monthlyImage,
      videoLimit: env.limits.monthlyVideo,
    },
    maxConcurrentJobs: env.limits.maxConcurrentPerUser,
  };
}

module.exports = {
  assertWithinLimits,
  incrementUsage,
  getUsageSummary,
};
