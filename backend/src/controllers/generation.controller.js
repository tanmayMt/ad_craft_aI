'use strict';

const { z } = require('zod');
const { ok } = require('../utils/response');
const { AppError } = require('../utils/AppError');
const {
  createGenerationJob,
  refreshJobStatus,
  getJob,
  listJobs,
} = require('../services/generation.service');
const { getUsageSummary } = require('../services/limits.service');
const { getProviderInfo } = require('../providers/factory');
const { env } = require('../config/env');
const { uploadBuffer } = require('../services/cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');

const createSchema = z.object({
  type: z.enum(['image', 'video']),
  prompt: z.string().min(1).max(4000),
  inputImageUrl: z.string().url().optional(),
  aspectRatio: z.string().max(32).optional(),
  // multipart fields arrive as strings
  seed: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().optional()
  ),
  clientRequestId: z.string().max(128).optional(),
});

/**
 * Provider-agnostic create endpoint.
 * The selected provider is determined solely by AI_PROVIDER on the server.
 */
async function create(req, res) {
  const body = createSchema.parse(req.body);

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

  if (!inputImageUrl) {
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
  });

  return ok(res, { job }, 201);
}

async function getOne(req, res) {
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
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

/**
 * Public, non-sensitive provider metadata for the UI.
 * Never exposes API keys.
 */
async function providerMeta(_req, res) {
  const info = getProviderInfo(env.aiProvider);
  return ok(res, {
    activeProvider: info.provider,
    models: {
      image: info.imageModel,
      video: info.videoModel,
    },
    // Hint only — does not reveal whether fal is authorized
    supportedProviders: ['replicate', 'fal'],
    note: 'Provider is selected via AI_PROVIDER on the server. Existing jobs keep their original provider.',
  });
}

module.exports = { create, getOne, list, usage, providerMeta };
