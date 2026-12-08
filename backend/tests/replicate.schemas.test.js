'use strict';

const {
  validateReplicateModelInput,
} = require('../src/providers/schemas/replicate.schemas');
const { mapProviderError } = require('../src/providers/errors');

describe('Replicate FLUX Kontext Pro schema', () => {
  it('accepts official image edit input', () => {
    const parsed = validateReplicateModelInput('image', {
      prompt: 'Place on marble counter',
      input_image: 'https://cdn.example.com/product.png',
      aspect_ratio: 'match_input_image',
      output_format: 'png',
      safety_tolerance: 2,
    });
    expect(parsed.prompt).toBe('Place on marble counter');
    expect(parsed.input_image).toContain('https://');
  });

  it('rejects missing product image', () => {
    expect(() =>
      validateReplicateModelInput('image', {
        prompt: 'edit me',
      })
    ).toThrow(/Invalid image model input/);
  });

  it('rejects safety_tolerance above 2 with input image workflow', () => {
    expect(() =>
      validateReplicateModelInput('image', {
        prompt: 'edit me',
        input_image: 'https://cdn.example.com/product.png',
        safety_tolerance: 5,
      })
    ).toThrow(/Invalid image model input/);
  });
});

describe('Replicate MiniMax Video-01 schema', () => {
  it('accepts official video input with first frame', () => {
    const parsed = validateReplicateModelInput('video', {
      prompt: 'Slow camera push-in',
      first_frame_image: 'https://cdn.example.com/product.png',
      prompt_optimizer: true,
    });
    expect(parsed.first_frame_image).toBeTruthy();
  });

  it('requires first_frame_image for product videos', () => {
    expect(() =>
      validateReplicateModelInput('video', {
        prompt: 'animate',
      })
    ).toThrow(/first_frame_image/);
  });
});

describe('credit error mapping', () => {
  it('maps insufficient credits to 402', () => {
    const mapped = mapProviderError(
      Object.assign(new Error('Insufficient credit to run this request'), { status: 402 }),
      'Replicate'
    );
    expect(mapped.statusCode).toBe(402);
    expect(mapped.code).toBe('INSUFFICIENT_CREDITS');
  });
});
