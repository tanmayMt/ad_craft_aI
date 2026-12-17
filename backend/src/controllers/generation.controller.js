'use strict';

const { z } = require('zod');
const { ok } = require('../utils/response');
const { AppError } = require('../utils/AppError');
const {
  createGenerationJob,
  refreshJobStatus,
  cancelGenerationJob,
  getJob,
  listJobs,
} = require('../services/generation.service');
const {
  createPromoVideoJob,
  getPromoJob,
  retryFailedScenes,
  ALLOWED_DURATIONS,
} = require('../services/promoVideo.service');
const { estimatePromoUsage } = require('../services/scenePlanner.service');
const { getUsageSummary } = require('../services/limits.service');
const { getProviderInfo } = require('../providers/factory');
const { isSeedanceModel } = require('../providers/schemas/replicate.schemas');
const {
  estimateCostUsd,
  estimateVideoCostUsd,
  SEEDANCE_USD_PER_SEC,
  runtime,
} = require('../config/runtime');
const { uploadBuffer } = require('../services/cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { getPublicGenerationCapabilities } = require('../services/providerConfig.service');

const boolPre = z.preprocess((v) => {
  if (v === true || v === 'true' || v === '1') return true;
  if (v === false || v === 'false' || v === '0' || v === '') return false;
  return v;
}, z.boolean().optional());

const createSchema = z.object({
  type: z.enum(['image', 'video']),
  prompt: z.string().min(1).max(8000),
  inputImageUrl: z.string().url().optional(),
  aspectRatio: z.string().max(32).optional(),
  seed: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().optional()
  ),
  clientRequestId: z.string().max(128).optional(),
  videoMode: z.enum(['simple', 'promo', 'seedance']).optional(),
  durationSec: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce.number().int().optional()
  ),
  videoSource: z.enum(['image_to_video', 'text_to_video']).optional(),
  enableAudio: boolPre,
  enableMusic: boolPre,
  enableVoiceover: boolPre,
  voiceLanguage: z.enum(['en', 'bn', 'hi']).optional(),
  voiceScript: z.string().max(5000).optional(),
  musicPrompt: z.string().max(1000).optional(),
  resolution: z.enum(['480p', '720p', '4k']).optional(),
  videoAspectRatio: z
    .enum(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'])
    .optional(),
  provider: z.string().max(40).optional(),
  modelId: z.string().max(200).optional(),
});

const estimateSchema = z.object({
  durationSec: z.coerce.number().int(),
  enableVoiceover: z.boolean().optional(),
  enableMusic: z.boolean().optional(),
  enableAudio: z.boolean().optional(),
  resolution: z.enum(['480p', '720p', '4k']).optional(),
  videoMode: z.enum(['simple', 'promo', 'seedance']).optional(),
});

function adminOverrides(req, body) {
  const { isAdminRole } = require('../services/adminAccess.service');
  if (!body.provider && !body.modelId) return {};
  if (!isAdminRole(req.user.role)) {
    throw new AppError('Only an admin can choose a provider or model.', 403, 'FORBIDDEN');
  }
  return {
    providerOverride: body.provider || null,
    modelOverride: body.modelId || null,
  };
}

async function create(req, res) {
  const body = createSchema.parse(req.body);
  const overrides = adminOverrides(req, body);

  let inputImageUrl = body.inputImageUrl || null;

  if (req.file) {
    if (!isCloudinaryConfigured()) {
      throw new AppError(
        'Cloudinary is required to upload product images',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      );
    }
    const uploaded = await uploadBuffer(req.file.buffer, {
      filename: req.file.originalname || 'product',
      folderSuffix: 'inputs',
      resourceType: 'image',
    });
    inputImageUrl = uploaded.url;
  }

  const caps = await getPublicGenerationCapabilities();
  const seedanceActive = caps.video?.engine === 'seedance' || isSeedanceModel(caps.videoModel);
  const useSinglePass =
    seedanceActive ||
    (Boolean(caps.video?.singleRequest) && !caps.video?.multiScenePromo);

  if (body.type === 'video') {
    // Seedance / true single-pass models: one API call for the full duration
    if (useSinglePass && body.videoMode !== 'promo') {
      const job = await createGenerationJob({
        userId: req.user.id,
        type: 'video',
        prompt: body.prompt,
        inputImageUrl,
        seed: body.seed,
        clientRequestId: body.clientRequestId,
        durationSec: body.durationSec || 5,
        videoSource: body.videoSource || (inputImageUrl ? 'image_to_video' : 'text_to_video'),
        enableAudio: body.enableAudio !== false,
        resolution: body.resolution || '720p',
        videoAspectRatio: body.videoAspectRatio || '16:9',
        ...overrides,
      });
      return ok(res, { job }, 201);
    }

    // Multi-scene / promo path (MiniMax, Kling, etc.)
    const job = await createPromoVideoJob({
      userId: req.user.id,
      prompt: body.prompt,
      inputImageUrl,
      durationSec: body.durationSec || 10,
      videoSource: body.videoSource || (inputImageUrl ? 'image_to_video' : 'text_to_video'),
      enableAudio: body.enableAudio !== false,
      enableMusic: Boolean(body.enableMusic),
      enableVoiceover: Boolean(body.enableVoiceover),
      voiceLanguage: body.voiceLanguage || 'en',
      voiceScript: body.voiceScript || '',
      musicPrompt: body.musicPrompt || '',
      clientRequestId: body.clientRequestId,
      ...overrides,
    });
    return ok(res, { job }, 201);
  }

  if (body.type === 'image' && !inputImageUrl) {
    throw new AppError('Provide inputImageUrl or upload a file', 400, 'VALIDATION_ERROR');
  }

  const job = await createGenerationJob({
    userId: req.user.id,
    type: body.type,
    prompt: body.prompt,
    inputImageUrl,
    aspectRatio: body.aspectRatio,
    seed: body.seed,
    clientRequestId: body.clientRequestId,
    ...overrides,
  });

  return ok(res, { job }, 201);
}

