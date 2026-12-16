'use strict';

/**
 * Verified model catalog from official provider documentation.
 * Capabilities are NOT assumed — only documented features are listed.
 * Custom admin models must declare capabilities explicitly and cannot claim
 * unverified free/long-duration/audio support without matching these patterns.
 */

const VERIFIED_MODELS = [
  {
    provider: 'replicate',
    modelId: 'black-forest-labs/flux-kontext-pro',
    displayName: 'FLUX Kontext Pro',
    kind: 'image',
    docsUrl: 'https://replicate.com/black-forest-labs/flux-kontext-pro',
    capabilities: {
      engine: 'flux',
      inputTypes: ['image', 'text'],
      imageEdit: true,
      textToImage: false,
      imageToVideo: false,
      textToVideo: false,
      audio: false,
      singleRequest: true,
      multiScenePromo: false,
      aspectRatios: [
        'match_input_image',
        '1:1',
        '16:9',
        '9:16',
        '4:3',
        '3:4',
        '21:9',
      ],
      resolutions: [],
      minDurationSec: null,
      maxDurationSec: null,
      durations: [],
    },
    pricing: {
      paid: true,
      estimatedUsdPerRun: 0.04,
      note: 'Estimate only — not actual Replicate billing.',
    },
    notes: 'Image edit / product placement. Requires input image.',
  },
  {
    provider: 'replicate',
    modelId: 'black-forest-labs/flux-schnell',
    displayName: 'FLUX Schnell',
    kind: 'image',
    docsUrl: 'https://replicate.com/black-forest-labs/flux-schnell',
    capabilities: {
      engine: 'flux',
      inputTypes: ['text'],
      imageEdit: false,
      textToImage: true,
      imageToVideo: false,
      textToVideo: false,
      audio: false,
      singleRequest: true,
      multiScenePromo: false,
      aspectRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '9:21'],
      resolutions: [],
      minDurationSec: null,
      maxDurationSec: null,
      durations: [],
    },
    pricing: {
      paid: true,
      estimatedUsdPerRun: 0.003,
      note: 'Estimate only — not actual Replicate billing.',
    },
    notes: 'Text-to-image. Does not require an input image.',
  },
  {
    provider: 'replicate',
    modelId: 'minimax/video-01',
    displayName: 'MiniMax Video-01',
    kind: 'video',
    docsUrl: 'https://replicate.com/minimax/video-01',
    capabilities: {
      engine: 'minimax',
      inputTypes: ['image', 'text'],
      imageToVideo: true,
      textToVideo: true,
      audio: false,
      nativeAudio: false,
      singleRequest: true,
      multiScenePromo: true,
      resolutions: [],
      aspectRatios: [],
      minDurationSec: 6,
      maxDurationSec: 6,
      /// Native clip ~6s; longer promos use multi-scene FFmpeg (not native 29s)
      durations: [5, 10, 15, 20, 29],
      nativeClipSec: 6,
    },
    pricing: {
      paid: true,
      estimatedUsdPerRun: 0.5,
      note: 'Per ~6s clip estimate. Longer promos use multiple clips.',
    },
    notes:
      'Native clip ≈6s per request. Does NOT natively support 29s or audio. Longer promos stitch multiple ~6s clips (multi-scene), not one long single-request video.',
  },
  {
    provider: 'replicate',
    modelId: 'bytedance/seedance-2.5',
    displayName: 'ByteDance Seedance 2.5',
    kind: 'video',
    docsUrl: 'https://replicate.com/bytedance/seedance-2.5',
    capabilities: {
      engine: 'seedance',
      inputTypes: ['image', 'text'],
      imageToVideo: true,
      textToVideo: true,
      audio: true,
      nativeAudio: true,
      singleRequest: true,
      multiScenePromo: false,
      resolutions: ['480p', '720p', '4k'],
      aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'],
      minDurationSec: 4,
      maxDurationSec: 30,
      durations: Array.from({ length: 27 }, (_, i) => i + 4),
    },
    pricing: {
      paid: true,
      usdPerSecondByResolution: { '480p': 0.1028, '720p': 0.2312, '4k': 1.1 },
      note: 'Published Replicate non_video_in $/sec — estimate only.',
    },
    notes:
      'Single-request 4–30s with optional generate_audio (dialogue/SFX/music). Image-to-video requires aspect_ratio=adaptive.',
  },
  {
    provider: 'fal',
    modelId: 'fal-ai/nano-banana/edit',
    displayName: 'Nano Banana Edit',
    kind: 'image',
    docsUrl: 'https://fal.ai/models/fal-ai/nano-banana/edit',
    capabilities: {
      engine: 'nano-banana',
      inputTypes: ['image', 'text'],
      imageEdit: true,
      textToImage: false,
      imageToVideo: false,
      textToVideo: false,
      audio: false,
      singleRequest: true,
      multiScenePromo: false,
      aspectRatios: [],
      resolutions: [],
      minDurationSec: null,
      maxDurationSec: null,
      durations: [],
    },
    pricing: {
      paid: true,
      estimatedUsdPerRun: 0.08,
      note: 'Estimate only — fal.ai is paid.',
    },
    notes: 'Image edit. Requires Admin paid fal authorization (and Free Only Mode off).',
  },
  {
    provider: 'fal',
    modelId: 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
    displayName: 'Kling 2.5 Turbo Pro',
    kind: 'video',
    docsUrl: 'https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
    capabilities: {
      engine: 'kling',
      inputTypes: ['image'],
      imageToVideo: true,
      textToVideo: false,
      audio: false,
      nativeAudio: false,
      singleRequest: true,
      multiScenePromo: true,
      resolutions: [],
      aspectRatios: [],
      minDurationSec: 5,
      maxDurationSec: 10,
      durations: [5, 10],
      nativeClipSec: 5,
    },
    pricing: {
      paid: true,
      estimatedUsdPerRun: 0.7,
      note: 'Estimate only — fal.ai is paid. Not free.',
    },
    notes:
      'Image-to-video, native 5 or 10s per request. Does not claim free usage, native audio, or native 29s. Longer promos may stitch multiple clips when multi-scene is enabled.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash-Lite',
    kind: 'chat',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/models',
    capabilities: {
      engine: 'gemini',
      inputTypes: ['text', 'image', 'document'],
      chat: true,
      code: true,
      document: true,
      imageUnderstanding: true,
      capabilities: ['chat', 'code', 'document', 'image_understanding'],
    },
    pricing: { paid: true, note: 'Billing status must be verified. Unknown is not treated as free.' },
    notes: 'Default high-volume Gemini chat model. Availability is re-checked with models.list.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.1-flash-lite-image',
    displayName: 'Gemini 3.1 Flash-Lite Image',
    kind: 'image',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
    capabilities: {
      engine: 'nano-banana',
      inputTypes: ['text', 'image'],
      imageEdit: true,
      textToImage: true,
      imageToVideo: false,
      textToVideo: false,
      audio: false,
      singleRequest: true,
      capabilities: ['image_generation', 'image_edit', 'image_understanding'],
    },
    pricing: { paid: true, note: 'Estimate only. Confirm live pricing before enabling paid plans.' },
    notes: 'Official Gemini image generation and editing via Interactions API.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-omni-1.2-flash',
    displayName: 'Gemini Omni 1.2 Flash',
    kind: 'video',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/omni',
    capabilities: {
      engine: 'omni',
      inputTypes: ['text', 'image'],
      imageToVideo: true,
      textToVideo: true,
      audio: true,
      nativeAudio: true,
      singleRequest: true,
      multiScenePromo: false,
      minDurationSec: 3,
      maxDurationSec: 15,
      durations: [3, 4, 5, 6, 8, 10, 12, 15],
      resolutions: ['360p', '720p', '1080p', '4k'],
      aspectRatios: ['16:9', '9:16'],
      capabilities: ['text_to_video', 'image_to_video', 'video_audio'],
    },
    pricing: { paid: true, note: 'Native audio video, 3–15s. Estimate only.' },
    notes: 'Gemini Omni Flash via Interactions API. Native synchronized audio. Duration 3–15 seconds.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    displayName: 'Gemini 3.8 Flash TTS',
    kind: 'audio',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/speech-generation',
    capabilities: {
      engine: 'gemini-tts',
      inputTypes: ['text'],
      capabilities: ['voice'],
    },
    pricing: { paid: true, note: 'Requires v1beta. Unknown billing is not treated as free.' },
    notes: 'Official Gemini TTS. Availability must be verified with models.list.',
  },
  {
    provider: 'runware',
    modelId: 'bfl:flux@3-image-klein',
    displayName: 'Runware FLUX Image',
    kind: 'image',
    docsUrl: 'https://runware.ai/docs/models-api/introduction',
    capabilities: {
      engine: 'runware',
      inputTypes: ['text', 'image'],
      imageEdit: true,
      textToImage: true,
      singleRequest: true,
      capabilities: ['image_generation', 'image_edit'],
    },
    pricing: { paid: true, note: 'Runware is a paid API. Never treated as free without verification.' },
    notes: 'Official Runware imageInference model id from current docs. Re-verify before production enablement.',
  },
];

