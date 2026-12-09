'use strict';

/**
 * Simplified generation billing for the Admin-selected provider + active API key.
 *
 * - If paid generation is authorized: use available paid/prepaid balance (never invent amounts).
 * - If paid is disabled or paid balance is unavailable: use free/trial only when it cannot charge.
 * - No automatic provider fallback or key rotation.
 * - Existing jobs stay sticky on stored provider/model.
 */

const { prisma } = require('../config/db');
const { runtime } = require('../config/runtime');
const { hasCredential } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');
const { getProviderCreditStatus } = require('./freeCredits.service');

function paidAuthorized() {
  return Boolean(runtime.paidGenerationAuthorized);
}

/**
 * @returns {Promise<{ ok: boolean, path?: string, reason?: string, credits?: object, message?: string }>}
 */
async function evaluateProviderEligibility(provider, model = null) {
  const name = String(provider || '').toLowerCase();
  const pricing = model?.pricing || {};
  const allowPaid = paidAuthorized();

  if (!hasCredential(name)) {
    return {
      ok: false,
      reason: 'missing_credential',
      message: `No active API key for ${name}. Add one in Admin → API Keys.`,
    };
  }

  if (pricing.paid === false) {
    return { ok: true, path: 'unpaid_model', message: 'Catalog model marked unpaid.' };
  }

  const credits = await getProviderCreditStatus(name);

  if (allowPaid) {
    // Authorized paid path — use official balance when exposed; otherwise attempt (may still fail).
    if (name === 'fal' && credits.prepaidBalanceUsd != null && credits.prepaidBalanceUsd <= 0) {
      return {
        ok: false,
        reason: 'insufficient_credits',
        credits,
        message:
          'fal.ai prepaid balance is empty (official billing API). A valid API key does not mean credits are available.',
      };
    }
    return {
      ok: true,
      path: 'paid',
      credits,
      message:
        name === 'fal' && credits.prepaidBalanceUsd != null && credits.prepaidBalanceUsd > 0
          ? 'Using authorized fal prepaid balance.'
          : 'Paid generation authorized for the selected provider. Balance may be unavailable via API — insufficient credits will pause new jobs.',
    };
  }

  // Paid disabled — free/trial only when we can avoid charging
  if (credits.freeCreditsVerifiable && credits.freeCreditsAvailable) {
    return { ok: true, path: 'free', credits, message: 'Using verified free/trial credits.' };
  }
  if (credits.freeCreditsVerifiable && !credits.freeCreditsAvailable) {
    return {
      ok: false,
      reason: 'free_exhausted',
      credits,
      message: `Free/trial credits for ${name} are exhausted. Enable Allow Paid Generation or add free credits.`,
    };
  }
  if (credits.prepaidBalanceUsd != null && credits.prepaidBalanceUsd > 0) {
    return {
      ok: false,
      reason: 'would_charge',
      credits,
      message:
        'Paid generation is disabled. This request could charge prepaid balance. Enable Allow Paid Generation to proceed.',
    };
  }
  if (credits.attemptAllowedWhenUnverified) {
    return {
      ok: true,
      path: 'free_attempt',
      credits,
      message:
        'Paid generation is off. Attempting free/trial path (provider does not expose free balance via API). Billing errors will pause new jobs.',
    };
  }

  return {
    ok: false,
    reason: 'free_unguaranteed',
    credits,
    message:
      credits.note ||
      `Cannot guarantee free usage for ${name}. Enable Allow Paid Generation or fix API billing access.`,
  };
}

/**
 * Resolve provider + model for a new job — selected Admin routing only (no fallback).
 */
async function resolveGenerationTarget(kind) {
  const isVideo = kind === 'video';
  const provider = isVideo ? runtime.videoProvider : runtime.imageProvider;
  const modelId = isVideo ? runtime.videoModelId : runtime.imageModelId;

  let model = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider, modelId } },
  });
  if (!model) {
    model = {
      provider,
      modelId,
      displayName: modelId,
      kind,
      pricing: { paid: true },
    };
  }

  const evalResult = await evaluateProviderEligibility(provider, model);
  if (!evalResult.ok) {
    if (evalResult.reason === 'insufficient_credits' || evalResult.reason === 'free_exhausted') {
      try {
        const { pauseForInsufficientCredits } = require('./settings.service');
        await pauseForInsufficientCredits(evalResult.message || 'Insufficient provider credits');
      } catch {
        /* ignore pause errors */
      }
    }
    const status =
      evalResult.reason === 'insufficient_credits' || evalResult.reason === 'free_exhausted'
        ? 402
        : 403;
    throw new AppError(
      evalResult.message || `Generation blocked for ${provider}.`,
      status,
      evalResult.reason === 'insufficient_credits'
        ? 'INSUFFICIENT_CREDITS'
        : 'GENERATION_NOT_AUTHORIZED'
    );
  }

  return {
    provider,
    modelId: model.modelId || modelId,
    model,
    path: evalResult.path,
    credits: evalResult.credits || null,
    fallbackUsed: false,
    message: evalResult.message,
  };
}

async function assertJobProviderAllowed(providerName, modelMeta = null) {
  const evalResult = await evaluateProviderEligibility(providerName, modelMeta || {
    modelId: null,
    pricing: { paid: true },
  });
  if (evalResult.ok) {
    return { mode: evalResult.path, provider: providerName, ...evalResult };
  }
  throw new AppError(
    evalResult.message || `Generation blocked for ${providerName}.`,
    evalResult.reason === 'insufficient_credits' || evalResult.reason === 'free_exhausted'
      ? 402
      : 403,
    evalResult.reason === 'insufficient_credits'
      ? 'INSUFFICIENT_CREDITS'
      : 'GENERATION_NOT_AUTHORIZED'
  );
}

module.exports = {
  evaluateProviderEligibility,
  resolveGenerationTarget,
  assertJobProviderAllowed,
  paidAuthorized,
};
