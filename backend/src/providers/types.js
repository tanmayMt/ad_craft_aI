'use strict';

const { env } = require('../config/env');

/**
 * Shared contracts for provider-agnostic AI generation.
 *
 * Every adapter MUST implement AiProviderAdapter.
 * Controllers and the frontend never call provider SDKs directly.
 */

/** @typedef {'replicate' | 'fal' | 'gemini' | 'runware'} ProviderName */

/** @typedef {'queued' | 'processing' | 'succeeded' | 'failed' | 'canceled'} NormalizedStatus */

/**
 * @typedef {Object} GenerationInput
 * @property {string} prompt
 * @property {string} [inputImageUrl] Public URL of source product image (required for edit / i2v)
 * @property {string} [lastFrameImageUrl]
 * @property {string} [aspectRatio]
 * @property {string} [videoAspectRatio]
 * @property {string} [outputFormat]
 * @property {number} [safetyTolerance]
 * @property {boolean} [promptUpsampling]
 * @property {boolean} [promptOptimizer]
 * @property {string} [subjectReferenceUrl]
 * @property {number} [seed]
 * @property {number} [durationSec] Seedance duration 4–30 (or -1)
 * @property {number} [duration]
 * @property {string} [resolution] Seedance: 480p | 720p | 4k
 * @property {boolean} [generateAudio] Seedance native audio (dialogue / SFX / music)
 * @property {Record<string, unknown>} [extras]
 */

/**
 * @typedef {Object} SubmitResult
 * @property {string} externalRequestId Provider-native prediction / request id
 * @property {string} model Model identifier used for this request
 * @property {ProviderName} provider
 * @property {NormalizedStatus} status
 * @property {string} [rawStatus]
 */

/**
 * @typedef {Object} StatusResult
 * @property {string} externalRequestId
 * @property {NormalizedStatus} status
 * @property {string} [rawStatus]
 * @property {string} [error]
 * @property {number} [progress]
 */

/**
 * @typedef {Object} ResultAsset
 * @property {string} url Temporary provider-hosted URL
 * @property {'image' | 'video'} mediaType
 * @property {string} [contentType]
 * @property {number} [width]
 * @property {number} [height]
 */

/**
 * @typedef {Object} JobResult
 * @property {string} externalRequestId
 * @property {NormalizedStatus} status
 * @property {ResultAsset[]} outputs
 * @property {unknown} [raw]
 * @property {string} [error]
 */

/**
 * @typedef {Object} AiProviderAdapter
 * @property {ProviderName} name
 * @property {string} imageModel
 * @property {string} videoModel
 * @property {(input: GenerationInput) => Promise<SubmitResult>} generateImage
 * @property {(input: GenerationInput) => Promise<SubmitResult>} generateVideo
 * @property {(externalRequestId: string, context?: { kind?: 'image' | 'video' }) => Promise<StatusResult>} getJobStatus
 * @property {(externalRequestId: string, context?: { kind?: 'image' | 'video' }) => Promise<JobResult>} getJobResult
 */

const NORMALIZED_STATUSES = Object.freeze([
  'queued',
  'processing',
  'succeeded',
  'failed',
  'canceled',
]);

/** Defaults only — runtime models come from env via getProviderModels(). */
const PROVIDER_MODELS = Object.freeze({
  replicate: {
    image: 'black-forest-labs/flux-kontext-pro',
    video: 'bytedance/seedance-2.5',
  },
  fal: {
    image: 'fal-ai/nano-banana/edit',
    video: 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
  },
  gemini: {
    image: 'gemini-3.1-flash-lite-image',
    video: 'gemini-omni-1.2-flash',
    chat: 'gemini-3.5-flash-lite',
  },
  runware: {
    image: 'bfl:flux@3-image-klein',
    video: '',
  },
});

function getProviderModels(providerName) {
  if (providerName === 'replicate') {
    return {
      image: env.replicateImageModel || PROVIDER_MODELS.replicate.image,
      video: env.replicateVideoModel || PROVIDER_MODELS.replicate.video,
    };
  }
  if (providerName === 'fal') {
    return {
      image: env.falImageModel || PROVIDER_MODELS.fal.image,
      video: env.falVideoModel || PROVIDER_MODELS.fal.video,
    };
  }
  if (providerName === 'gemini') {
    return {
      image: env.geminiImageModel || PROVIDER_MODELS.gemini.image,
      video: env.geminiVideoModel || PROVIDER_MODELS.gemini.video,
      chat: env.geminiChatModel || PROVIDER_MODELS.gemini.chat,
    };
  }
  if (providerName === 'runware') {
    return {
      image: env.runwareImageModel || PROVIDER_MODELS.runware.image,
      video: env.runwareVideoModel || PROVIDER_MODELS.runware.video,
    };
  }
  throw new Error(`Unknown AI provider: ${providerName}`);
}

module.exports = {
  NORMALIZED_STATUSES,
  PROVIDER_MODELS,
  getProviderModels,
};
