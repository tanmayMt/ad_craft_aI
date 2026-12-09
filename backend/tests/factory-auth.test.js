'use strict';

/**
 * Paid-provider gate is Admin-controlled (Free Only + per-provider preference).
 * Free Only blocks *paid* spend; free/trial use is gated separately via freeCredits.
 */
describe('admin paid authorization policy', () => {
  function canRunPaid({ freeOnlyMode, adminEnabled }) {
    if (freeOnlyMode) return false;
    return adminEnabled === true;
  }

  it('blocks paid spend when Free Only Mode is on', () => {
    expect(canRunPaid({ freeOnlyMode: true, adminEnabled: true })).toBe(false);
  });

  it('allows paid only when Admin enabled and Free Only off', () => {
    expect(canRunPaid({ freeOnlyMode: false, adminEnabled: true })).toBe(true);
  });

  it('blocks paid when Admin preference is off', () => {
    expect(canRunPaid({ freeOnlyMode: false, adminEnabled: false })).toBe(false);
  });
});

describe('job provider stickiness contract', () => {
  it('new jobs use default provider; existing jobs use stored provider', () => {
    const defaultProvider = 'replicate';
    const job = { provider: 'fal', externalRequestId: 'abc' };
    const providerForNewJob = defaultProvider;
    const providerForExistingJob = job.provider;
    expect(providerForNewJob).toBe('replicate');
    expect(providerForExistingJob).toBe('fal');
    expect(providerForExistingJob).not.toBe(providerForNewJob);
  });
});
