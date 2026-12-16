'use strict';

const {
  validateModelIdFormat,
  sanitizeCapabilities,
  findVerified,
} = require('../src/providers/modelCatalog');
const { isSeedanceModel } = require('../src/providers/schemas/replicate.schemas');

describe('verified model catalog', () => {
  it('validates replicate and fal model id formats', () => {
    expect(validateModelIdFormat('replicate', 'bytedance/seedance-2.5').ok).toBe(true);
    expect(validateModelIdFormat('fal', 'fal-ai/nano-banana/edit').ok).toBe(true);
    expect(validateModelIdFormat('replicate', 'not-a-model').ok).toBe(false);
  });

  it('documents Seedance audio and 29s; MiniMax does not claim them natively', () => {
    const seedance = findVerified('replicate', 'bytedance/seedance-2.5');
    const minimax = findVerified('replicate', 'minimax/video-01');
    expect(seedance.capabilities.audio).toBe(true);
    expect(seedance.capabilities.maxDurationSec).toBe(30);
    expect(seedance.capabilities.durations).toContain(29);
    expect(minimax.capabilities.audio).toBe(false);
    expect(minimax.capabilities.nativeClipSec).toBe(6);
    expect(isSeedanceModel(seedance.modelId)).toBe(true);
  });

  it('does not invent free usage for custom models', () => {
    const caps = sanitizeCapabilities('replicate', 'acme/custom-video', 'video', {
      audio: true,
      maxDurationSec: 29,
      free: true,
    });
    expect(caps.free).toBe(false);
    expect(caps.maxDurationSec).toBeLessThanOrEqual(30);
  });
});
