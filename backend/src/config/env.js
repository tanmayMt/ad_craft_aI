'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const PROVIDERS = new Set(['replicate', 'fal', 'gemini', 'runware', 'openrouter']);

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
  // Paid authorization is controlled only in Admin Dashboard (not .env).
  return raw;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: optionalInt('PORT', 4000),
  frontendUrl: String(process.env.FRONTEND_URL || 'http://localhost:5173').trim(),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-jwt-secret-change-me',
  databaseUrl: process.env.DATABASE_URL || '',
  directUrl: process.env.DIRECT_URL || '',

  aiProvider: null, // set after validateStartup
  replicateApiToken: process.env.REPLICATE_API_TOKEN || '',
  // Shared token covers both models; identifiers are env-driven
  replicateImageModel:
    process.env.REPLICATE_IMAGE_MODEL || 'black-forest-labs/flux-kontext-pro',
  replicateVideoModel: process.env.REPLICATE_VIDEO_MODEL || 'bytedance/seedance-2.5',
  /**
   * @deprecated Bootstrap seed only for first AppSettings create.
   * Runtime paid auth is Admin-only (AppSettings). Not used for generation gates.
   */
  replicatePaidAuthorized: process.env.REPLICATE_PAID_AUTHORIZED === 'true',
  falKey: process.env.FAL_KEY || '',
  falImageModel: process.env.FAL_IMAGE_MODEL || 'fal-ai/nano-banana/edit',
  falVideoModel:
    process.env.FAL_VIDEO_MODEL ||
    'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
  /** @deprecated Bootstrap seed only — runtime paid auth is Admin-only. */
  falPaidAuthorized: process.env.FAL_PAID_AUTHORIZED === 'true',

  geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
  geminiChatModel: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  geminiImageModel: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
  geminiVideoModel: process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.2-flash',
  geminiTtsModel: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
  geminiMusicModel: process.env.GEMINI_MUSIC_MODEL || 'lyria-3-clip-preview',

  runwareApiKey: process.env.RUNWARE_API_KEY || '',
  runwareImageModel: process.env.RUNWARE_IMAGE_MODEL || 'bfl:flux@3-image-klein',
  runwareVideoModel: process.env.RUNWARE_VIDEO_MODEL || '',

  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterChatModel: process.env.OPENROUTER_CHAT_MODEL || 'openai/gpt-4o-mini',

  r2: {
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucketName: process.env.R2_BUCKET_NAME || '',
    publicUrl: process.env.R2_PUBLIC_URL || '',
  },

  redisUrl: process.env.REDIS_URL || '',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',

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
  if (!env.geminiApiKey) {
    console.warn(
      '[env] GEMINI_API_KEY is empty. Chat, documents, and Gemini media stay unavailable until a key is set.'
    );
  }
  if (!env.runwareApiKey) {
    console.warn('[env] RUNWARE_API_KEY is empty. Runware stays unavailable until a key is set.');
  }
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    console.warn(
      '[env] Razorpay test keys are empty. Credit purchases stay disabled until RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set.'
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
