'use strict';

const {
  applyResolvedSettings,
  resolvePaidAuthorized,
  publicPaidStatus,
  resolveActiveCredential,
  envCredential,
} = require('../src/config/configResolver');

describe('configResolver paid generation', () => {
  it('uses environment when no Admin credential override exists', () => {
    applyResolvedSettings(null);
    const envTok = envCredential('replicate');
    const active = resolveActiveCredential('replicate');
    if (envTok) {
      expect(active.source).toBe('environment');
      expect(active.token).toBe(envTok);
    } else {
      expect(active.source).toBe('none');
    }
  });

  it('single paidGenerationAuthorized flag controls paid auth', () => {
    applyResolvedSettings({
      imageProvider: 'replicate',
      videoProvider: 'replicate',
      activeImageModelId: 'black-forest-labs/flux-kontext-pro',
      activeVideoModelId: 'minimax/video-01',
      paidGenerationAuthorized: true,
      replicateApiToken: null,
      falApiKey: null,
    });
    const paid = resolvePaidAuthorized('replicate');
    expect(paid.authorized).toBe(true);
    expect(publicPaidStatus().paidGenerationAuthorized).toBe(true);
    expect(resolvePaidAuthorized('fal').authorized).toBe(true);
  });

  it('paid off when Admin flag is false', () => {
    applyResolvedSettings({
      imageProvider: 'replicate',
      videoProvider: 'fal',
      activeImageModelId: 'x',
      activeVideoModelId: 'y',
      paidGenerationAuthorized: false,
      replicateApiToken: null,
      falApiKey: null,
    });
    expect(resolvePaidAuthorized('replicate').authorized).toBe(false);
    expect(resolvePaidAuthorized('fal').authorized).toBe(false);
  });
});
