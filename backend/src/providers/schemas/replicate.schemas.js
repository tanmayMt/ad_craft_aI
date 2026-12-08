'use strict';

const { z } = require('zod');

/**
 * Official input schemas for configured Replicate models.
 * Sources:
 * - https://replicate.com/black-forest-labs/flux-kontext-pro/api
 * - https://replicate.com/minimax/video-01/api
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

/** black-forest-labs/flux-kontext-pro */
const fluxKontextProInputSchema = z
  .object({
    prompt: z.string().min(1).max(5000),
    input_image: z.string().url(),
    aspect_ratio: z.enum(FLUX_ASPECT_RATIOS).default('match_input_image'),
    output_format: z.enum(['jpg', 'png', 'webp']).default('png'),
    // Max 2 when input images are used (official constraint)
    safety_tolerance: z.number().int().min(0).max(2).default(2),
    prompt_upsampling: z.boolean().default(false),
    seed: z.number().int().optional(),
  })
  .strict();

/** minimax/video-01 */
const minimaxVideo01InputSchema = z
  .object({
    prompt: z.string().min(1).max(2000),
    first_frame_image: z.string().url().optional(),
    subject_reference: z.string().url().optional(),
    prompt_optimizer: z.boolean().default(true),
  })
  .strict()
  .superRefine((val, ctx) => {
    // Product workflow requires a first-frame product image
    if (!val.first_frame_image) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'first_frame_image is required for product video generation',
        path: ['first_frame_image'],
      });
    }
  });

function formatZodError(err) {
  return err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
}

/**
 * @param {'image' | 'video'} kind
 * @param {Record<string, unknown>} input
 */
function validateReplicateModelInput(kind, input) {
  const schema = kind === 'image' ? fluxKontextProInputSchema : minimaxVideo01InputSchema;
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
  fluxKontextProInputSchema,
  minimaxVideo01InputSchema,
  validateReplicateModelInput,
};
