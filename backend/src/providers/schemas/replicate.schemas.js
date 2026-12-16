'use strict';

const { z } = require('zod');
const { env } = require('../../config/env');

/**
 * Official input schemas for configured Replicate models.
 * Sources:
 * - https://replicate.com/black-forest-labs/flux-kontext-pro/api
 * - https://replicate.com/bytedance/seedance-2.5/api
 * - https://replicate.com/minimax/video-01/api (legacy)
 */

const FLUX_ASPECT_RATIOS = [
  'match_input_image',
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '4:5',
  '5:4',
  '21:9',
  '9:21',
  '2:1',
  '1:2',
];

/** Official Seedance 2.5 enums (Replicate API schema). */
const SEEDANCE_RESOLUTIONS = ['480p', '720p', '4k'];
const SEEDANCE_ASPECT_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'];
const SEEDANCE_DURATIONS = Array.from({ length: 27 }, (_, i) => i + 4); // 4..30

/** black-forest-labs/flux-kontext-pro */
const fluxKontextProInputSchema = z
  .object({
    prompt: z.string().min(1).max(5000),
    input_image: z.string().url(),
    aspect_ratio: z.enum(FLUX_ASPECT_RATIOS).default('match_input_image'),
    output_format: z.enum(['jpg', 'png', 'webp']).default('png'),
    safety_tolerance: z.number().int().min(0).max(2).default(2),
    prompt_upsampling: z.boolean().default(false),
    seed: z.number().int().optional(),
  })
  .strict();

/**
 * bytedance/seedance-2.5 — single-pass text/image-to-video with native audio.
 * https://replicate.com/bytedance/seedance-2.5/api
 */
const seedance25InputSchema = z
  .object({
    prompt: z.string().max(8000).optional().default(''),
    image: z.string().url().optional(),
    last_frame_image: z.string().url().optional(),
    reference_images: z.array(z.string().url()).max(30).optional().default([]),
    reference_videos: z.array(z.string().url()).max(10).optional().default([]),
    reference_audios: z.array(z.string().url()).max(10).optional().default([]),
    duration: z
      .number()
      .int()
      .refine((d) => d === -1 || (d >= 4 && d <= 30), {
        message: 'duration must be -1 or an integer from 4 to 30',
      })
      .default(5),
    resolution: z.enum(SEEDANCE_RESOLUTIONS).default('720p'),
    aspect_ratio: z.enum(SEEDANCE_ASPECT_RATIOS).default('16:9'),
    generate_audio: z.boolean().default(true),
    watermark: z.boolean().default(false),
    output_format: z.enum(['mp4']).default('mp4'),
    seed: z.number().int().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasPrompt = Boolean(String(val.prompt || '').trim());
    const hasImage = Boolean(val.image);
    const hasRefs = (val.reference_images || []).length > 0;
    if (!hasPrompt && !hasImage && !hasRefs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'prompt or image (or reference_images) is required',
        path: ['prompt'],
      });
    }
    if (val.last_frame_image && !val.image) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'last_frame_image requires image (first frame)',
        path: ['last_frame_image'],
      });
    }
  });

/** Legacy minimax/video-01 — kept when REPLICATE_VIDEO_MODEL points at MiniMax */
const minimaxVideo01InputSchema = z
  .object({
    prompt: z.string().min(1).max(2000),
    first_frame_image: z.string().url().optional(),
    subject_reference: z.string().url().optional(),
    prompt_optimizer: z.boolean().default(true),
  })
  .strict();

function formatZodError(err) {
  return err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
}

function isSeedanceModel(modelId) {
  return /seedance/i.test(String(modelId || ''));
}

function isMinimaxVideoModel(modelId) {
  return /minimax\/video-01/i.test(String(modelId || ''));
}

function isFluxSchnellModel(modelId) {
  return /flux-schnell/i.test(String(modelId || ''));
}

const FLUX_SCHNELL_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '9:21'];

/** black-forest-labs/flux-schnell — official text-to-image schema */
const fluxSchnellInputSchema = z
  .object({
    prompt: z.string().min(1).max(5000),
    aspect_ratio: z.enum(FLUX_SCHNELL_ASPECT_RATIOS).default('1:1'),
    output_format: z.enum(['webp', 'jpg', 'png']).default('png'),
    output_quality: z.number().int().min(0).max(100).default(80),
    num_outputs: z.number().int().min(1).max(4).default(1),
    go_fast: z.boolean().default(true),
    seed: z.number().int().optional(),
  })
  .strict();

/**
 * @param {'image' | 'video'} kind
 * @param {Record<string, unknown>} input
 * @param {string} [modelId]
 */
function validateReplicateModelInput(kind, input, modelId) {
  const videoModel = modelId || env.replicateVideoModel;
  let schema;
  if (kind === 'image') {
    schema = isFluxSchnellModel(modelId) ? fluxSchnellInputSchema : fluxKontextProInputSchema;
  } else if (isSeedanceModel(videoModel)) {
    schema = seedance25InputSchema;
  } else {
    schema = minimaxVideo01InputSchema;
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const message = `Invalid ${kind} model input: ${formatZodError(parsed.error)}`;
    const error = new Error(message);
    error.code = 'MODEL_SCHEMA_INVALID';
    error.statusCode = 400;
    throw error;
  }
  return parsed.data;
}

module.exports = {
  FLUX_ASPECT_RATIOS,
  SEEDANCE_RESOLUTIONS,
  SEEDANCE_ASPECT_RATIOS,
  SEEDANCE_DURATIONS,
  fluxKontextProInputSchema,
  fluxSchnellInputSchema,
  seedance25InputSchema,
  minimaxVideo01InputSchema,
  validateReplicateModelInput,
  isSeedanceModel,
  isMinimaxVideoModel,
  isFluxSchnellModel,
};
