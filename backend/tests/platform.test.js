'use strict';

const crypto = require('crypto');
const { detectIntentHeuristic, parseGeminiIntent } = require('../src/services/intent.service');
const { lowestRevenuePerCredit, estimateMargin } = require('../src/services/profit.service');
const { verifyCheckoutSignature, verifyWebhookSignature } = require('../src/services/payments.service');

describe('intent detection', () => {
  it('routes image prompts to image generation', () => {
    const intent = detectIntentHeuristic({ prompt: 'Create a realistic cat image.' });
    expect(intent.capability).toBe('image_generation');
  });

  it('routes code prompts to code generation', () => {
    const intent = detectIntentHeuristic({ prompt: 'Write JavaScript code for a debounce helper.' });
    expect(intent.capability).toBe('code');
  });

  it('routes uploaded PDFs to document analysis', () => {
    const intent = detectIntentHeuristic({ prompt: 'Explain this PDF', hasDocument: true });
    expect(intent.capability).toBe('document');
  });

  it('routes background removal and upscale prompts', () => {
    expect(detectIntentHeuristic({ prompt: 'Remove background from this photo' }).capability).toBe(
      'background_removal'
    );
    expect(detectIntentHeuristic({ prompt: 'Upscale this product image' }).capability).toBe('upscale');
  });

  it('parses Gemini capability tokens', () => {
    expect(parseGeminiIntent('IMAGE_GENERATION')).toBe('image_generation');
    expect(parseGeminiIntent('VIDEO_AUDIO')).toBe('video_audio');
  });
});

describe('profit protection', () => {
  it('uses the lowest enabled plan revenue per credit', () => {
    const revenue = lowestRevenuePerCredit([
      { active: true, credits: 50, priceMinor: 4900 },
      { active: true, credits: 220, priceMinor: 19900 },
      { active: false, credits: 10, priceMinor: 100 },
    ]);
    expect(revenue).toBeCloseTo(0.9045, 3);
  });

  it('does not claim a margin when no paid plan is enabled', () => {
    const estimate = estimateMargin({
      providerUsd: 0.04,
      creditCost: 2,
      revenuePerCreditInr: null,
      usdInrRate: 85,
      paymentFeeBps: 200,
      taxBps: 1800,
    });
    expect(estimate.ok).toBe(false);
  });
});

describe('payment signatures', () => {
  const originalSecret = process.env.RAZORPAY_KEY_SECRET;
  const originalWebhook = process.env.RAZORPAY_WEBHOOK_SECRET;

  beforeAll(() => {
    process.env.RAZORPAY_KEY_SECRET = 'test_secret';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test';
    // env module is already loaded; signature helpers read env at call time via require cache.
  });

  afterAll(() => {
    process.env.RAZORPAY_KEY_SECRET = originalSecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhook;
  });

  it('accepts a matching checkout HMAC and rejects a mismatch', () => {
    const { env } = require('../src/config/env');
    env.razorpayKeySecret = 'test_secret';
    const orderId = 'order_123';
    const paymentId = 'pay_123';
    const signature = crypto.createHmac('sha256', 'test_secret').update(`${orderId}|${paymentId}`).digest('hex');
    expect(verifyCheckoutSignature({ orderId, paymentId, signature })).toBe(true);
    expect(verifyCheckoutSignature({ orderId, paymentId, signature: 'nope' })).toBe(false);
  });

  it('verifies webhook signatures against the raw body', () => {
    const { env } = require('../src/config/env');
    env.razorpayWebhookSecret = 'whsec_test';
    const raw = '{"event":"payment.captured"}';
    const signature = crypto.createHmac('sha256', 'whsec_test').update(raw).digest('hex');
    expect(verifyWebhookSignature(raw, signature)).toBe(true);
    expect(verifyWebhookSignature(raw, 'bad')).toBe(false);
  });
});
