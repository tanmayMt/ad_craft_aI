'use strict';

const { fal } = require('@fal-ai/client');
const {
  resolveActiveCredential,
  resolveRouting,
  envModel,
} = require('../config/configResolver');
const { normalizeStatus, normalizeOutputs } = require('./normalize');
const { mapProviderError } = require('./errors');

/**
 * fal.ai adapter
 * Credentials/models via configResolver (Admin → env). Paid flag from Admin when set.
 * Never auto-activates; never silently uses another key.
 */
class FalProvider {
  constructor(apiKey) {
    const key = apiKey || resolveActiveCredential('fal').token;
    if (!key) {
      throw new Error('fal.ai API key required (Admin Configuration or FAL_KEY env).');
    }
    // Paid / Free Only gates run in assertGenerationAllowed before submit —
    // constructor must not block adapter creation (Free Only may still allow verified free use).
    this.name = 'fal';
    fal.config({ credentials: key });
    this.client = fal;
  }

  get imageModel() {
    const routing = resolveRouting('image');
    if (routing.provider === 'fal') return routing.modelId;
    return envModel('fal', 'image');
  }

  get videoModel() {
    const routing = resolveRouting('video');
    if (routing.provider === 'fal') return routing.modelId;
    return envModel('fal', 'video');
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

  async cancelJob(externalRequestId, context = {}) {
    try {
      const model =
        context.model ||
        (context.kind === 'video' ? this.videoModel : this.imageModel);
      await this.client.queue.cancel(model, { requestId: externalRequestId });
      return { canceled: true };
    } catch (err) {
      throw mapProviderError(err, 'fal');
    }
  }
}

module.exports = { FalProvider };
