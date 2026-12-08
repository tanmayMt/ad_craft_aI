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

function toPublicJob(job) {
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
  };
}

module.exports = {
  normalizeStatus,
  normalizeOutputs,
  extractUrl,
  toPublicJob,
};
