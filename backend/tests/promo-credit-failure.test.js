'use strict';

const { mapProviderError } = require('../src/providers/errors');
const { toPublicJob } = require('../src/providers/normalize');

function isSceneSucceeded(scene) {
  return scene.status === 'succeeded' && Boolean(scene.outputUrl || scene.cloudinaryUrl);
}

describe('promo credit failure helpers', () => {
  it('maps insufficient credits without suggesting provider switch', () => {
    const mapped = mapProviderError(
      Object.assign(new Error('Insufficient credit to run this request'), { status: 402 }),
      'replicate'
    );
    expect(mapped.code).toBe('INSUFFICIENT_CREDITS');
    expect(mapped.statusCode).toBe(402);
    expect(mapped.message).toMatch(/not an application daily-limit/i);
    expect(mapped.message).not.toMatch(/switch.*(fal|provider)/i);
  });

  it('treats only succeeded scenes with URLs as skippable', () => {
    expect(
      isSceneSucceeded({ status: 'succeeded', outputUrl: 'https://cdn.example/a.mp4' })
    ).toBe(true);
    expect(isSceneSucceeded({ status: 'succeeded', outputUrl: null, cloudinaryUrl: null })).toBe(
      false
    );
    expect(
      isSceneSucceeded({ status: 'failed', outputUrl: 'https://cdn.example/a.mp4' })
    ).toBe(false);
    expect(isSceneSucceeded({ status: 'pending' })).toBe(false);
  });

  it('exposes retry + downloadable flags on public promo jobs', () => {
    const job = toPublicJob(
      {
        id: 'job1',
        type: 'video',
        status: 'failed',
        prompt: 'promo',
        provider: 'replicate',
        model: 'minimax/video-01',
        videoMode: 'promo',
        durationSec: 15,
        outputUrls: [],
        cloudinaryUrls: [],
        providerRequestCount: 2,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          index: 0,
          status: 'succeeded',
          prompt: 'scene 1',
          outputUrl: 'https://cdn.example/1.mp4',
          cloudinaryUrl: 'https://cdn.example/1.mp4',
          error: null,
        },
        {
          index: 1,
          status: 'failed',
          prompt: 'scene 2',
          outputUrl: null,
          cloudinaryUrl: null,
          error: 'Insufficient replicate API credits.',
        },
      ]
    );

    expect(job.canRetryFailedScenes).toBe(true);
    expect(job.scenes[0].downloadable).toBe(true);
    expect(job.scenes[0].outputUrl).toContain('1.mp4');
    expect(job.scenes[1].downloadable).toBe(false);
    expect(job.scenes[1].error).toMatch(/Insufficient/i);
  });
});
