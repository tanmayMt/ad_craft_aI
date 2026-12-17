'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { getProvider, getProviderForJob } = require('../providers/factory');
const { toPublicJob } = require('../providers/normalize');
const { mapProviderError } = require('../providers/errors');
const { isSeedanceModel } = require('../providers/schemas/replicate.schemas');
const { findVerified } = require('../providers/modelCatalog');
const { runtime } = require('../config/runtime');
const { reserveQuota, commitQuota, releaseQuota } = require('./limits.service');
const { estimateCostUsd, estimateVideoCostUsd } = require('../config/runtime');
const { pauseForInsufficientCredits } = require('./settings.service');
const { resolveAuthorizedGeneration, assertGenerationAllowed } = require('./paidAuth.service');
const { reserveJobCredits, settleJobCredits } = require('./jobCredits.service');
const { logAdminGeneration } = require('./adminAccess.service');
const { uploadFromUrl } = require('./cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');

const TERMINAL = new Set(['succeeded', 'failed', 'canceled']);

/**
 * Create image or single-pass video job (Seedance 2.5 / simple video).
 * Seedance: one Replicate prediction for the full duration with optional native audio.
 */
async function createGenerationJob({
  userId,
  type,
  prompt,
  inputImageUrl = null,
  aspectRatio,
  seed,
  clientRequestId,
  durationSec = 5,
  videoSource = 'image_to_video',
  enableAudio = true,
  resolution = '720p',
  videoAspectRatio = '16:9',
  providerOverride = null,
  modelOverride = null,
}) {
  if (!prompt?.trim()) {
    throw new AppError('prompt is required', 400, 'VALIDATION_ERROR');
  }
  if (!['image', 'video'].includes(type)) {
    throw new AppError('type must be image or video', 400, 'VALIDATION_ERROR');
  }

  let auth;
  if (providerOverride || modelOverride) {
    const base = await resolveAuthorizedGeneration(type).catch((err) => {
      if (!providerOverride) throw err;
      return { provider: providerOverride, modelId: modelOverride, mode: null };
    });
    const providerName = String(providerOverride || base.provider).toLowerCase();
    const modelId = String(modelOverride || base.modelId);
    const modelRow = await prisma.aiModelConfig.findUnique({
      where: { provider_modelId: { provider: providerName, modelId } },
    });
    if (modelRow && !modelRow.enabled) {
      throw new AppError('Selected model is not enabled. No other provider was substituted.', 409, 'MODEL_DISABLED');
    }
    const allowed = await assertGenerationAllowed(providerName, modelRow);
    auth = {
      provider: providerName,
      modelId,
      mode: allowed.mode || base.mode,
      fallbackUsed: false,
      fallbackFrom: null,
    };
  } else {
    auth = await resolveAuthorizedGeneration(type);
  }
  const provider = getProvider(auth.provider);
  const model = auth.modelId;
  try {
    const { touchKeyLastUsed } = require('./apiKeys.service');
    await touchKeyLastUsed(provider.name);
  } catch {
    /* ignore */
  }
  const seedance = type === 'video' && isSeedanceModel(model);

  const imageCaps = type === 'image' ? findVerified(auth.provider, model)?.capabilities : null;
  if (type === 'image' && !inputImageUrl && !imageCaps?.textToImage) {
    throw new AppError('inputImageUrl is required', 400, 'VALIDATION_ERROR');
  }
  if (type === 'video' && videoSource === 'image_to_video' && !inputImageUrl) {
    throw new AppError(
      'Product image required for image-to-video (or switch to text-to-video)',
      400,
      'VALIDATION_ERROR'
    );
  }
  if (seedance) {
    const d = Number(durationSec);
    if (!Number.isInteger(d) || d < 4 || d > 30) {
      throw new AppError('durationSec must be an integer from 4 to 30', 400, 'VALIDATION_ERROR');
    }
  }

  if (clientRequestId) {
    const existing = await prisma.generationJob.findUnique({
      where: {
        userId_clientRequestId: { userId, clientRequestId },
      },
      include: { scenes: true },
    });
    if (existing) return toPublicJob(existing, existing.scenes);
  }

  await reserveQuota(userId, type);
  let quotaHeld = true;
  let creditsHeld = false;

  const estimatedCostUsd =
    type === 'video'
      ? estimateVideoCostUsd({ model, durationSec, resolution })
      : estimateCostUsd(model);

  const videoMode = type === 'video' ? (seedance ? 'seedance' : 'simple') : 'simple';

  let job = await prisma.generationJob.create({
    data: {
      userId,
      type,
      videoMode,
      ...(type === 'video'
        ? {
            durationSec: Number(durationSec),
            videoSource,
            audioOptions: {
              enableAudio: Boolean(enableAudio),
              generateAudio: Boolean(enableAudio),
              resolution,
              aspectRatio: inputImageUrl ? 'adaptive' : videoAspectRatio,
              nativeAudio: seedance,
            },
            progress: {
              stage: 'submitting',
              percent: 5,
              message: seedance
                ? `Submitting Seedance ${durationSec}s video (single request)…`
                : 'Submitting video…',
              billingPath: auth.mode,
              ...(auth.fallbackUsed
                ? { providerFallback: { from: auth.fallbackFrom, to: auth.provider } }
                : {}),
            },
            providerRequestCount: 0,
          }
        : {}),
      prompt: prompt.trim(),
      inputImageUrl,
      provider: provider.name,
      model,
      status: 'queued',
      quotaReserved: true,
      estimatedCostUsd,
      ...(clientRequestId ? { clientRequestId } : {}),
    },
  });

  try {
    await reserveJobCredits(
      userId,
      job.id,
      type === 'video' ? (enableAudio ? 'video_audio' : 'image_to_video') : 'image_edit'
    );
    creditsHeld = true;
    await logAdminGeneration({
      userId,
      capability: type === 'video' ? (enableAudio ? 'video_audio' : 'image_to_video') : 'image_generation',
      provider: provider.name,
      model,
      jobId: job.id,
      estimatedCostUsd,
      outcome: 'started',
    });
    const input =
      type === 'image'
        ? {
            prompt: job.prompt,
            inputImageUrl,
            aspectRatio,
            seed,
            model,
          }
        : {
            prompt: job.prompt,
            inputImageUrl: videoSource === 'image_to_video' ? inputImageUrl : undefined,
            durationSec: Number(durationSec),
            resolution,
            aspectRatio: videoAspectRatio,
            videoAspectRatio,
            generateAudio: Boolean(enableAudio),
            seed,
            model,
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
        quotaReserved: false,
        providerRequestCount: type === 'video' ? 1 : undefined,
        progress:
          type === 'video'
            ? {
                stage: 'provider_generation',
                percent: 20,
                message: seedance
                  ? 'Seedance generating full video with native audio (single API request)…'
                  : 'Provider generating video…',
              }
            : undefined,
      },
    });

    await commitQuota(userId, type);
    quotaHeld = false;

    if (submitted.status === 'succeeded' && provider.completesSynchronously) {
      const result = await provider.getJobResult(submitted.externalRequestId, { kind: type });
      let outputUrls = (result.outputs || []).map((o) => o.url).filter(Boolean);
      let cloudinaryUrls = [];
      let cloudinaryPublicIds = [];
      if (isCloudinaryConfigured() && outputUrls[0]) {
        try {
          let persisted = outputUrls[0];
          if (persisted.startsWith('data:')) {
            const { uploadBuffer } = require('./cloudinary.service');
            const match = persisted.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              const uploaded = await uploadBuffer(Buffer.from(match[2], 'base64'), {
                filename: `job-${job.id}`,
                folderSuffix: 'outputs',
                resourceType: type === 'video' ? 'video' : 'image',
              });
              persisted = uploaded.url;
              cloudinaryPublicIds = [uploaded.publicId];
            }
          } else {
            const uploaded = await uploadFromUrl(persisted, {
              folderSuffix: 'outputs',
              resourceType: type === 'video' ? 'video' : 'image',
            });
            persisted = uploaded.url;
            cloudinaryPublicIds = [uploaded.publicId];
          }
          cloudinaryUrls = [persisted];
          outputUrls = [persisted];
        } catch (uploadErr) {
          console.warn('[generation] Cloudinary persist failed:', uploadErr.message);
        }
      }
      job = await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          status: 'succeeded',
          outputUrls,
          cloudinaryUrls,
          cloudinaryPublicIds,
          completedAt: new Date(),
          progress: { stage: 'succeeded', percent: 100, message: 'Generation complete' },
        },
      });
    }

    if (creditsHeld && job.status === 'succeeded') {
      await settleJobCredits(job, 'succeeded');
      creditsHeld = false;
      await logAdminGeneration({
        userId,
        capability: type === 'video' ? (enableAudio ? 'video_audio' : 'image_to_video') : 'image_generation',
        provider: provider.name,
        model: job.model,
        jobId: job.id,
        estimatedCostUsd: job.estimatedCostUsd,
        outcome: 'succeeded',
      });
    }
  } catch (err) {
    const mapped = mapProviderError(err, provider.name);
    if (quotaHeld) {
      await releaseQuota(userId, type);
      quotaHeld = false;
    }
    if (creditsHeld) {
      await settleJobCredits(job, 'failed');
      creditsHeld = false;
    }
    if (mapped.code === 'INSUFFICIENT_CREDITS') {
      await pauseForInsufficientCredits(mapped.message, { jobId: job.id });
    }
    await logAdminGeneration({
      userId,
      capability: type === 'video' ? (enableAudio ? 'video_audio' : 'image_to_video') : 'image_generation',
      provider: provider.name,
      model,
      jobId: job.id,
      estimatedCostUsd,
      outcome: 'failed',
    });
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: 'failed',
        error: mapped.message,
        completedAt: new Date(),
        quotaReserved: false,
        progress: {
          stage: 'failed',
          percent: 100,
          message: mapped.message,
          errorCode: mapped.code,
        },
      },
    });
    throw mapped;
  }

  return toPublicJob(job);
}

