'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { getProvider, getProviderForJob } = require('../providers/factory');
const { runtime } = require('../config/runtime');
const { toPublicJob } = require('../providers/normalize');
const { mapProviderError } = require('../providers/errors');
const {
  reserveQuota,
  commitQuota,
  releaseQuota,
  assertFeatureEnabled,
} = require('./limits.service');
const { estimateCostUsd } = require('../config/runtime');
const { pauseForInsufficientCredits } = require('./settings.service');
const {
  resolveAuthorizedGeneration,
  assertGenerationAllowed,
} = require('./paidAuth.service');
const { planScenes, estimatePromoUsage, ALLOWED_DURATIONS } = require('./scenePlanner.service');
const { assemblePromoVideo, cleanupTemp } = require('./ffmpeg.service');
const { generateVoiceover, generateMusic, pollPrediction } = require('./tts.service');
const { uploadFromUrl, uploadBuffer } = require('./cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { reserveJobCredits, settleJobCredits } = require('./jobCredits.service');

function setProgress(jobId, progress) {
  return prisma.generationJob.update({
    where: { id: jobId },
    data: { progress, updatedAt: new Date() },
  });
}

async function bumpProviderRequests(jobId, n = 1) {
  return prisma.generationJob.update({
    where: { id: jobId },
    data: { providerRequestCount: { increment: n } },
  });
}

function scenePublicView(scenes) {
  return (scenes || []).map((s) => ({
    index: s.index,
    status: s.status,
    error: s.error || null,
    outputUrl: s.cloudinaryUrl || s.outputUrl || null,
  }));
}

function isSceneSucceeded(scene) {
  return scene.status === 'succeeded' && Boolean(scene.outputUrl || scene.cloudinaryUrl);
}

/**
 * Persist a failed promo job without wiping successful scenes.
 */
async function finalizePartialFailure(jobId, err) {
  const scenes = await prisma.videoScene.findMany({
    where: { jobId },
    orderBy: { index: 'asc' },
  });
  const succeeded = scenes.filter(isSceneSucceeded);
  const failed = scenes.filter((s) => s.status === 'failed');
  const pending = scenes.filter((s) => !isSceneSucceeded(s) && s.status !== 'failed');
  const mapped = mapProviderError(err, 'provider');
  const isCredits = mapped.code === 'INSUFFICIENT_CREDITS';

  if (isCredits) {
    await pauseForInsufficientCredits(mapped.message, { jobId });
  }

  await prisma.generationJob.update({
    where: { id: jobId },
    data: {
      status: 'failed',
      error: mapped.message,
      completedAt: new Date(),
      quotaReserved: false,
      progress: {
        stage: isCredits ? 'insufficient_credits' : 'partial_failure',
        percent: Math.min(90, 10 + Math.round((succeeded.length / Math.max(1, scenes.length)) * 50)),
        message: isCredits
          ? `Insufficient provider credits. ${succeeded.length} scene(s) preserved; ${failed.length + pending.length} remaining.`
          : mapped.message,
        errorCode: mapped.code || 'PROVIDER_ERROR',
        canRetryFailedScenes: true,
        scenes: scenePublicView(scenes),
        summary: {
          succeeded: succeeded.length,
          failed: failed.length,
          pending: pending.length,
          total: scenes.length,
        },
      },
    },
  });

  const job = await prisma.generationJob.findUnique({ where: { id: jobId } });
  if (job) await settleJobCredits(job, 'failed');

  return mapped;
}

/**
 * Create a multi-scene promo video job (counts as 1 user video toward limits).
 */
async function createPromoVideoJob({
  userId,
  prompt,
  inputImageUrl = null,
  durationSec = 10,
  videoSource = 'image_to_video',
  enableAudio = true,
  enableMusic = false,
  enableVoiceover = false,
  voiceLanguage = 'en',
  voiceScript = '',
  musicPrompt = '',
  clientRequestId,
  providerOverride = null,
  modelOverride = null,
}) {
  if (!ALLOWED_DURATIONS.includes(Number(durationSec))) {
    throw new AppError(
      `durationSec must be one of ${ALLOWED_DURATIONS.join(', ')}`,
      400,
      'VALIDATION_ERROR'
    );
  }
  if (videoSource === 'image_to_video' && !inputImageUrl) {
    throw new AppError('Product image required for image-to-video', 400, 'VALIDATION_ERROR');
  }
  // TTS/music use the active Replicate credential from configResolver (Admin → env).
  // Do not gate on AI_PROVIDER env — that conflicted with Admin video routing.
  const { hasCredential } = require('../config/configResolver');
  if (enableVoiceover && !hasCredential('replicate')) {
    throw new AppError(
      'Voiceover requires a Replicate API credential (Admin Configuration or Environment Default).',
      400,
      'TTS_PROVIDER'
    );
  }
  if (enableMusic && !hasCredential('replicate')) {
    throw new AppError(
      'AI music requires a Replicate API credential (Admin Configuration or Environment Default).',
      400,
      'MUSIC_PROVIDER'
    );
  }

  if (clientRequestId) {
    const existing = await prisma.generationJob.findUnique({
      where: { userId_clientRequestId: { userId, clientRequestId } },
      include: { scenes: { orderBy: { index: 'asc' } } },
    });
    if (existing) return toPublicJob(existing, existing.scenes);
  }

  let auth;
  if (providerOverride || modelOverride) {
    const { assertGenerationAllowed } = require('./paidAuth.service');
    const base = await resolveAuthorizedGeneration('video').catch((err) => {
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
    auth = await resolveAuthorizedGeneration('video');
  }
  const provider = getProvider(auth.provider);
  const videoModel = auth.modelId;
  try {
    const { touchKeyLastUsed } = require('./apiKeys.service');
    await touchKeyLastUsed(provider.name);
  } catch {
    /* ignore */
  }

  const plan = planScenes({
    prompt,
    durationSec,
    videoSource,
    hasProductImage: Boolean(inputImageUrl),
  });
  const estimate = estimatePromoUsage({
    durationSec,
    enableVoiceover: enableAudio && enableVoiceover,
    enableMusic: enableAudio && enableMusic,
    unitVideoCost: estimateCostUsd(videoModel) || 0.5,
  });

  await reserveQuota(userId, 'video');

  let job;
  try {
    job = await prisma.generationJob.create({
      data: {
        userId,
        type: 'video',
        videoMode: 'promo',
        durationSec: Number(durationSec),
        videoSource,
        prompt: prompt.trim(),
        inputImageUrl,
        provider: provider.name,
        model: videoModel,
        status: 'processing',
        quotaReserved: true,
        estimatedCostUsd: estimate.estimatedCostUsd,
        providerRequestCount: 0,
        audioOptions: {
          enableAudio,
          enableMusic: enableAudio && enableMusic,
          enableVoiceover: enableAudio && enableVoiceover,
          voiceLanguage,
          voiceScript: voiceScript || prompt,
          musicPrompt:
            musicPrompt ||
            'upbeat clean corporate promotional background music, no vocals',
        },
        progress: {
          stage: 'planning',
          percent: 5,
          message: `Planned ${plan.sceneCount} scenes for ${durationSec}s video`,
          estimate,
          billingPath: auth.mode,
          ...(auth.fallbackUsed
            ? { providerFallback: { from: auth.fallbackFrom, to: auth.provider } }
            : {}),
        },
        ...(clientRequestId ? { clientRequestId } : {}),
        scenes: {
          create: plan.scenes.map((s) => ({
            index: s.index,
            prompt: s.prompt,
            status: 'pending',
          })),
        },
      },
      include: { scenes: { orderBy: { index: 'asc' } } },
    });
  } catch (err) {
    await releaseQuota(userId, 'video');
    throw err;
  }

  try {
    await reserveJobCredits(userId, job.id, enableAudio ? 'video_audio' : 'image_to_video');
    const { logAdminGeneration } = require('./adminAccess.service');
    await logAdminGeneration({
      userId,
      capability: enableAudio ? 'video_audio' : 'image_to_video',
      provider: provider.name,
      model: videoModel,
      jobId: job.id,
      estimatedCostUsd: job.estimatedCostUsd,
      outcome: 'started',
    });
  } catch (err) {
    await releaseQuota(userId, 'video');
    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: 'failed', error: err.message, completedAt: new Date(), quotaReserved: false },
    });
    throw err;
  }

  // Quota release/commit happens inside the pipeline (no double-release here)
  setImmediate(() => {
    runPromoPipeline(job.id).catch(async (err) => {
      console.error('[promo]', job.id, err.message);
      try {
        await finalizePartialFailure(job.id, err);
      } catch (finalizeErr) {
        console.error('[promo] finalize', finalizeErr.message);
      }
    });
  });

  return toPublicJob(job, job.scenes);
}

