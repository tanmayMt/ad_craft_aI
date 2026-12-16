'use strict';

const {
  validateReplicateModelInput,
  isSeedanceModel,
} = require('../src/providers/schemas/replicate.schemas');
const { mapProviderError } = require('../src/providers/errors');
const { estimateSeedanceCostUsd } = require('../src/config/runtime');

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

  it('accepts FLUX Schnell text-to-image without an input image', () => {
    const parsed = validateReplicateModelInput(
      'image',
      {
        prompt: 'Create a realistic cat image.',
        aspect_ratio: '16:9',
        output_format: 'png',
        output_quality: 80,
        num_outputs: 1,
        go_fast: true,
      },
      'black-forest-labs/flux-schnell'
    );
    expect(parsed.prompt).toMatch(/cat/);
    expect(parsed.aspect_ratio).toBe('16:9');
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

describe('Replicate Seedance 2.5 schema', () => {
  it('detects seedance model ids', () => {
    expect(isSeedanceModel('bytedance/seedance-2.5')).toBe(true);
    expect(isSeedanceModel('minimax/video-01')).toBe(false);
  });

  it('accepts text-to-video with duration 29 and native audio', () => {
    const parsed = validateReplicateModelInput(
      'video',
      {
        prompt: 'Product hero. Voice says: "Try it today." Soft whoosh and light BGM.',
        duration: 29,
        resolution: '720p',
        aspect_ratio: '16:9',
        generate_audio: true,
        watermark: false,
        output_format: 'mp4',
      },
      'bytedance/seedance-2.5'
    );
    expect(parsed.duration).toBe(29);
    expect(parsed.generate_audio).toBe(true);
  });

  it('accepts image-to-video with adaptive aspect ratio', () => {
    const parsed = validateReplicateModelInput(
      'video',
      {
        prompt: 'Slow push-in on product',
        image: 'https://cdn.example.com/product.png',
        duration: 10,
        resolution: '480p',
        aspect_ratio: 'adaptive',
        generate_audio: false,
      },
      'bytedance/seedance-2.5'
    );
    expect(parsed.image).toBeTruthy();
    expect(parsed.aspect_ratio).toBe('adaptive');
  });

  it('rejects duration outside 4–30 (except -1)', () => {
    expect(() =>
      validateReplicateModelInput(
        'video',
        { prompt: 'clip', duration: 3, resolution: '720p', aspect_ratio: '16:9' },
        'bytedance/seedance-2.5'
      )
    ).toThrow(/duration/);
  });

  it('estimates Seedance cost from published $/sec', () => {
    const cost = estimateSeedanceCostUsd({ durationSec: 10, resolution: '720p' });
    expect(cost).toBe(2.312);
  });
});

describe('Replicate MiniMax Video-01 schema (legacy)', () => {
  it('accepts official video input with first frame', () => {
    const parsed = validateReplicateModelInput(
      'video',
      {
        prompt: 'Slow camera push-in',
        first_frame_image: 'https://cdn.example.com/product.png',
        prompt_optimizer: true,
      },
      'minimax/video-01'
    );
    expect(parsed.first_frame_image).toBeTruthy();
  });

  it('allows text-to-video without first_frame_image', () => {
    const parsed = validateReplicateModelInput(
      'video',
      {
        prompt: 'cinematic product commercial',
        prompt_optimizer: true,
      },
      'minimax/video-01'
    );
    expect(parsed.prompt).toBeTruthy();
    expect(parsed.first_frame_image).toBeUndefined();
  });
});

describe('promo scene planner', () => {
  const { planScenes, estimatePromoUsage } = require('../src/services/scenePlanner.service');

  it('plans enough scenes for 29s', () => {
    const plan = planScenes({ prompt: 'Launch promo with push-in and logo', durationSec: 29 });
    expect(plan.sceneCount).toBe(5);
  });

  it('estimates provider requests separately from user videos', () => {
    const est = estimatePromoUsage({
      durationSec: 15,
      enableVoiceover: true,
      enableMusic: true,
    });
    expect(est.sceneCount).toBe(3);
    expect(est.providerRequests).toBe(5);
    expect(est.completedUserVideos).toBe(1);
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
