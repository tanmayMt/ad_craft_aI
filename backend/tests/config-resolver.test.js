'use strict';

const {
  applyResolvedSettings,
  resolveActiveCredential,
  resolvePaidAuthorized,
  resolveRouting,
  resolveCredentialFromRow,
  computeEffectivePaid,
} = require('../src/config/configResolver');

describe('configResolver Admin vs environment priority', () => {
  it('uses environment when no Admin credential override exists', () => {
    const r = resolveCredentialFromRow('replicate', null);
    expect(r.adminOverride).toBe(false);
    expect(['environment', 'none']).toContain(r.source);
  });

  it('does not fall back to env when Admin override exists but decrypt fails', () => {
    const r = resolveCredentialFromRow('replicate', 'v1:AAAA:BBBB:CCCC');
    expect(r.adminOverride).toBe(true);
    expect(r.source).toBe('admin');
    expect(r.token).toBe('');
    expect(r.decryptError).toBeTruthy();
  });

  it('effective paid ignores env and uses Admin + Free Only only', () => {
    expect(computeEffectivePaid(true, false)).toBe(true);
    expect(computeEffectivePaid(false, false)).toBe(false);
    expect(computeEffectivePaid(true, true)).toBe(false);
  });

  it('Free Only Mode blocks paid even when Admin enabled', () => {
    applyResolvedSettings({
      imageProvider: 'replicate',
      videoProvider: 'replicate',
      activeImageModelId: 'black-forest-labs/flux-kontext-pro',
      activeVideoModelId: 'bytedance/seedance-2.5',
      replicateApiToken: null,
      falApiKey: null,
      replicatePaidAuthorized: true,
      falPaidAuthorized: true,
      freeOnlyMode: true,
    });
    const rep = resolvePaidAuthorized('replicate');
    expect(rep.adminEnabled).toBe(true);
    expect(rep.freeOnlyMode).toBe(true);
    expect(rep.authorized).toBe(false);
  });

  it('Admin paid preference alone controls effective when Free Only is off', () => {
    applyResolvedSettings({
      imageProvider: 'replicate',
      videoProvider: 'fal',
      activeImageModelId: 'black-forest-labs/flux-kontext-pro',
      activeVideoModelId: 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
      replicateApiToken: null,
      falApiKey: null,
      replicatePaidAuthorized: true,
      falPaidAuthorized: false,
      freeOnlyMode: false,
    });
    expect(resolvePaidAuthorized('replicate').authorized).toBe(true);
    expect(resolvePaidAuthorized('fal').authorized).toBe(false);
    expect(resolvePaidAuthorized('fal').adminEnabled).toBe(false);

    const video = resolveRouting('video');
    expect(video.provider).toBe('fal');
    expect(video.modelId).toContain('fal-ai/');
  });

  it('exposes credential source labels for Admin UI', () => {
    applyResolvedSettings({
      imageProvider: 'replicate',
      videoProvider: 'replicate',
      activeImageModelId: null,
      activeVideoModelId: null,
      replicateApiToken: null,
      falApiKey: null,
      replicatePaidAuthorized: false,
      falPaidAuthorized: false,
      freeOnlyMode: false,
    });
    const cred = resolveActiveCredential('replicate');
    expect(cred.sourceLabel).toMatch(/Environment Default|Not set|Admin Configuration/);
  });
});
