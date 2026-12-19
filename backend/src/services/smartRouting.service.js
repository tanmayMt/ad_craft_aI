'use strict';

const { prisma } = require('../config/db');
const { hasCredential, resolvePaidAuthorized } = require('../config/configResolver');
const { evaluateGenerationProfitability } = require('./profit.service');

const DEFAULT_SMART_ROUTING = Object.freeze({
  autoRoutingEnabled: true,
  fallbackEnabled: true,
  maxRetries: 2,
  providerPriority: ['openrouter', 'gemini', 'runware', 'fal', 'replicate'],
  weights: {
    cost: 0.35,
    quality: 0.30,
    speed: 0.15,
    reliability: 0.20,
  },
  requireApprovalOnPriceIncrease: true,
  requireApprovalOnManualModelChange: true,
});

function normalizeQuality(quality) {
  const q = String(quality || 'standard').toLowerCase();
  if (q === 'economy' || q === 'basic') return 'economy';
  if (q === 'premium' || q === 'high') return 'premium';
  return 'standard'; // covers 'standard' and legacy 'professional'
}

function modelMatchesQuality(modelTier, requestedQuality) {
  const mt = normalizeQuality(modelTier);
  const rq = normalizeQuality(requestedQuality);
  return mt === rq;
}

async function getSmartRoutingConfig() {
  const biz = await prisma.businessSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  const stored = biz?.smartRoutingConfig && typeof biz.smartRoutingConfig === 'object' ? biz.smartRoutingConfig : {};
  return {
    ...DEFAULT_SMART_ROUTING,
    ...stored,
    weights: {
      ...DEFAULT_SMART_ROUTING.weights,
      ...(stored.weights || {}),
    },
  };
}

async function updateSmartRoutingConfig(patch, adminUserId) {
  const current = await getSmartRoutingConfig();
  const next = {
    ...current,
    autoRoutingEnabled: patch.autoRoutingEnabled !== undefined ? Boolean(patch.autoRoutingEnabled) : current.autoRoutingEnabled,
    fallbackEnabled: patch.fallbackEnabled !== undefined ? Boolean(patch.fallbackEnabled) : current.fallbackEnabled,
    maxRetries: patch.maxRetries !== undefined ? Math.max(0, Math.min(5, Number(patch.maxRetries) || 0)) : current.maxRetries,
    providerPriority: Array.isArray(patch.providerPriority) && patch.providerPriority.length
      ? patch.providerPriority.map((p) => String(p).toLowerCase())
      : current.providerPriority,
    weights: patch.weights ? { ...current.weights, ...patch.weights } : current.weights,
    requireApprovalOnPriceIncrease:
      patch.requireApprovalOnPriceIncrease !== undefined
        ? Boolean(patch.requireApprovalOnPriceIncrease)
        : current.requireApprovalOnPriceIncrease,
    requireApprovalOnManualModelChange:
      patch.requireApprovalOnManualModelChange !== undefined
        ? Boolean(patch.requireApprovalOnManualModelChange)
        : current.requireApprovalOnManualModelChange,
  };

  await prisma.businessSettings.upsert({
    where: { id: 'default' },
    create: { id: 'default', smartRoutingConfig: next, updatedByUserId: adminUserId || null },
    update: { smartRoutingConfig: next, updatedByUserId: adminUserId || null },
  });

  return next;
}

/**
 * Compute provider reliability (success rate over last 100 jobs).
 */
async function getProviderHealthStats() {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const jobs = await prisma.generationJob.findMany({
    where: { createdAt: { gte: since } },
    select: { provider: true, status: true },
    take: 500,
  }).catch(() => []);

  const map = {};
  for (const j of jobs) {
    const p = String(j.provider || 'unknown').toLowerCase();
    if (!map[p]) map[p] = { total: 0, succeeded: 0, failed: 0 };
    map[p].total += 1;
    if (j.status === 'succeeded' || j.status === 'completed') map[p].succeeded += 1;
    if (j.status === 'failed') map[p].failed += 1;
  }

  const out = {};
  for (const [p, stats] of Object.entries(map)) {
    out[p] = {
      ...stats,
      successRate: stats.total > 0 ? stats.succeeded / stats.total : 0.9,
    };
  }
  return out;
}

/**
 * Score and rank candidate models for a capability without compromising quality or margin.
 */
