'use strict';

const { mediaFromInteraction, mediaFromPart } = require('../src/providers/gemini.provider');
const { mapProviderError } = require('../src/providers/errors');

describe('Gemini media extraction', () => {
  it('reads inline interaction image bytes', () => {
    const media = mediaFromInteraction(
      {
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'image', mime_type: 'image/png', data: 'abc123' }],
          },
        ],
      },
      'image'
    );
    expect(media.data).toBe('abc123');
    expect(media.mimeType).toBe('image/png');
  });

  it('reads generateContent inlineData image bytes', () => {
    const media = mediaFromPart(
      { inlineData: { mimeType: 'image/jpeg', data: 'jpeg-bytes' } },
      'image'
    );
    expect(media.data).toBe('jpeg-bytes');
    expect(media.mimeType).toBe('image/jpeg');
  });

  it('keeps a Google image URI when bytes are not inline', () => {
    const media = mediaFromInteraction(
      {
        output_image: {
          type: 'image',
          mime_type: 'image/png',
          uri: 'https://generativelanguage.googleapis.com/v1beta/files/demo',
        },
      },
      'image'
    );
    expect(media.data).toBeNull();
    expect(media.uri).toContain('generativelanguage.googleapis.com');
  });
});

describe('Gemini quota errors', () => {
  it('explains a Free Tier image quota of zero', () => {
    const err = mapProviderError(
      {
        status: 429,
        message:
          '429 Rate limit exceeded for model gemini-3.1-flash-lite-image (limit: 0 requests per day on Free Tier). Please upgrade your tier at https://aistudio.google.com/rate-limit.',
      },
      'gemini'
    );
    expect(err.code).toBe('PROVIDER_RATE_LIMIT');
    expect(err.message).toMatch(/Free Tier/);
    expect(err.message).toMatch(/Enable billing/);
    expect(err.message).toMatch(/No mock output was generated/);
  });
});