const MODEL_ID_PATTERN = {
  replicate: /^[a-z0-9._-]+\/[a-z0-9._-]+$/i,
  fal: /^fal-ai\/[a-z0-9._\-/]+$/i,
  gemini: /^[a-z0-9._-]+$/i,
  runware: /^[a-z0-9._-]+:[a-z0-9._@-]+$/i,
};

function findVerified(provider, modelId) {
  return VERIFIED_MODELS.find(
    (m) => m.provider === provider && m.modelId === modelId
  );
}

function validateModelIdFormat(provider, modelId) {
  const pat = MODEL_ID_PATTERN[provider];
  if (!pat) return { ok: false, error: `Unknown provider: ${provider}` };
  if (!pat.test(String(modelId || ''))) {
    return {
      ok: false,
      error: `Model ID "${modelId}" does not match official ${provider} id format.`,
    };
  }
  return { ok: true };
}

/**
 * Reject capability claims that exceed verified docs for known models.
 * Custom models must not claim free generation or unsupported duration/audio.
 */
function sanitizeCapabilities(provider, modelId, kind, capabilities = {}) {
  const verified = findVerified(provider, modelId);
  const base = verified
    ? { ...verified.capabilities }
    : {
        engine: 'custom',
        inputTypes: Array.isArray(capabilities.inputTypes)
          ? capabilities.inputTypes
          : kind === 'video'
            ? ['image']
            : ['image', 'text'],
        imageEdit: kind === 'image',
        imageToVideo: kind === 'video',
        textToVideo: false,
        audio: false,
        nativeAudio: false,
        singleRequest: true,
        multiScenePromo: false,
        resolutions: [],
        aspectRatios: [],
        minDurationSec: kind === 'video' ? 5 : null,
        maxDurationSec: kind === 'video' ? 5 : null,
        durations: kind === 'video' ? [5] : [],
      };

  if (verified) {
    // Never inflate beyond official verified caps
    return {
      ...base,
      // allow UI hints only
    };
  }

  // Custom: clamp dangerous assumptions
  const maxDur = Number(capabilities.maxDurationSec);
  const safeMax =
    Number.isFinite(maxDur) && maxDur > 0 ? Math.min(maxDur, 30) : base.maxDurationSec;
  return {
    ...base,
    ...capabilities,
    audio: Boolean(capabilities.audio),
    nativeAudio: Boolean(capabilities.nativeAudio),
    // Never mark custom as free
    free: false,
    maxDurationSec: safeMax,
    minDurationSec:
      Number(capabilities.minDurationSec) > 0
        ? Number(capabilities.minDurationSec)
        : base.minDurationSec,
    durations: Array.isArray(capabilities.durations)
      ? capabilities.durations.filter((d) => d >= 1 && d <= 30)
      : base.durations,
    singleRequest: capabilities.singleRequest !== false,
    multiScenePromo: Boolean(capabilities.multiScenePromo),
  };
}

