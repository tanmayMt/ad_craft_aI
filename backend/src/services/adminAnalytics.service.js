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
  const [byTypeStatus, byModel, byUser, providerRequestAgg, videoSucceeded] = await Promise.all([
    prisma.generationJob.groupBy({
      by: ['type', 'status'],
      _count: { _all: true },
    }),
    prisma.generationJob.groupBy({
      by: ['model', 'type'],
      _count: { _all: true },
      _sum: { estimatedCostUsd: true, providerRequestCount: true },
    }),
    prisma.generationJob.groupBy({
      by: ['userId', 'type', 'status'],
      _count: { _all: true },
    }),
    prisma.generationJob.aggregate({
      _sum: { providerRequestCount: true },
    }),
    prisma.generationJob.count({
      where: { type: 'video', status: 'succeeded' },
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
    providerRequests: r._sum.providerRequestCount || 0,
    estimatedCostUsd: r._sum.estimatedCostUsd || estimateCostUsd(r.model) * r._count._all || 0,
    unitEstimateUsd: estimateCostUsd(r.model),
  }));

  const estimatedTotal = usageByModel.reduce((s, r) => s + (r.estimatedCostUsd || 0), 0);
  const providerRequestTotal = providerRequestAgg?._sum?.providerRequestCount || 0;

  return {
    jobs: {
      imageGenerations: imageTotal,
      videoGenerations: videoTotal,
      successful: succeeded,
      pending,
      failed,
      byTypeStatus,
      finalVideosSucceeded: videoSucceeded,
      providerRequestsTotal: providerRequestTotal,
    },
    usageByUser,
    usageByModel,
    globalToday: {
      periodKey: dayKey,
      timezone: runtime.usageTimezone,
      dateRangeLabel: `Today (${dayKey}) in ${runtime.usageTimezone}`,
      images: global?.imageCount || 0,
      videos: global?.videoCount || 0,
      imageLimit: runtime.globalDailyImageLimit,
      videoLimit: runtime.globalDailyVideoLimit,
      imagesRemaining: Math.max(0, runtime.globalDailyImageLimit - (global?.imageCount || 0)),
      videosRemaining: Math.max(0, runtime.globalDailyVideoLimit - (global?.videoCount || 0)),
    },
    estimatedCosts: {
      note: 'Estimated from catalog list prices — NOT actual provider billing invoices.',
      isEstimateOnly: true,
      totalUsd: Number(estimatedTotal.toFixed(4)),
      byModel: usageByModel,
    },
    providerSpend: {
      note: 'Final completed videos count toward user/video limits. Provider scene/API requests are tracked separately.',
      finalVideosSucceeded: videoSucceeded,
      providerRequestsTotal: providerRequestTotal,
    },
  };
}

async function getDashboard() {
  const settings = await getPublicSettings();
  const account = await verifyReplicateAccount();
  const jobStats = await getJobStats();
  const synced = await getSyncedPredictionStats();

  return {
    // Legacy single field kept for older clients — prefer routing.*
    activeProvider: runtime.imageProvider || env.aiProvider,
    routing: {
      imageProvider: runtime.imageProvider || 'replicate',
      videoProvider: runtime.videoProvider || 'replicate',
      imageModelId: runtime.imageModelId || null,
      videoModelId: runtime.videoModelId || null,
    },
    settings,
    provider: {
      name: runtime.imageProvider || 'replicate',
      connection: account,
      falAutoSwitch: false,
      billingUrl:
        (runtime.imageProvider || 'replicate') === 'fal'
          ? 'https://fal.ai/dashboard/billing'
          : 'https://replicate.com/account/billing',
      billingUrls: {
        replicate: 'https://replicate.com/account/billing',
        fal: 'https://fal.ai/dashboard/billing',
      },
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