function rankCandidates({
  candidates,
  quality = 'standard',
  config = DEFAULT_SMART_ROUTING,
  health = {},
  paidAuthorized = false,
  pausedProviders = {},
  usdInrRate = 95,
  revenuePerCreditInr = 1,
  minimumMarginBps = 3000,
}) {
  const priorityList = config.providerPriority || DEFAULT_SMART_ROUTING.providerPriority;
  const weights = config.weights || DEFAULT_SMART_ROUTING.weights;

  const scored = [];
  for (const m of candidates) {
    const provider = String(m.provider || '').toLowerCase();
    if (pausedProviders && pausedProviders[provider]) continue;
    if (!paidAuthorized && !m.freeEligible) continue;

    const apiCostUsd = Number(m.pricing?.estimatedCostUsd ?? m.pricing?.unitUsd ?? 0.005);
    const profitCheck = evaluateGenerationProfitability({
      apiCostUsd,
      usdInrRate,
      creditCost: m.creditCost || 1,
      revenuePerCreditInr,
      minimumMarginBps,
      allowSubsidized: Boolean(m.freeEligible),
    });

    const qualityScore = modelMatchesQuality(m.qualityTier, quality) ? 1.0 : 0.45;
    const costScore = Math.max(0, 1 - Math.min(1, apiCostUsd / 0.25));
    const reliabilityScore = health[provider]?.successRate ?? 0.9;
    const priorityIdx = priorityList.indexOf(provider);
    const speedScore = priorityIdx >= 0 ? Math.max(0.2, 1 - priorityIdx * 0.15) : 0.5;

    const totalScore =
      qualityScore * (weights.quality ?? 0.3) +
      costScore * (weights.cost ?? 0.35) +
      speedScore * (weights.speed ?? 0.15) +
      reliabilityScore * (weights.reliability ?? 0.2);

    scored.push({
      model: m,
      provider,
      modelId: m.modelId,
      apiCostUsd,
      creditCost: m.creditCost || 1,
      profitCheck,
      score: Math.round(totalScore * 1000) / 1000,
    });
  }

  // Filter out unprofitable models unless no profitable model exists
  const profitable = scored.filter((c) => c.profitCheck.allowed);
  const pool = profitable.length > 0 ? profitable : scored;
  pool.sort((a, b) => b.score - a.score);
  return pool;
}

/**
 * Record a routing decision for audit & admin visibility.
 */
async function recordRoutingDecision({
  jobId = null,
  userId = null,
  capability,
  selectionMode = 'auto',
  qualityTier = 'standard',
  selectedProvider,
  selectedModelId,
  fallbackUsed = false,
  attemptCount = 1,
  estimatedCostUsd = null,
  actualCostUsd = null,
  candidates = null,
  reason = null,
}) {
  return prisma.routingDecision.create({
    data: {
      jobId,
      userId,
      capability,
      selectionMode,
      qualityTier: normalizeQuality(qualityTier),
      selectedProvider,
      selectedModelId,
      fallbackUsed,
      attemptCount,
      estimatedCostUsd,
      actualCostUsd,
      candidates,
      reason,
    },
  }).catch(() => null);
}

/**
 * Execute an async provider call with safe automatic fallback.
 * Respects paid authorization, manual model lock, and price cap.
 */
async function executeWithFallback({
  candidates,
  selectionMode = 'auto',
  approvedMaxCredits = null,
  config = DEFAULT_SMART_ROUTING,
  paidAuthorized = false,
  runAttempt,
}) {
  const maxAttempts = config.fallbackEnabled
    ? Math.max(1, 1 + Number(config.maxRetries || 0))
    : 1;

  const attempts = [];
  let lastError = null;

  for (let i = 0; i < candidates.length && attempts.length < maxAttempts; i++) {
    const candidate = candidates[i];
    const isFallback = i > 0;

    // Never silently switch a manually selected model if approval is required
    if (isFallback && selectionMode === 'manual' && config.requireApprovalOnManualModelChange) {
      break;
    }
    // Never silently exceed approved customer credit price
    if (
      isFallback &&
      approvedMaxCredits != null &&
      candidate.creditCost > approvedMaxCredits &&
      config.requireApprovalOnPriceIncrease
    ) {
      continue;
    }
    // Never switch to paid generation when paid generation is disabled
    if (!paidAuthorized && !candidate.model?.freeEligible) {
      continue;
    }
    if (!hasCredential(candidate.provider)) {
      continue;
    }

    try {
      const result = await runAttempt(candidate, attempts.length + 1);
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: true,
        estimatedCostUsd: candidate.apiCostUsd,
      });
      return {
        result,
        selected: candidate,
        fallbackUsed: isFallback,
        attempts,
      };
    } catch (err) {
      lastError = err;
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: false,
        error: err.message || 'Provider attempt failed',
        estimatedCostUsd: candidate.apiCostUsd,
      });
    }
  }

  const err = lastError || new Error('No suitable AI provider available for this request.');
  err.routingAttempts = attempts;
  throw err;
}

module.exports = {
  DEFAULT_SMART_ROUTING,
  normalizeQuality,
  getSmartRoutingConfig,
  updateSmartRoutingConfig,
  getProviderHealthStats,
  rankCandidates,
  recordRoutingDecision,
  executeWithFallback,
};
