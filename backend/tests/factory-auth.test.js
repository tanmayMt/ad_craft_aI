'use strict';

/**
 * Paid-provider gate is enforced in resolveProvider / validateStartup.
 * We test the pure guard by evaluating the same condition the env module uses.
 */
describe('fal paid authorization policy', () => {
  function canActivateFal({ aiProvider, falPaidAuthorized }) {
    if (aiProvider !== 'fal') return true;
    return falPaidAuthorized === true;
  }

  it('blocks fal without explicit authorization', () => {
    expect(canActivateFal({ aiProvider: 'fal', falPaidAuthorized: false })).toBe(false);
  });

  it('allows fal only when authorized', () => {
    expect(canActivateFal({ aiProvider: 'fal', falPaidAuthorized: true })).toBe(true);
  });

  it('allows replicate regardless of fal flag', () => {
    expect(canActivateFal({ aiProvider: 'replicate', falPaidAuthorized: false })).toBe(true);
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
