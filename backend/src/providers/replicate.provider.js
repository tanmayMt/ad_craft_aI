'use strict';

const Replicate = require('replicate');
const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { normalizeStatus, normalizeOutputs } = require('./normalize');
const {
  validateReplicateModelInput,
  isSeedanceModel,
} = require('./schemas/replicate.schemas');
const { mapProviderError } = require('./errors');

/**
 * Replicate adapter — one shared API token for image + video.
 * Token: AppSettings override (admin) → else REPLICATE_API_TOKEN env.
 * Models: REPLICATE_IMAGE_MODEL / REPLICATE_VIDEO_MODEL (default Seedance 2.5).
 * Never auto-rotates free accounts or invents tokens / mock outputs.
 */
class ReplicateProvider {
  constructor(apiToken = runtime.replicateApiToken || env.replicateApiToken) {
    if (!apiToken) {
      throw new Error('REPLICATE_API_TOKEN is required for the Replicate provider');
    }
    this.name = 'replicate';
    this.client = new Replicate({ auth: apiToken });
  }

  /** Runtime DB/env model ids — refreshed on every call after admin switches. */
  get imageModel() {
    return runtime.imageProvider === 'replicate'
      ? runtime.imageModelId || env.replicateImageModel
      : env.replicateImageModel;
  }

  get videoModel() {
    return runtime.videoProvider === 'replicate'
      ? runtime.videoModelId || env.replicateVideoModel
      : env.replicateVideoModel;
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateImage(input) {
    try {
      const modelInput = validateReplicateModelInput(
        'image',
        {
          prompt: input.prompt,
          input_image: input.inputImageUrl,
          aspect_ratio: input.aspectRatio || 'match_input_image',
          output_format: input.outputFormat || 'png',
          safety_tolerance:
            input.safetyTolerance != null ? Number(input.safetyTolerance) : 2,
          prompt_upsampling: Boolean(input.promptUpsampling),
          ...(input.seed != null ? { seed: Number(input.seed) } : {}),
        },
        this.imageModel
      );

      const model = input.model || this.imageModel;
      const prediction = await this.client.predictions.create({
        model,
        input: modelInput,
      });

      return {
        externalRequestId: prediction.id,
        model,
        provider: this.name,
        status: normalizeStatus(this.name, prediction.status),
        rawStatus: prediction.status,
      };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }

  /**
   * Build Seedance 2.5 official API input (single request, up to 30s + native audio).
   * @param {import('./types').GenerationInput} input
   */
  buildSeedanceInput(input, modelId) {
    const duration =
      input.durationSec != null ? Number(input.durationSec) : input.duration != null
        ? Number(input.duration)
        : 5;
    const hasImage = Boolean(input.inputImageUrl);
    // Official: first/last-frame modes require aspect_ratio=adaptive
    const aspectRatio = hasImage
      ? 'adaptive'
      : input.aspectRatio || input.videoAspectRatio || '16:9';

    const raw = {
      prompt: input.prompt || '',
      duration,
      resolution: input.resolution || '720p',
      aspect_ratio: aspectRatio,
      generate_audio: input.generateAudio != null ? Boolean(input.generateAudio) : true,
      watermark: false,
      output_format: 'mp4',
      reference_images: [],
      reference_videos: [],
      reference_audios: [],
      ...(hasImage ? { image: input.inputImageUrl } : {}),
      ...(input.lastFrameImageUrl ? { last_frame_image: input.lastFrameImageUrl } : {}),
      ...(input.seed != null ? { seed: Number(input.seed) } : {}),
    };

    return validateReplicateModelInput('video', raw, modelId || this.videoModel);
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateVideo(input) {
    try {
      // Prefer sticky job.model when provided (retries); else runtime selection
      const model = input.model || this.videoModel;
      const modelInput = isSeedanceModel(model)
        ? this.buildSeedanceInput(input, model)
        : validateReplicateModelInput(
            'video',
            {
              prompt: input.prompt,
              prompt_optimizer:
                input.promptOptimizer == null ? true : Boolean(input.promptOptimizer),
              ...(input.inputImageUrl ? { first_frame_image: input.inputImageUrl } : {}),
              ...(input.subjectReferenceUrl
                ? { subject_reference: input.subjectReferenceUrl }
                : {}),
            },
            model
          );

      const prediction = await this.client.predictions.create({
        model,
        input: modelInput,
      });

      return {
        externalRequestId: prediction.id,
        model,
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
