'use strict';

const {
  dailyKeyInTimezone,
  monthlyKeyInTimezone,
} = require('../src/utils/timezone');
const { mapProviderError } = require('../src/providers/errors');

describe('timezone period keys', () => {
  it('formats daily key as YYYY-MM-DD', () => {
    const key = dailyKeyInTimezone('UTC', new Date('2026-06-15T12:00:00Z'));
    expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('formats monthly key as YYYY-MM', () => {
    const key = monthlyKeyInTimezone('UTC', new Date('2026-06-15T12:00:00Z'));
    expect(key).toBe('2026-06');
  });
});

describe('error taxonomy', () => {
  it('keeps provider credits distinct from app limits', () => {
    const credits = mapProviderError(
      Object.assign(new Error('Insufficient credit'), { status: 402 }),
      'Replicate'
    );
    expect(credits.code).toBe('INSUFFICIENT_CREDITS');
    expect(credits.message).toMatch(/not an application daily-limit/i);
  });

  it('keeps provider rate limits distinct', () => {
    const rl = mapProviderError(
      Object.assign(new Error('Rate limit exceeded'), { status: 429 }),
      'Replicate'
    );
    expect(rl.code).toBe('PROVIDER_RATE_LIMIT');
    expect(rl.message).toMatch(/separate from application/i);
  });
});
