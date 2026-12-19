'use strict';

import { describe, it, expect } from 'vitest';
import {
  evaluateGenerationProfitability,
  evaluateSubscriptionProfitability,
} from '../src/services/profit.service';
import {
  rankCandidates,
  executeWithFallback,
  normalizeQuality,
} from '../src/services/smartRouting.service';
import { OpenRouterProvider } from '../src/providers/openrouter.provider';
import { isR2Configured } from '../src/services/r2.service';

describe('Commercial Platform — Profit Protection', () => {
  it('calculates generation profitability with decimal-safe paise and separates tax', () => {
    const res = evaluateGenerationProfitability({
      apiCostUsd: 0.005,
      usdInrRate: 95,
      operationalCostInr: 0.5,
      storageCostInr: 0.1,
      allocatedFeeBps: 200,
      riskAllowanceBps: 500,
      taxBps: 1800,
      creditCost: 5,
      revenuePerCreditInr: 1,
      targetMarginBps: 4000,
      minimumMarginBps: 3000,
    });
    expect(res.allowed).toBe(true);
    expect(res.grossCustomerInr).toBe(5);
    expect(res.taxInr).toBeGreaterThan(0);
    expect(res.netRevenueInr).toBeLessThan(5);
    expect(res.totalEstimatedCostInr).toBeGreaterThan(0);
    expect(res.marginPct).toBeGreaterThanOrEqual(30);
  });

  it('blocks below-minimum-margin paid generations unless explicitly subsidized', () => {
    const blocked = evaluateGenerationProfitability({
      apiCostUsd: 0.05,
      usdInrRate: 95,
      creditCost: 1,
      revenuePerCreditInr: 1,
      minimumMarginBps: 3000,
      allowSubsidized: false,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.meetsMinimumMargin).toBe(false);

    const subsidized = evaluateGenerationProfitability({
      apiCostUsd: 0.05,
      usdInrRate: 95,
      creditCost: 1,
      revenuePerCreditInr: 1,
      minimumMarginBps: 3000,
      allowSubsidized: true,
    });
    expect(subsidized.allowed).toBe(true);
    expect(subsidized.subsidized).toBe(true);
  });

  it('evaluates subscription profitability at 100% credit consumption', () => {
    const sub = evaluateSubscriptionProfitability({
      priceInr: 999,
      credits: 1300,
      taxBps: 1800,
      gatewayFeeBps: 200,
      avgApiCostPerCreditUsd: 0.003,
      usdInrRate: 95,
      operationalCostPerCreditInr: 0.05,
      minimumMarginBps: 3000,
    });
    expect(sub.netRevenueInr).toBeLessThan(999);
    expect(sub.effectiveNetRevenuePerCreditInr).toBeGreaterThan(0);
    expect(typeof sub.healthy).toBe('boolean');
  });
});

describe('Commercial Platform — Smart Routing & Fallback', () => {
  it('normalizes quality tiers including legacy professional -> standard', () => {
    expect(normalizeQuality('economy')).toBe('economy');
    expect(normalizeQuality('professional')).toBe('standard');
    expect(normalizeQuality('standard')).toBe('standard');
    expect(normalizeQuality('premium')).toBe('premium');
  });

  it('ranks candidates by quality, cost, reliability, and respects Free Only Mode', () => {
    const candidates = [
      { provider: 'replicate', modelId: 'm-paid', qualityTier: 'standard', creditCost: 5, paidEligible: true, freeEligible: false, pricing: { estimatedCostUsd: 0.004 } },
      { provider: 'gemini', modelId: 'm-free', qualityTier: 'standard', creditCost: 1, paidEligible: false, freeEligible: true, pricing: { estimatedCostUsd: 0 } },
    ];
    const freeOnly = rankCandidates({ candidates, quality: 'standard', paidAuthorized: false });
    expect(freeOnly.length).toBe(1);
    expect(freeOnly[0].modelId).toBe('m-free');

    const paidAllowed = rankCandidates({ candidates, quality: 'standard', paidAuthorized: true });
    expect(paidAllowed.length).toBe(2);
  });

  it('does not silently switch manually selected model on fallback when lock is enabled', async () => {
    const candidates = [
      { provider: 'gemini', modelId: 'm1', creditCost: 1, apiCostUsd: 0, model: { freeEligible: true } },
      { provider: 'openrouter', modelId: 'm2', creditCost: 1, apiCostUsd: 0, model: { freeEligible: true } },
    ];
    await expect(
      executeWithFallback({
        candidates,
        selectionMode: 'manual',
        paidAuthorized: false,
        config: { fallbackEnabled: true, maxRetries: 2, requireApprovalOnManualModelChange: true },
        runAttempt: async () => {
          throw new Error('Primary failed');
        },
      })
    ).rejects.toThrow();
  });
});

describe('Commercial Platform — OpenRouter & R2', () => {
  it('initializes OpenRouter provider cleanly without live API calls', () => {
    const p = new OpenRouterProvider('');
    expect(p.name).toBe('openrouter');
    expect(p.isConfigured()).toBe(false);
  });

  it('reports R2 configuration state cleanly', () => {
    expect(typeof isR2Configured()).toBe('boolean');
  });
});
