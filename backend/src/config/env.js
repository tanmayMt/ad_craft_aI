'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const PROVIDERS = new Set(['replicate', 'fal']);

function optionalInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n)) throw new Error(`${name} must be an integer`);
  return n;
}

function resolveProvider() {
  const raw = (process.env.AI_PROVIDER || 'replicate').trim().toLowerCase();
  if (!PROVIDERS.has(raw)) {
    throw new Error(`Invalid AI_PROVIDER "${raw}". Allowed: replicate, fal`);
  }

  // Never automatically switch to a paid provider without authorization.
  if (raw === 'fal' && process.env.FAL_PAID_AUTHORIZED !== 'true') {
    throw new Error(
      'AI_PROVIDER=fal requires FAL_PAID_AUTHORIZED=true. ' +
        'fal.ai usage is paid — set this only after explicit authorization.'
    );
  }

  if (raw === 'replicate' && process.env.REPLICATE_PAID_AUTHORIZED !== 'true') {
    console.warn(
      '[env] REPLICATE_PAID_AUTHORIZED is not true. ' +
        'Paid Replicate image/video jobs will be rejected until explicitly authorized.'
    );
  }

  return raw;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: optionalInt('PORT', 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-jwt-secret-change-me',
  databaseUrl: process.env.DATABASE_URL || '',
  directUrl: process.env.DIRECT_URL || '',

  aiProvider: null, // set after validateStartup
  replicateApiToken: process.env.REPLICATE_API_TOKEN || '',
  // Shared token covers both models; identifiers are env-driven
  replicateImageModel:
    process.env.REPLICATE_IMAGE_MODEL || 'black-forest-labs/flux-kontext-pro',
  replicateVideoModel: process.env.REPLICATE_VIDEO_MODEL || 'bytedance/seedance-2.5',
  /** Explicit opt-in for paid Replicate usage (Seedance / FLUX). Never auto-enabled. */
  replicatePaidAuthorized: process.env.REPLICATE_PAID_AUTHORIZED === 'true',
  falKey: process.env.FAL_KEY || '',
  falImageModel: process.env.FAL_IMAGE_MODEL || 'fal-ai/nano-banana/edit',
  falVideoModel:
    process.env.FAL_VIDEO_MODEL ||
    'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
  falPaidAuthorized: process.env.FAL_PAID_AUTHORIZED === 'true',

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'adcraft',
  },

  limits: {
    dailyImage: optionalInt('DAILY_IMAGE_LIMIT', 20),
    dailyVideo: optionalInt('DAILY_VIDEO_LIMIT', 5),
    monthlyImage: optionalInt('MONTHLY_IMAGE_LIMIT', 200),
    monthlyVideo: optionalInt('MONTHLY_VIDEO_LIMIT', 40),
    maxConcurrentPerUser: optionalInt('MAX_CONCURRENT_JOBS_PER_USER', 3),
  },

  poll: {
    intervalMs: optionalInt('POLL_INTERVAL_MS', 4000),
    maxAttempts: optionalInt('POLL_MAX_ATTEMPTS', 90),
  },
};

function validateStartup() {
  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL is required (PostgreSQL / Neon connection string)');
  }

  env.aiProvider = resolveProvider();

  if (env.aiProvider === 'replicate' && !env.replicateApiToken) {
    console.warn(
      '[env] REPLICATE_API_TOKEN is empty. Image/video generation will fail until it is set.'
    );
  }
  if (env.aiProvider === 'replicate') {
    console.log(
      `[env] Replicate models — image: ${env.replicateImageModel}, video: ${env.replicateVideoModel}`
    );
  }
  if (env.aiProvider === 'fal' && !env.falKey) {
    console.warn(
      '[env] FAL_KEY is empty. Image/video generation will fail until it is set.'
    );
  }

  const c = env.cloudinary;
  if (!c.cloudName || !c.apiKey || !c.apiSecret) {
    console.warn(
      '[env] Cloudinary credentials incomplete. Set CLOUDINARY_CLOUD_NAME (Cloud name from console), API key, and secret.'
    );
  } else if (/^root$/i.test(c.cloudName.trim())) {
    console.warn(
      '[env] CLOUDINARY_CLOUD_NAME="Root" is invalid. Use the Cloud name from Cloudinary Console credentials (e.g. dxxxxx).'
    );
  }

  return env;
}

module.exports = { env, validateStartup, PROVIDERS };