async function refreshJobStatus(jobId, userId) {
  let job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');

  if (TERMINAL.has(job.status)) {
    return toPublicJob(job, job.scenes);
  }

  if (!job.externalRequestId) {
    throw new AppError('Job has no external request id yet', 409, 'NOT_READY');
  }

  if (
    job.lastPolledAt &&
    Date.now() - job.lastPolledAt.getTime() < Math.min(1500, env.poll.intervalMs / 2)
  ) {
    return toPublicJob(job, job.scenes);
  }

  if (job.pollAttempts >= env.poll.maxAttempts) {
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: 'failed',
        error: 'Polling timed out waiting for provider result',
        completedAt: new Date(),
        progress: {
          stage: 'failed',
          percent: 100,
          message: 'Polling timed out waiting for provider result',
        },
      },
      include: { scenes: true },
    });
    await settleJobCredits(job, 'failed');
    return toPublicJob(job, job.scenes);
  }

  const provider = getProviderForJob(job);
  const context = { kind: job.type, model: job.model };

  const pollMeta = {
    lastPolledAt: new Date(),
    pollAttempts: job.pollAttempts + 1,
  };

  try {
    const statusResult = await provider.getJobStatus(job.externalRequestId, context);

    if (statusResult.status === 'failed' || statusResult.status === 'canceled') {
      let errorMsg = statusResult.error || `Generation ${statusResult.status}`;
      let creditFailure = false;
      if (statusResult.error && /insufficient|credit|payment|billing/i.test(statusResult.error)) {
        const mapped = mapProviderError(
          Object.assign(new Error(statusResult.error), { status: 402 }),
          job.provider
        );
        errorMsg = mapped.message;
        creditFailure = mapped.code === 'INSUFFICIENT_CREDITS';
      }
      if (creditFailure) {
        await pauseForInsufficientCredits(errorMsg, { jobId: job.id });
      }
      job = await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          ...pollMeta,
          rawStatus: statusResult.rawStatus || null,
          status: statusResult.status,
          error: errorMsg,
          completedAt: new Date(),
          progress: {
            stage: creditFailure ? 'insufficient_credits' : 'failed',
            percent: 100,
            message: errorMsg,
            errorCode: creditFailure ? 'INSUFFICIENT_CREDITS' : 'PROVIDER_ERROR',
          },
        },
        include: { scenes: true },
      });
      await settleJobCredits(job, 'failed');
      return toPublicJob(job, job.scenes);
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
          include: { scenes: true },
        });
        await settleJobCredits(job, 'failed');
        return toPublicJob(job, job.scenes);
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
          progress: {
            stage: 'completed',
            percent: 100,
            message:
              job.videoMode === 'seedance'
                ? 'Seedance video ready (MP4, single request)'
                : 'Generation complete',
          },
        },
        include: { scenes: true },
      });
      await settleJobCredits(job, 'succeeded');
      return toPublicJob(job, job.scenes);
    }

    const pct = Math.min(85, 20 + Math.floor(job.pollAttempts * 2));
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        ...pollMeta,
        rawStatus: statusResult.rawStatus || null,
        status: statusResult.status,
        progress:
          job.type === 'video'
            ? {
                stage: 'provider_generation',
                percent: pct,
                message:
                  job.videoMode === 'seedance'
                    ? 'Seedance still generating…'
                    : 'Provider still generating…',
              }
            : undefined,
      },
      include: { scenes: true },
    });
  } catch (err) {
    const mapped = mapProviderError(err, job.provider);
    const isCredits = mapped.code === 'INSUFFICIENT_CREDITS';
    const nextRetry = job.retryCount + 1;
    const failed = isCredits || nextRetry >= 5;
    if (isCredits) {
      await pauseForInsufficientCredits(mapped.message, { jobId: job.id });
    }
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
              progress: {
                stage: isCredits ? 'insufficient_credits' : 'failed',
                percent: 100,
                message: mapped.message,
                errorCode: mapped.code,
              },
            }
          : {}),
      },
      include: { scenes: true },
    });
    if (failed) {
      await settleJobCredits(job, 'failed');
      throw mapped;
    }
  }

  return toPublicJob(job, job.scenes);
}

