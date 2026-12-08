'use strict';

const { normalizeStatus, normalizeOutputs } = require('../src/providers/normalize');
const { PROVIDER_MODELS } = require('../src/providers/types');

describe('normalizeStatus', () => {
  it('maps replicate statuses', () => {
    expect(normalizeStatus('replicate', 'starting')).toBe('queued');
    expect(normalizeStatus('replicate', 'processing')).toBe('processing');
    expect(normalizeStatus('replicate', 'succeeded')).toBe('succeeded');
    expect(normalizeStatus('replicate', 'failed')).toBe('failed');
  });

  it('maps fal statuses', () => {
    expect(normalizeStatus('fal', 'IN_QUEUE')).toBe('queued');
    expect(normalizeStatus('fal', 'IN_PROGRESS')).toBe('processing');
    expect(normalizeStatus('fal', 'COMPLETED')).toBe('succeeded');
    expect(normalizeStatus('fal', 'FAILED')).toBe('failed');
  });
});

describe('normalizeOutputs', () => {
  it('extracts string urls', () => {
    const out = normalizeOutputs('https://cdn.example/a.png', 'image');
    expect(out).toHaveLength(1);
    expect(out[0].url).toBe('https://cdn.example/a.png');
    expect(out[0].mediaType).toBe('image');
  });

  it('extracts fal image arrays', () => {
    const out = normalizeOutputs(
      { images: [{ url: 'https://cdn.example/b.png', content_type: 'image/png' }] },
      'image'
    );
    expect(out[0].url).toBe('https://cdn.example/b.png');
  });

  it('extracts fal video object', () => {
    const out = normalizeOutputs({ video: { url: 'https://cdn.example/c.mp4' } }, 'video');
    expect(out[0].mediaType).toBe('video');
  });
});

describe('PROVIDER_MODELS defaults', () => {
  it('defines required Replicate and fal models', () => {
    expect(PROVIDER_MODELS.replicate.image).toBe('black-forest-labs/flux-kontext-pro');
    expect(PROVIDER_MODELS.replicate.video).toBe('bytedance/seedance-2.5');
    expect(PROVIDER_MODELS.fal.image).toContain('nano-banana/edit');
    expect(PROVIDER_MODELS.fal.video).toContain('kling-video/v2.5-turbo/pro');
  });
});