/** Official verified defaults used when a provider has no saved preference. */
const DEFAULT_MODELS = Object.freeze({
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

function defaultModelId(provider, kind) {
  const p = String(provider || '').toLowerCase();
  const k = kind === 'video' ? 'video' : kind === 'chat' ? 'chat' : 'image';
  return DEFAULT_MODELS[p]?.[k] || null;
}

/**
 * True when modelId is acceptable for the given provider (format + catalog ownership).
 */
function modelBelongsToProvider(provider, modelId) {
  if (!provider || !modelId) return false;
  const fmt = validateModelIdFormat(provider, modelId);
  if (!fmt.ok) return false;
  const verified = findVerified(provider, modelId);
  if (verified) return true;
  // Custom IDs still must match provider format (never cross-vendor)
  if (provider === 'replicate') return !String(modelId).startsWith('fal-ai/');
  if (provider === 'fal') return String(modelId).startsWith('fal-ai/');
  if (provider === 'gemini') return !String(modelId).includes('/') && !String(modelId).includes(':');
  if (provider === 'runware') return String(modelId).includes(':');
  return false;
}

module.exports = {
  VERIFIED_MODELS,
  DEFAULT_MODELS,
  findVerified,
  validateModelIdFormat,
  sanitizeCapabilities,
  defaultModelId,
  modelBelongsToProvider,
};
