'use strict';

/**
 * Free Only Mode credit policy (unit-level contract).
 * Never invent balances; prepaid ≠ free trial; unverifiable Replicate may attempt.
 */

describe('Free Only Mode credit policy', () => {
  function decideFreeOnlyGate({
    modelUnpaid,
    freeVerifiable,
    freeAvailable,
    attemptAllowedWhenUnverified,
    prepaidUsd,
  }) {
    if (modelUnpaid) return { allowed: true, reason: 'model_marked_unpaid' };
    if (freeVerifiable && freeAvailable) return { allowed: true, reason: 'free_credits_verified' };
    if (freeVerifiable && !freeAvailable) return { allowed: false, code: 'FREE_CREDITS_EXHAUSTED' };
    if (attemptAllowedWhenUnverified) return { allowed: true, reason: 'free_only_attempt_allowed' };
    if (prepaidUsd != null && prepaidUsd > 0) {
      return { allowed: false, code: 'FREE_ONLY_PREPAID_BLOCKED' };
    }
    return { allowed: false, code: 'FREE_CREDITS_UNVERIFIED' };
  }

  it('allows unpaid catalog models without credit verification', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: true,
        freeVerifiable: false,
        freeAvailable: false,
        attemptAllowedWhenUnverified: false,
      })
    ).toEqual({ allowed: true, reason: 'model_marked_unpaid' });
  });

  it('allows when free/trial credits are verified and available', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: false,
        freeVerifiable: true,
        freeAvailable: true,
        attemptAllowedWhenUnverified: false,
      })
    ).toEqual({ allowed: true, reason: 'free_credits_verified' });
  });

  it('blocks when free credits are exhausted', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: false,
        freeVerifiable: true,
        freeAvailable: false,
        attemptAllowedWhenUnverified: false,
      })
    ).toEqual({ allowed: false, code: 'FREE_CREDITS_EXHAUSTED' });
  });

  it('allows Replicate Free Only attempts when balance is unavailable via API', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: false,
        freeVerifiable: false,
        freeAvailable: false,
        attemptAllowedWhenUnverified: true,
      })
    ).toEqual({ allowed: true, reason: 'free_only_attempt_allowed' });
  });

  it('blocks fal when prepaid balance would be charged', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: false,
        freeVerifiable: false,
        freeAvailable: false,
        attemptAllowedWhenUnverified: false,
        prepaidUsd: 12.5,
      })
    ).toEqual({ allowed: false, code: 'FREE_ONLY_PREPAID_BLOCKED' });
  });

  it('allows fal Free Only attempt when prepaid is empty / unverified attempt ok', () => {
    expect(
      decideFreeOnlyGate({
        modelUnpaid: false,
        freeVerifiable: false,
        freeAvailable: false,
        attemptAllowedWhenUnverified: true,
        prepaidUsd: 0,
      })
    ).toEqual({ allowed: true, reason: 'free_only_attempt_allowed' });
  });
});