async function waitForPrediction(provider, externalId, kind, maxAttempts = 90) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const status = await provider.getJobStatus(externalId, { kind });
    if (status.status === 'succeeded') {
      const result = await provider.getJobResult(externalId, { kind });
      return result.outputs?.[0]?.url || null;
    }
    if (status.status === 'failed' || status.status === 'canceled') {
      const errText = status.error || `Clip ${status.status}`;
      throw mapProviderError(
        Object.assign(new Error(errText), {
          status: /insufficient|credit|payment|billing/i.test(errText) ? 402 : 502,
        }),
        provider.name
      );
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new AppError('Timed out waiting for clip', 504, 'PROVIDER_TIMEOUT');
}

async function waitForAudio(externalId, maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const p = await pollPrediction(externalId);
    if (p.status === 'succeeded' && p.url) return p.url;
    if (p.status === 'failed' || p.status === 'canceled') {
      const errText = p.error || 'Audio generation failed';
      throw mapProviderError(
        Object.assign(new Error(errText), {
          status: /insufficient|credit|payment|billing/i.test(errText) ? 402 : 502,
        }),
        'Replicate'
      );
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new AppError('Timed out waiting for audio', 504, 'PROVIDER_TIMEOUT');
}

async function runPromoPipeline(jobId) {
  let job = await prisma.generationJob.findUnique({
    where: { id: jobId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) return;

  const provider = getProviderForJob(job);
  const audio = job.audioOptions || {};
  let quotaCommitted = false;

  try {
    await setProgress(jobId, {
      stage: 'scene_generation',
      percent: 10,
      message: 'Generating video scenes…',
      scenes: scenePublicView(job.scenes),
    });

    for (const scene of job.scenes) {
      const latest = await prisma.generationJob.findUnique({
        where: { id: jobId },
        select: { status: true },
      });
      if (latest?.status === 'canceled') return;

      // Never regenerate successful clips
      if (isSceneSucceeded(scene)) {
        continue;
      }

      await prisma.videoScene.update({
        where: { id: scene.id },
        data: { status: 'queued', error: null },
      });

      try {
        const submitted = await provider.generateVideo({
          prompt: scene.prompt,
          inputImageUrl:
            job.videoSource === 'image_to_video' ? job.inputImageUrl : undefined,
          promptOptimizer: true,
          model: job.model,
        });
        await bumpProviderRequests(jobId, 1);
        await prisma.videoScene.update({
          where: { id: scene.id },
          data: {
            status: 'processing',
            externalRequestId: submitted.externalRequestId,
          },
        });

        const url = await waitForPrediction(provider, submitted.externalRequestId, 'video');
        if (!url) throw new AppError('Clip returned no URL', 502, 'PROVIDER_ERROR');

        let cloudinaryUrl = null;
        if (isCloudinaryConfigured()) {
          const up = await uploadFromUrl(url, {
            folderSuffix: 'promo-scenes',
            resourceType: 'video',
          });
          cloudinaryUrl = up.url;
        }

        await prisma.videoScene.update({
          where: { id: scene.id },
          data: {
            status: 'succeeded',
            outputUrl: url,
            cloudinaryUrl,
            error: null,
          },
        });
      } catch (err) {
        const mapped = mapProviderError(err, job.provider);
        await prisma.videoScene.update({
          where: { id: scene.id },
          data: { status: 'failed', error: mapped.message },
        });
        // Preserve successful scenes; stop pipeline and surface partial failure
        throw mapped;
      }

      const refreshed = await prisma.videoScene.findMany({
        where: { jobId },
        orderBy: { index: 'asc' },
      });
      const done = refreshed.filter(isSceneSucceeded).length;
      await setProgress(jobId, {
        stage: 'scene_generation',
        percent: 10 + Math.round((done / refreshed.length) * 50),
        message: `Scene ${done}/${refreshed.length} ready`,
        scenes: scenePublicView(refreshed),
      });
    }

    job = await prisma.generationJob.findUnique({
      where: { id: jobId },
      include: { scenes: { orderBy: { index: 'asc' } } },
    });

    const clipUrls = job.scenes.map((s) => s.cloudinaryUrl || s.outputUrl).filter(Boolean);
    if (clipUrls.length !== job.scenes.length) {
      throw new AppError(
        `Not all scenes succeeded (${clipUrls.length}/${job.scenes.length}). Retry failed scenes only.`,
        502,
        'PARTIAL_SCENES'
      );
    }

    // --- Audio ---
    let voiceUrl = null;
    let musicUrl = null;
    if (audio.enableAudio && audio.enableVoiceover) {
      await setProgress(jobId, {
        stage: 'audio_processing',
        percent: 65,
        message: 'Generating AI voiceover…',
        scenes: scenePublicView(job.scenes),
      });
      try {
        const vo = await generateVoiceover({
          text: audio.voiceScript || job.prompt,
          language: audio.voiceLanguage || 'en',
        });
        await bumpProviderRequests(jobId, 1);
        voiceUrl = await waitForAudio(vo.externalRequestId);
      } catch (err) {
        throw mapProviderError(err, 'Replicate');
      }
    }

    if (audio.enableAudio && audio.enableMusic) {
      await setProgress(jobId, {
        stage: 'audio_processing',
        percent: 75,
        message: 'Generating background music…',
        scenes: scenePublicView(job.scenes),
      });
      try {
        const mu = await generateMusic({
          prompt: audio.musicPrompt,
          durationSec: job.durationSec,
        });
        await bumpProviderRequests(jobId, 1);
        musicUrl = await waitForAudio(mu.externalRequestId);
      } catch (err) {
        console.warn('[promo] music failed, continuing without BGM:', err.message);
        await setProgress(jobId, {
          stage: 'audio_processing',
          percent: 78,
          message: `Music unavailable (${err.message}); continuing without BGM`,
          scenes: scenePublicView(job.scenes),
        });
      }
    }

    // --- Render ---
    await setProgress(jobId, {
      stage: 'final_rendering',
      percent: 85,
      message: 'Merging clips with FFmpeg…',
      scenes: scenePublicView(job.scenes),
    });

    const assembled = await assemblePromoVideo({
      clipUrls,
      durationSec: job.durationSec,
      voiceoverUrl: voiceUrl,
      musicUrl,
      enableAudio: Boolean(audio.enableAudio),
    });

    let finalUrl = null;
    let publicId = null;
    if (isCloudinaryConfigured()) {
      const up = await uploadBuffer(assembled.buffer, {
        filename: `promo-${jobId}.mp4`,
        folderSuffix: 'promo-final',
        resourceType: 'video',
      });
      finalUrl = up.url;
      publicId = up.publicId;
    } else {
      throw new AppError(
        'Cloudinary is required to store the final MP4',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      );
    }
    cleanupTemp(assembled.tmpDir);

    await commitQuota(job.userId, 'video');
    quotaCommitted = true;

    await prisma.generationJob.update({
      where: { id: jobId },
      data: {
        status: 'succeeded',
        outputUrls: [finalUrl],
        cloudinaryUrls: [finalUrl],
        cloudinaryPublicIds: publicId ? [publicId] : [],
        quotaReserved: false,
        error: null,
        completedAt: new Date(),
        progress: {
          stage: 'completed',
          percent: 100,
          message: 'Promo video ready (MP4)',
          scenes: scenePublicView(job.scenes),
        },
      },
    });
    const done = await prisma.generationJob.findUnique({ where: { id: jobId } });
    if (done) await settleJobCredits(done, 'succeeded');
  } catch (err) {
    if (!quotaCommitted) {
      try {
        await releaseQuota(job.userId, 'video');
      } catch {
        /* ignore */
      }
    }
    throw err;
  }
}

async function getPromoJob(jobId, userId) {
  const job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) throw new AppError('Job not found', 404, 'NOT_FOUND');
  return toPublicJob(job, job.scenes);
}

/**
 * Resume/retry only failed (and still-pending) scenes for an existing promo job.
 * Successful scenes are never regenerated. Final render resumes once all scenes succeed.
 * Blocked while generations are paused (e.g. insufficient provider credits).
 */
async function retryFailedScenes(jobId, userId) {
  // New provider spend is paused until admin restores access — no auto provider switch
  assertFeatureEnabled('video');

  const job = await prisma.generationJob.findFirst({
    where: { id: jobId, userId, videoMode: 'promo' },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  if (!job) throw new AppError('Promo job not found', 404, 'NOT_FOUND');

  // Gate free/paid the same as new jobs — never charge paid balances in Free Only Mode
  await assertGenerationAllowed(job.provider, {
    modelId: job.model,
    pricing: { paid: true },
  });

  const incomplete = job.scenes.filter((s) => !isSceneSucceeded(s));
  if (!incomplete.length) {
    if (job.status === 'succeeded') {
      return toPublicJob(job, job.scenes);
    }
    // All scenes ok but final render never finished — resume pipeline only
    await prisma.generationJob.update({
      where: { id: jobId },
      data: {
        status: 'processing',
        error: null,
        completedAt: null,
        progress: {
          stage: 'final_rendering',
          percent: 80,
          message: 'All scenes ready — resuming final video processing…',
          scenes: scenePublicView(job.scenes),
        },
      },
    });
    await reserveQuota(userId, 'video');
    setImmediate(() => {
      runPromoPipeline(jobId).catch(async (err) => {
        try {
          await finalizePartialFailure(jobId, err);
        } catch {
          /* ignore */
        }
      });
    });
    const fresh = await prisma.generationJob.findUnique({
      where: { id: jobId },
      include: { scenes: { orderBy: { index: 'asc' } } },
    });
    return toPublicJob(fresh, fresh.scenes);
  }

  // Reset only incomplete scenes; leave succeeded untouched
  await Promise.all(
    incomplete.map((s) =>
      prisma.videoScene.update({
        where: { id: s.id },
        data: {
          status: 'pending',
          error: null,
          // Keep prior URLs cleared only for failed attempts (no successful URL)
          ...(s.status === 'failed'
            ? { outputUrl: null, cloudinaryUrl: null, externalRequestId: null }
            : {}),
        },
      })
    )
  );

  await reserveQuota(userId, 'video');

  await prisma.generationJob.update({
    where: { id: jobId },
    data: {
      status: 'processing',
      error: null,
      completedAt: null,
      quotaReserved: true,
      progress: {
        stage: 'scene_generation',
        percent: 15,
        message: `Retrying ${incomplete.length} failed scene(s) only — successful scenes kept`,
        canRetryFailedScenes: false,
        scenes: scenePublicView(
          job.scenes.map((s) =>
            isSceneSucceeded(s)
              ? s
              : { ...s, status: 'pending', error: null }
          )
        ),
      },
    },
  });

  setImmediate(() => {
    runPromoPipeline(jobId).catch(async (err) => {
      try {
        await finalizePartialFailure(jobId, err);
      } catch {
        /* ignore */
      }
    });
  });

  const fresh = await prisma.generationJob.findUnique({
    where: { id: jobId },
    include: { scenes: { orderBy: { index: 'asc' } } },
  });
  return toPublicJob(fresh, fresh.scenes);
}

module.exports = {
  createPromoVideoJob,
  getPromoJob,
  retryFailedScenes,
  estimatePromoUsage,
  ALLOWED_DURATIONS,
  runPromoPipeline,
  finalizePartialFailure,
  isSceneSucceeded,
};
