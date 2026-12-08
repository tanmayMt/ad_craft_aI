'use strict';

const { fal } = require('@fal-ai/client');
const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { normalizeStatus, normalizeOutputs } = require('./normalize');
const { mapProviderError } = require('./errors');

/**
 * fal.ai adapter
 * Models from runtime (Admin DB) with env fallback.
 * Activated only with explicit paid authorization (never auto).
 */
class FalProvider {
  constructor(apiKey = runtime.falApiKey || env.falKey) {
    if (!apiKey) {
      throw new Error('FAL_KEY is required for the fal.ai provider');
    }
    if (!runtime.falPaidAuthorized && !env.falPaidAuthorized) {
      throw new Error(
        'fal.ai is a paid provider. Enable paid fal usage in Admin (or FAL_PAID_AUTHORIZED=true) after explicit authorization.'
      );
    }

    this.name = 'fal';
    fal.config({ credentials: apiKey });
    this.client = fal;
  }

  get imageModel() {
    return runtime.imageProvider === 'fal'
      ? runtime.imageModelId || env.falImageModel
      : env.falImageModel;
  }

  get videoModel() {
    return runtime.videoProvider === 'fal'
      ? runtime.videoModelId || env.falVideoModel
      : env.falVideoModel;
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateImage(input) {
    try {
      if (!input?.prompt) throw new Error('prompt is required for image generation');
      if (!input?.inputImageUrl) {
        throw new Error('inputImageUrl is required for Nano Banana Edit');
      }
      const model = input.model || this.imageModel;
      const { request_id } = await this.client.queue.submit(model, {
        input: {
          prompt: input.prompt,
          image_urls: [input.inputImageUrl],
        },
      });
      return {
        externalRequestId: request_id,
        model,
        provider: this.name,
        status: 'queued',
        rawStatus: 'IN_QUEUE',
      };
    } catch (err) {
      throw mapProviderError(err, 'fal');
    }
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateVideo(input) {
    try {
      if (!input?.prompt) throw new Error('prompt is required for video generation');
      if (!input?.inputImageUrl) {
        throw new Error('inputImageUrl is required for Kling image-to-video');
      }
      const model = input.model || this.videoModel;
      const { request_id } = await this.client.queue.submit(model, {
        input: {
          prompt: input.prompt,
          image_url: input.inputImageUrl,
        },
      });
      return {
        externalRequestId: request_id,
        model,
        provider: this.name,
        status: 'queued',
        rawStatus: 'IN_QUEUE',
      };
    } catch (err) {
      throw mapProviderError(err, 'fal');
    }
  }

  async getJobStatus(externalRequestId, context = {}) {
    try {
      const model =
        context.model ||
        (context.kind === 'video' ? this.videoModel : this.imageModel);
      const status = await this.client.queue.status(model, {
        requestId: externalRequestId,
        logs: false,
      });
      return {
        externalRequestId,
        status: normalizeStatus(this.name, status.status),
        rawStatus: status.status,
        error: status.error ? String(status.error) : undefined,
      };
    } catch (err) {
      throw mapProviderError(err, 'fal');
    }
  }

  async getJobResult(externalRequestId, context = {}) {
    try {
      const model =
        context.model ||
        (context.kind === 'video' ? this.videoModel : this.imageModel);
      const result = await this.client.queue.result(model, {
        requestId: externalRequestId,
      });
      const mediaType = context.kind === 'video' ? 'video' : 'image';
      const outputs = normalizeOutputs(result.data || result, mediaType);
      return {
        externalRequestId,
        status: 'succeeded',
        outputs,
        raw: result,
      };
    } catch (err) {
      throw mapProviderError(err, 'fal');
    }
  }
}

module.exports = { FalProvider };