async function getOne(req, res) {
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
  try {
    const promo = await getPromoJob(req.params.id, req.user.id);
    if (promo.videoMode === 'promo') {
      return ok(res, { job: promo });
    }
  } catch {
    /* fall through */
  }

  const job = refresh
    ? await refreshJobStatus(req.params.id, req.user.id)
    : await getJob(req.params.id, req.user.id);
  return ok(res, { job });
}

async function list(req, res) {
  const type = req.query.type;
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const jobs = await listJobs(req.user.id, { type, limit });
  return ok(res, { jobs });
}

async function usage(req, res) {
  const summary = await getUsageSummary(req.user.id);
  return ok(res, { usage: summary });
}

async function providerMeta(_req, res) {
  const caps = await getPublicGenerationCapabilities();
  const info = getProviderInfo();
  return ok(res, {
    activeProvider: caps.videoProvider || info.provider,
    imageProvider: caps.imageProvider,
    videoProvider: caps.videoProvider,
    models: {
      image: caps.imageModel,
      video: caps.videoModel,
    },
    paidAuthorized: Boolean(runtime.paidGenerationAuthorized),
    paid: caps.paidAuthorized,
    paidGenerationAuthorized: Boolean(runtime.paidGenerationAuthorized),
    freeCredits: caps.freeCredits || null,
    video: {
      ...caps.video,
      note:
        caps.video?.engine === 'seedance'
          ? 'Active video model capabilities from Admin catalog (Seedance: single request + native audio when enabled).'
          : caps.video?.multiScenePromo
            ? 'Active video model uses multi-scene stitching for longer durations when native length is limited.'
            : 'Active video model capabilities from Admin catalog.',
    },
    image: caps.image,
    promo: {
      allowedDurations: ALLOWED_DURATIONS,
      voiceLanguages: ['en', 'bn', 'hi'],
      note: 'Multi-scene path when the active video model declares multiScenePromo.',
    },
    supportedProviders: ['replicate', 'fal'],
    note: 'Providers/models are configured in Admin and applied immediately to new jobs. Existing jobs keep their original provider and model.',
  });
}

async function estimatePromo(req, res) {
  const body = estimateSchema.parse(req.body);
  const caps = await getPublicGenerationCapabilities();
  const videoModel = caps.videoModel;
  const seedance = caps.video?.engine === 'seedance' || isSeedanceModel(videoModel);
  const resolution = body.resolution || '720p';
  const durationSec = body.durationSec;

  if (seedance && body.videoMode !== 'promo') {
    const estimatedCostUsd = estimateVideoCostUsd({
      model: videoModel,
      durationSec,
      resolution,
    });
    return ok(res, {
      estimate: {
        engine: 'seedance',
        durationSec,
        resolution,
        providerRequests: 1,
        completedUserVideos: 1,
        estimatedCostUsd,
        usdPerSecond: SEEDANCE_USD_PER_SEC[resolution] || SEEDANCE_USD_PER_SEC['720p'],
        enableAudio: body.enableAudio !== false,
        breakdown: {
          videoClips: 1,
          nativeAudio: body.enableAudio !== false,
          voiceover: false,
          music: false,
        },
        note: 'Estimate from catalog pricing. Not actual billing.',
      },
      activeProvider: caps.videoProvider,
      videoModel,
      paidAuthorized: runtime.paidGenerationAuthorized,
    });
  }

  const estimate = estimatePromoUsage({
    durationSec,
    enableVoiceover: Boolean(body.enableVoiceover),
    enableMusic: Boolean(body.enableMusic),
    unitVideoCost: estimateCostUsd(videoModel) || 0.5,
  });
  return ok(res, {
    estimate: { ...estimate, engine: 'promo' },
    activeProvider: caps.videoProvider,
    videoModel,
  });
}

async function retryPromo(req, res) {
  const job = await retryFailedScenes(req.params.id, req.user.id);
  return ok(res, { job });
}

async function cancel(req, res) {
  const job = await cancelGenerationJob(req.params.id, req.user.id);
  return ok(res, { job });
}

module.exports = {
  create,
  getOne,
  list,
  usage,
  providerMeta,
  estimatePromo,
  retryPromo,
  cancel,
};
