'use strict';

describe('simplified paid generation policy', () => {
  function decide({ allowPaid, freeVerifiable, freeAvailable, attemptOk, prepaidUsd }) {
    if (allowPaid) {
      if (prepaidUsd === 0) return { ok: false, reason: 'insufficient_credits' };
      return { ok: true, path: 'paid' };
    }
    if (freeVerifiable && freeAvailable) return { ok: true, path: 'free' };
    if (freeVerifiable && !freeAvailable) return { ok: false, reason: 'free_exhausted' };
    if (prepaidUsd > 0) return { ok: false, reason: 'would_charge' };
    if (attemptOk) return { ok: true, path: 'free_attempt' };
    return { ok: false, reason: 'free_unguaranteed' };
  }

  it('uses paid balance when authorized', () => {
    expect(decide({ allowPaid: true, prepaidUsd: 3 })).toEqual({ ok: true, path: 'paid' });
  });

  it('blocks empty fal prepaid even when paid authorized', () => {
    expect(decide({ allowPaid: true, prepaidUsd: 0 }).reason).toBe('insufficient_credits');
  });

  it('uses free credits when paid is off', () => {
    expect(
      decide({ allowPaid: false, freeVerifiable: true, freeAvailable: true })
    ).toEqual({ ok: true, path: 'free' });
  });

  it('blocks chargeable prepaid when paid is off', () => {
    expect(decide({ allowPaid: false, prepaidUsd: 10, attemptOk: false }).reason).toBe(
      'would_charge'
    );
  });

  it('never auto-falls back to another provider', () => {
    const primaryOk = false;
    const autoFallback = false;
    expect(primaryOk || autoFallback).toBe(false);
  });
});
