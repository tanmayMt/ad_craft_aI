'use strict';

const Replicate = require('replicate');
const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { normalizeStatus, normalizeOutputs } = require('./normalize');
const { validateReplicateModelInput } = require('./schemas/replicate.schemas');
const { mapProviderError } = require('./errors');

/**
 * Replicate adapter — one shared API token for image + video.
 * Token: AppSettings override (admin) → else REPLICATE_API_TOKEN env.
 * Models: REPLICATE_IMAGE_MODEL / REPLICATE_VIDEO_MODEL.
 * Never auto-rotates free accounts or invents tokens.
 */
class ReplicateProvider {
  constructor(apiToken = runtime.replicateApiToken || env.replicateApiToken) {
    if (!apiToken) {
      throw new Error('REPLICATE_API_TOKEN is required for the Replicate provider');
    }
    this.name = 'replicate';
    this.imageModel = env.replicateImageModel;
    this.videoModel = env.replicateVideoModel;
    this.client = new Replicate({ auth: apiToken });
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateImage(input) {
    try {
      const modelInput = validateReplicateModelInput('image', {
        prompt: input.prompt,
        input_image: input.inputImageUrl,
        aspect_ratio: input.aspectRatio || 'match_input_image',
        output_format: input.outputFormat || 'png',
        safety_tolerance:
          input.safetyTolerance != null ? Number(input.safetyTolerance) : 2,
        prompt_upsampling: Boolean(input.promptUpsampling),
        ...(input.seed != null ? { seed: Number(input.seed) } : {}),
      });

      const prediction = await this.client.predictions.create({
        model: this.imageModel,
        input: modelInput,
      });

      return {
        externalRequestId: prediction.id,
        model: this.imageModel,
        provider: this.name,
        status: normalizeStatus(this.name, prediction.status),
        rawStatus: prediction.status,
      };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateVideo(input) {
    try {
      const modelInput = validateReplicateModelInput('video', {
        prompt: input.prompt,
        first_frame_image: input.inputImageUrl,
        prompt_optimizer:
          input.promptOptimizer == null ? true : Boolean(input.promptOptimizer),
        ...(input.subjectReferenceUrl
          ? { subject_reference: input.subjectReferenceUrl }
          : {}),
      });

      const prediction = await this.client.predictions.create({
        model: this.videoModel,
        input: modelInput,
      });

      return {
        externalRequestId: prediction.id,
        model: this.videoModel,
        provider: this.name,
        status: normalizeStatus(this.name, prediction.status),
        rawStatus: prediction.status,
      };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }

  async getJobStatus(externalRequestId) {
    try {
      const prediction = await this.client.predictions.get(externalRequestId);
      const errorText = prediction.error ? String(prediction.error) : undefined;
      let status = normalizeStatus(this.name, prediction.status);

      // Surface insufficient-credit failures that land on the prediction record
      if (errorText && /insufficient|credit|payment|billing/i.test(errorText)) {
        status = 'failed';
      }

      return {
        externalRequestId: prediction.id,
        status,
        rawStatus: prediction.status,
        error: errorText,
      };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }

  async getJobResult(externalRequestId, context = {}) {
    try {
      const prediction = await this.client.predictions.get(externalRequestId);
      const status = normalizeStatus(this.name, prediction.status);
      const mediaType = context.kind === 'video' ? 'video' : 'image';
      const errorText = prediction.error ? String(prediction.error) : undefined;

      if (status !== 'succeeded') {
        if (errorText && /insufficient|credit|payment|billing/i.test(errorText)) {
          throw mapProviderError(
            Object.assign(new Error(errorText), { status: 402 }),
            'Replicate'
          );
        }
        return {
          externalRequestId: prediction.id,
          status,
          outputs: [],
          raw: prediction,
          error: errorText,
        };
      }

      const outputs = normalizeOutputs(prediction.output, mediaType);
      if (!outputs.length) {
        throw new Error('Replicate reported success but returned no output URL');
      }

      return {
        externalRequestId: prediction.id,
        status,
        outputs,
        raw: prediction,
      };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }
}

module.exports = { ReplicateProvider };
