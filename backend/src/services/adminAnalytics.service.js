'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { runtime, estimateCostUsd } = require('../config/runtime');
const { dailyKey } = require('./limits.service');
const {
  verifyReplicateAccount,
  syncReplicatePredictions,
  getSyncedPredictionStats,
} = require('./replicateMonitor.service');
const { getPublicSettings } = require('./settings.service');

async function getJobStats() {
  const [byTypeStatus, byModel, byUser] = await Promise.all([
    prisma.generationJob.groupBy({
      by: ['type', 'status'],
      _count: { _all: true },
    }),
    prisma.generationJob.groupBy({
      by: ['model', 'type'],
      _count: { _all: true },
      _sum: { estimatedCostUsd: true },
    }),
    prisma.generationJob.groupBy({
      by: ['userId', 'type', 'status'],
      _count: { _all: true },
    }),
  ]);

  const imageTotal = byTypeStatus
    .filter((r) => r.type === 'image')
    .reduce((s, r) => s + r._count._all, 0);
  const videoTotal = byTypeStatus
    .filter((r) => r.type === 'video')
    .reduce((s, r) => s + r._count._all, 0);
  const succeeded = byTypeStatus
    .filter((r) => r.status === 'succeeded')
    .reduce((s, r) => s + r._count._all, 0);
  const failed = byTypeStatus
    .filter((r) => r.status === 'failed')
    .reduce((s, r) => s + r._count._all, 0);
  const pending = byTypeStatus
    .filter((r) => r.status === 'queued' || r.status === 'processing')
    .reduce((s, r) => s + r._count._all, 0);

  const userIds = [...new Set(byUser.map((r) => r.userId))];
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      email: true,
      name: true,
      dailyImageLimitOverride: true,
      dailyVideoLimitOverride: true,
    },
  });
  const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

  const dayKey = dailyKey();
  const counters = await prisma.usageCounter.findMany({
    where: { periodType: 'daily', periodKey: dayKey },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  const global = await prisma.globalUsageCounter.findUnique({ where: { periodKey: dayKey } });

  const usageByUser = counters.map((c) => ({
    userId: c.userId,
    email: c.user?.email,
    name: c.user?.name,
    images: c.imageCount,
    videos: c.videoCount,
    imageReserved: c.imageReserved,
    videoReserved: c.videoReserved,
    imageLimit:
      userMap[c.userId]?.dailyImageLimitOverride ?? runtime.dailyImageLimit,
    videoLimit:
      userMap[c.userId]?.dailyVideoLimitOverride ?? runtime.dailyVideoLimit,
  }));

  const usageByModel = byModel.map((r) => ({
    model: r.model,
    type: r.type,
    count: r._count._all,
    estimatedCostUsd: r._sum.estimatedCostUsd || estimateCostUsd(r.model) * r._count._all || 0,
    unitEstimateUsd: estimateCostUsd(r.model),
  }));

  const estimatedTotal = usageByModel.reduce((s, r) => s + (r.estimatedCostUsd || 0), 0);

  return {
    jobs: {
      imageGenerations: imageTotal,
      videoGenerations: videoTotal,
      successful: succeeded,
      pending,
      failed,
      byTypeStatus,
    },
    usageByUser,
    usageByModel,
    globalToday: {
      periodKey: dayKey,
      timezone: runtime.usageTimezone,
      images: global?.imageCount || 0,
      videos: global?.videoCount || 0,
      imageLimit: runtime.globalDailyImageLimit,
      videoLimit: runtime.globalDailyVideoLimit,
    },
    estimatedCosts: {
      note: 'Estimated from published list prices — NOT actual Replicate/fal billing.',
      totalUsd: Number(estimatedTotal.toFixed(4)),
      byModel: usageByModel,
    },
  };
}

async function getDashboard() {
  const settings = await getPublicSettings();
  const account = await verifyReplicateAccount();
  const jobStats = await getJobStats();
  const synced = await getSyncedPredictionStats();

  return {
    activeProvider: env.aiProvider,
    settings,
    provider: {
      name: 'replicate',
      connection: account,
      // fal never auto-activated
      falAutoSwitch: false,
      billingUrl: 'https://replicate.com/account/billing',
    },
    localStats: jobStats,
    replicateSyncedPredictions: synced,
  };
}

async function syncAndDashboard() {
  let sync = null;
  try {
    sync = await syncReplicatePredictions({ maxPages: 5 });
  } catch (err) {
    sync = { error: err.message, upserted: 0 };
  }
  const dashboard = await getDashboard();
  return { sync, dashboard };
}

async function listUsersForAdmin() {
  return prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      dailyImageLimitOverride: true,
      dailyVideoLimitOverride: true,
      createdAt: true,
      _count: { select: { generationJobs: true } },
    },
  });
}

module.exports = {
  getDashboard,
  syncAndDashboard,
  getJobStats,
  listUsersForAdmin,
};
