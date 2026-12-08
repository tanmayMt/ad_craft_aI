'use strict';

const { fal } = require('@fal-ai/client');
const { env } = require('../config/env');
const { getProviderModels } = require('./types');
const { normalizeStatus, normalizeOutputs } = require('./normalize');

/**
 * fal.ai adapter
 * Image: Nano Banana Edit
 * Video: Kling 2.5 Turbo Pro (image-to-video)
 *
 * Uses fal.queue for asynchronous generation + status/result retrieval.
 * Activated only via AI_PROVIDER=fal + FAL_PAID_AUTHORIZED=true (never auto).
 */
class FalProvider {
  constructor(apiKey = env.falKey) {
    if (!apiKey) {
      throw new Error('FAL_KEY is required for the fal.ai provider');
    }
    if (!env.falPaidAuthorized) {
      throw new Error(
        'fal.ai is a paid provider. Set FAL_PAID_AUTHORIZED=true only after explicit authorization.'
      );
    }

    const models = getProviderModels('fal');
    this.name = 'fal';
    this.imageModel = models.image;
    this.videoModel = models.video;
    fal.config({ credentials: apiKey });
    this.client = fal;
  }

  modelForKind(kind) {
    return kind === 'video' ? this.videoModel : this.imageModel;
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateImage(input) {
    if (!input?.prompt) throw new Error('prompt is required for image generation');
    if (!input?.inputImageUrl) {
      throw new Error('inputImageUrl is required for Nano Banana Edit');
    }

    const { request_id } = await this.client.queue.submit(this.imageModel, {
      input: {
        prompt: input.prompt,
        image_urls: [input.inputImageUrl],
        num_images: 1,
        output_format: 'png',
        aspect_ratio: input.aspectRatio || 'auto',
        ...(input.seed != null ? { seed: input.seed } : {}),
        ...(input.extras || {}),
      },
    });

    return {
      externalRequestId: request_id,
      model: this.imageModel,
      provider: this.name,
      status: 'queued',
      rawStatus: 'IN_QUEUE',
    };
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateVideo(input) {
    if (!input?.prompt) throw new Error('prompt is required for video generation');
    if (!input?.inputImageUrl) {
      throw new Error('inputImageUrl is required for Kling 2.5 Turbo Pro image-to-video');
    }

    const { request_id } = await this.client.queue.submit(this.videoModel, {
      input: {
        prompt: input.prompt,
        image_url: input.inputImageUrl,
        ...(input.extras || {}),
      },
    });

    return {
      externalRequestId: request_id,
      model: this.videoModel,
      provider: this.name,
      status: 'queued',
      rawStatus: 'IN_QUEUE',
    };
  }

  async getJobStatus(externalRequestId, context = {}) {
    const model = this.modelForKind(context.kind || 'image');
    const status = await this.client.queue.status(model, {
      requestId: externalRequestId,
      logs: false,
    });

    const rawStatus = status.status || status.state || 'IN_PROGRESS';
    return {
      externalRequestId,
      status: normalizeStatus(this.name, rawStatus),
      rawStatus,
      error: status.error ? String(status.error) : undefined,
    };
  }

  async getJobResult(externalRequestId, context = {}) {
    const kind = context.kind || 'image';
    const model = this.modelForKind(kind);
    const statusInfo = await this.getJobStatus(externalRequestId, { kind });

    if (statusInfo.status !== 'succeeded') {
      return {
        externalRequestId,
        status: statusInfo.status,
        outputs: [],
        error: statusInfo.error,
      };
    }

    const result = await this.client.queue.result(model, {
      requestId: externalRequestId,
    });

    const data = result.data ?? result;
    return {
      externalRequestId,
      status: 'succeeded',
      outputs: normalizeOutputs(data, kind === 'video' ? 'video' : 'image'),
      raw: data,
    };
  }
}

module.exports = { FalProvider };
