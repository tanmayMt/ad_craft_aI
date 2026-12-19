'use strict';

/**
 * Map provider-native status strings to a single normalized vocabulary
 * so API routes and the frontend stay provider-independent.
 */

const REPLICATE_STATUS_MAP = {
  starting: 'queued',
  pending: 'queued',
  processing: 'processing',
  succeeded: 'succeeded',
  failed: 'failed',
  canceled: 'canceled',
  cancelled: 'canceled',
  aborted: 'canceled',
};

const FAL_STATUS_MAP = {
  IN_QUEUE: 'queued',
  IN_PROGRESS: 'processing',
  COMPLETED: 'succeeded',
  OK: 'succeeded',
  FAILED: 'failed',
  ERROR: 'failed',
  CANCELLED: 'canceled',
  CANCELED: 'canceled',
};

function normalizeStatus(provider, rawStatus) {
  const key = String(rawStatus || '').trim();
  if (provider === 'replicate') {
    return REPLICATE_STATUS_MAP[key.toLowerCase()] || REPLICATE_STATUS_MAP[key] || 'processing';
  }
  if (provider === 'fal') {
    return FAL_STATUS_MAP[key] || FAL_STATUS_MAP[key.toUpperCase()] || 'processing';
  }
  return 'processing';
}

function extractUrl(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
  if (typeof value === 'object') {
    if (typeof value.url === 'function') {
      try {
        const u = value.url();
        if (typeof u === 'string') return u;
      } catch {
        /* ignore */
      }
    }
    if (typeof value.url === 'string') return value.url;
    if (typeof value.href === 'string') return value.href;
  }
  return null;
}

function normalizeOutputs(output, mediaType) {
  const assets = [];

  const push = (item) => {
    const url = extractUrl(item);
    if (!url) return;
    assets.push({
      url,
      mediaType,
      contentType: item?.content_type || item?.contentType,
      width: item?.width,
      height: item?.height,
    });
  };

  if (Array.isArray(output)) {
    output.forEach(push);
  } else if (output && typeof output === 'object') {
    if (Array.isArray(output.images)) output.images.forEach(push);
    else if (output.video) push(output.video);
    else if (output.image) push(output.image);
    else if (output.output) {
      if (Array.isArray(output.output)) output.output.forEach(push);
      else push(output.output);
    } else {
      push(output);
    }
  } else {
    push(output);
  }

  return assets;
}

function toPublicJob(job, scenes = null) {
  return {
    id: String(job.id),
    type: job.type,
    status: job.status,
    prompt: job.prompt,
    provider: job.provider,
    model: job.model,
    externalRequestId: job.externalRequestId,
    inputImageUrl: job.inputImageUrl || null,
    outputUrls: job.outputUrls || [],
    cloudinaryUrls: job.cloudinaryUrls || [],
    error: job.error || null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    completedAt: job.completedAt || null,
    videoMode: job.videoMode || 'simple',
    durationSec: job.durationSec ?? null,
    videoSource: job.videoSource || null,
    progress: job.progress || null,
    audioOptions: job.audioOptions || null,
    resolution: job.audioOptions?.resolution || null,
    videoAspectRatio: job.audioOptions?.aspectRatio || null,
    enableAudio:
      job.audioOptions?.enableAudio != null
        ? Boolean(job.audioOptions.enableAudio)
        : job.audioOptions?.generateAudio != null
          ? Boolean(job.audioOptions.generateAudio)
          : null,
    providerRequestCount: job.providerRequestCount ?? 0,
    estimatedCostUsd: job.estimatedCostUsd ?? null,
    creditsCharged: job.creditsCharged ?? null,
    scenes: scenes
      ? scenes.map((s) => ({
          index: s.index,
          status: s.status,
          prompt: s.prompt,
          outputUrl: s.cloudinaryUrl || s.outputUrl || null,
          error: s.error || null,
          downloadable: Boolean(s.cloudinaryUrl || s.outputUrl) && s.status === 'succeeded',
        }))
      : undefined,
    canRetryFailedScenes: Boolean(
      job.videoMode === 'promo' &&
        scenes &&
        scenes.some((s) => s.status !== 'succeeded' || !(s.cloudinaryUrl || s.outputUrl)) &&
        job.status === 'failed'
    ),
  };
}

module.exports = {
  normalizeStatus,
  normalizeOutputs,
  extractUrl,
  toPublicJob,
};
