'use strict';

const Replicate = require('replicate');
const {
  resolveActiveCredential,
  resolveRouting,
  envModel,
} = require('../config/configResolver');
const { normalizeStatus, normalizeOutputs } = require('./normalize');
const {
  validateReplicateModelInput,
  isSeedanceModel,
  isFluxSchnellModel,
} = require('./schemas/replicate.schemas');
const { mapProviderError } = require('./errors');

/**
 * Replicate adapter — one shared API token for image + video.
 * Token/models: centralized configResolver (Admin → env). Never silent key fallback.
 */
class ReplicateProvider {
  constructor(apiToken) {
    const token = apiToken || resolveActiveCredential('replicate').token;
    if (!token) {
      throw new Error(
        'Replicate API token required (Admin Configuration or REPLICATE_API_TOKEN env).'
      );
    }
    this.name = 'replicate';
    this.client = new Replicate({ auth: token });
  }

  /** Resolved model ids — refreshed after Admin save without restart. */
  get imageModel() {
    const routing = resolveRouting('image');
    if (routing.provider === 'replicate') return routing.modelId;
    return envModel('replicate', 'image');
  }

  get videoModel() {
    const routing = resolveRouting('video');
    if (routing.provider === 'replicate') return routing.modelId;
    return envModel('replicate', 'video');
  }

  /**
   * @param {import('./types').GenerationInput} input
   */
  async generateImage(input) {
    try {
      const model = input.model || this.imageModel;
      const schnell = isFluxSchnellModel(model);
      const requestedAspect = input.aspectRatio || input.videoAspectRatio;
      const modelInput = validateReplicateModelInput(
        'image',
        schnell
          ? {
              prompt: input.prompt,
              aspect_ratio:
                requestedAspect && requestedAspect !== 'match_input_image' ? requestedAspect : '1:1',
              output_format: input.outputFormat || 'png',
              output_quality: 80,
              num_outputs: 1,
              go_fast: true,
              ...(input.seed != null ? { seed: Number(input.seed) } : {}),
            }
          : {
              prompt: input.prompt,
              input_image: input.inputImageUrl,
              aspect_ratio: requestedAspect || 'match_input_image',
              output_format: input.outputFormat || 'png',
              safety_tolerance:
                input.safetyTolerance != null ? Number(input.safetyTolerance) : 2,
              prompt_upsampling: Boolean(input.promptUpsampling),
              ...(input.seed != null ? { seed: Number(input.seed) } : {}),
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

  async cancelJob(externalRequestId) {
    try {
      await this.client.predictions.cancel(externalRequestId);
      return { canceled: true };
    } catch (err) {
      throw mapProviderError(err, 'Replicate');
    }
  }
}

module.exports = { ReplicateProvider };
