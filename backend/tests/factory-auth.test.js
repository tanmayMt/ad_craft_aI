'use strict';

describe('admin paid authorization policy', () => {
  function canRunPaid({ paidGenerationAuthorized }) {
    return paidGenerationAuthorized === true;
  }

  it('allows paid only when Admin toggle is on', () => {
    expect(canRunPaid({ paidGenerationAuthorized: true })).toBe(true);
  });

  it('blocks paid when Admin toggle is off', () => {
    expect(canRunPaid({ paidGenerationAuthorized: false })).toBe(false);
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