async function cancelGenerationJob(jobId, userId) {
  const job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');
  if (TERMINAL.has(job.status)) return toPublicJob(job, job.scenes);

  const provider = getProviderForJob(job);
  const context = { kind: job.type, model: job.model };
  const ids = [
    job.externalRequestId,
    ...(job.scenes || [])
      .filter((s) => s.externalRequestId && s.status !== 'succeeded')
      .map((s) => s.externalRequestId),
  ].filter(Boolean);

  if (typeof provider.cancelJob === 'function') {
    for (const externalRequestId of ids) {
      try {
        await provider.cancelJob(externalRequestId, context);
      } catch (err) {
        console.warn(`[generation] provider cancel ${externalRequestId}:`, err.message);
      }
    }
  }

  const latest = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!latest || TERMINAL.has(latest.status)) {
    return toPublicJob(latest || job, (latest || job).scenes);
  }

  const canceled = await prisma.generationJob.update({
    where: { id: jobId },
    data: {
      status: 'canceled',
      error: 'Canceled by user',
      completedAt: new Date(),
      quotaReserved: false,
      progress: {
        stage: 'canceled',
        percent: 100,
        message: 'Generation canceled. Reserved credits were released.',
      },
    },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (job.quotaReserved) {
    await releaseQuota(userId, job.type).catch(() => {});
  }
  await settleJobCredits(canceled, 'canceled');
  return toPublicJob(canceled, canceled.scenes);
}

async function getJob(jobId, userId) {
  const job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');
  return toPublicJob(job, job.scenes);
}

async function listJobs(userId, { limit = 20, type } = {}) {
  const jobs = await prisma.generationJob.findMany({
    where: {
      userId,
      ...(type ? { type } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 100),
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  return jobs.map((j) => toPublicJob(j, j.scenes));
}

/**
 * Admin: all users' generation jobs (sticky provider/model preserved).
 */
async function listAllJobsForAdmin({
  limit = 40,
  offset = 0,
  type,
  status,
  userId,
} = {}) {
  const take = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const skip = Math.max(Number(offset) || 0, 0);
  const where = {
    ...(type ? { type: String(type) } : {}),
    ...(status ? { status: String(status) } : {}),
    ...(userId ? { userId: String(userId) } : {}),
  };

  const [total, jobs] = await Promise.all([
    prisma.generationJob.count({ where }),
    prisma.generationJob.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      skip,
      include: {
        scenes: { orderBy: { index: 'asc' } },
        user: { select: { id: true, email: true, name: true, role: true } },
      },
    }),
  ]);

  return {
    total,
    limit: take,
    offset: skip,
    jobs: jobs.map((j) => ({
      ...toPublicJob(j, j.scenes),
      userId: j.userId,
      user: j.user
        ? {
            id: j.user.id,
            email: j.user.email,
            name: j.user.name || '',
            role: j.user.role,
          }
        : null,
    })),
  };
}

module.exports = {
  createGenerationJob,
  refreshJobStatus,
  cancelGenerationJob,
  getJob,
  listJobs,
  listAllJobsForAdmin,
};
