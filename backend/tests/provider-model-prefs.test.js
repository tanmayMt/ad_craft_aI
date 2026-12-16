'use strict';

const {
  modelBelongsToProvider,
  defaultModelId,
} = require('../src/providers/modelCatalog');

describe('per-provider model isolation', () => {
  it('never treats Replicate IDs as fal models', () => {
    expect(modelBelongsToProvider('fal', 'bytedance/seedance-2.5')).toBe(false);
    expect(modelBelongsToProvider('fal', 'black-forest-labs/flux-kontext-pro')).toBe(false);
    expect(modelBelongsToProvider('fal', 'minimax/video-01')).toBe(false);
    expect(modelBelongsToProvider('fal', 'fal-ai/nano-banana/edit')).toBe(true);
    expect(
      modelBelongsToProvider('fal', 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video')
    ).toBe(true);
  });

  it('never treats fal IDs as Replicate models', () => {
    expect(modelBelongsToProvider('replicate', 'fal-ai/nano-banana/edit')).toBe(false);
    expect(modelBelongsToProvider('replicate', 'bytedance/seedance-2.5')).toBe(true);
    expect(
      modelBelongsToProvider('replicate', 'black-forest-labs/flux-kontext-pro')
    ).toBe(true);
  });

  it('provides verified defaults per provider', () => {
    expect(defaultModelId('replicate', 'image')).toBe('black-forest-labs/flux-kontext-pro');
    expect(defaultModelId('replicate', 'video')).toBe('bytedance/seedance-2.5');
    expect(defaultModelId('fal', 'image')).toBe('fal-ai/nano-banana/edit');
    expect(defaultModelId('fal', 'video')).toBe(
      'fal-ai/kling-video/v2.5-turbo/pro/image-to-video'
    );
  });
});
