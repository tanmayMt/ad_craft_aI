'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { getDefaultProvider, getProvider, getProviderInfo } = require('../providers/factory');
const { toPublicJob } = require('../providers/normalize');
const { mapProviderError } = require('../providers/errors');
const { assertWithinLimits, incrementUsage } = require('./limits.service');
const { uploadFromUrl } = require('./cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');

const TERMINAL = new Set(['succeeded', 'failed', 'canceled']);

async function createGenerationJob({
  userId,
  type,
  prompt,
  inputImageUrl,
  aspectRatio,
  seed,
  clientRequestId,
}) {
  if (!prompt?.trim()) {
    throw new AppError('prompt is required', 400, 'VALIDATION_ERROR');
  }
  if (!['image', 'video'].includes(type)) {
    throw new AppError('type must be image or video', 400, 'VALIDATION_ERROR');
  }
  if (!inputImageUrl) {
    throw new AppError('inputImageUrl is required', 400, 'VALIDATION_ERROR');
  }

  if (clientRequestId) {
    const existing = await prisma.generationJob.findUnique({
      where: {
        userId_clientRequestId: { userId, clientRequestId },
      },
    });
    if (existing) return toPublicJob(existing);
  }

  await assertWithinLimits(userId, type);

  const provider = getDefaultProvider();
  const info = getProviderInfo(provider.name);

  let job = await prisma.generationJob.create({
    data: {
      userId,
      type,
      prompt: prompt.trim(),
      inputImageUrl,
      provider: provider.name,
      model: type === 'image' ? info.imageModel : info.videoModel,
      status: 'queued',
      ...(clientRequestId ? { clientRequestId } : {}),
    },
  });

  try {
    const input = {
      prompt: job.prompt,
      inputImageUrl,
      aspectRatio,
      seed,
    };

    const submitted =
      type === 'image'
        ? await provider.generateImage(input)
        : await provider.generateVideo(input);

    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        externalRequestId: submitted.externalRequestId,
        model: submitted.model,
        status: submitted.status,
        rawStatus: submitted.rawStatus || null,
      },
    });

    await incrementUsage(userId, type);
  } catch (err) {
    const mapped = mapProviderError(err, provider.name);
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: 'failed',
        error: mapped.message,
        completedAt: new Date(),
      },
    });
    // Do not invent results; surface real provider failures (incl. insufficient credits)
    throw mapped;
  }

  return toPublicJob(job);
}

async function refreshJobStatus(jobId, userId) {
  let job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');

  if (TERMINAL.has(job.status)) {
    return toPublicJob(job);
  }

  if (!job.externalRequestId) {
    throw new AppError('Job has no external request id yet', 409, 'NOT_READY');
  }

  if (
    job.lastPolledAt &&
    Date.now() - job.lastPolledAt.getTime() < Math.min(1500, env.poll.intervalMs / 2)
  ) {
    return toPublicJob(job);
  }

  if (job.pollAttempts >= env.poll.maxAttempts) {
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: 'failed',
        error: 'Polling timed out waiting for provider result',
        completedAt: new Date(),
      },
    });
    return toPublicJob(job);
  }

  // Sticky provider — critical for mid-flight AI_PROVIDER switches
  const provider = getProvider(job.provider);
  const context = { kind: job.type };

  const pollMeta = {
    lastPolledAt: new Date(),
    pollAttempts: job.pollAttempts + 1,
  };

  try {
    const statusResult = await provider.getJobStatus(job.externalRequestId, context);

    if (statusResult.status === 'failed' || statusResult.status === 'canceled') {
      let errorMsg = statusResult.error || `Generation ${statusResult.status}`;
      if (statusResult.error && /insufficient|credit|payment|billing/i.test(statusResult.error)) {
        errorMsg = mapProviderError(
          Object.assign(new Error(statusResult.error), { status: 402 }),
          job.provider
        ).message;
      }
      job = await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          ...pollMeta,
          rawStatus: statusResult.rawStatus || null,
          status: statusResult.status,
          error: errorMsg,
          completedAt: new Date(),
        },
      });
      return toPublicJob(job);
    }

    if (statusResult.status === 'succeeded') {
      const result = await provider.getJobResult(job.externalRequestId, context);
      const urls = (result.outputs || []).map((o) => o.url).filter(Boolean);

      if (!urls.length) {
        job = await prisma.generationJob.update({
          where: { id: job.id },
          data: {
            ...pollMeta,
            rawStatus: statusResult.rawStatus || null,
            status: 'failed',
            error: 'Provider reported success but returned no output URLs',
            completedAt: new Date(),
          },
        });
        return toPublicJob(job);
      }

      const cloudinaryUrls = [];
      const cloudinaryPublicIds = [];
      if (isCloudinaryConfigured()) {
        for (const url of urls) {
          const asset = await uploadFromUrl(url, {
            folderSuffix: `${job.type}s`,
            resourceType: job.type === 'video' ? 'video' : 'image',
          });
          cloudinaryUrls.push(asset.url);
          cloudinaryPublicIds.push(asset.publicId);
        }
      }

      job = await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          ...pollMeta,
          rawStatus: statusResult.rawStatus || null,
          status: 'succeeded',
          outputUrls: urls,
          cloudinaryUrls,
          cloudinaryPublicIds,
          completedAt: new Date(),
        },
      });
      return toPublicJob(job);
    }

    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        ...pollMeta,
        rawStatus: statusResult.rawStatus || null,
        status: statusResult.status,
      },
    });
  } catch (err) {
    const mapped = mapProviderError(err, job.provider);
    const isCredits = mapped.code === 'INSUFFICIENT_CREDITS';
    const nextRetry = job.retryCount + 1;
    const failed = isCredits || nextRetry >= 5;
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        ...pollMeta,
        retryCount: nextRetry,
        ...(failed
          ? {
              status: 'failed',
              error: mapped.message,
              completedAt: new Date(),
            }
          : {}),
      },
    });
    if (failed) {
      throw mapped;
    }
  }

  return toPublicJob(job);
}

async function getJob(jobId, userId) {
  const job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');
  return toPublicJob(job);
}

async function listJobs(userId, { limit = 20, type } = {}) {
  const jobs = await prisma.generationJob.findMany({
    where: {
      userId,
      ...(type ? { type } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 100),
  });
  return jobs.map(toPublicJob);
}

module.exports = {
  createGenerationJob,
  refreshJobStatus,
  getJob,
  listJobs,
};
