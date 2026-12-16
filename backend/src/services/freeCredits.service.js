'use strict';

/**
 * Free / trial credit handling for Free Only Mode.
 *
 * Rules:
 * - Never invent balances in the UI.
 * - Never treat prepaid/paid balances as free trial credits to spend.
 * - When free/trial balances are officially verifiable, enforce them.
 * - When official APIs cannot expose free balances (Replicate Account API today),
 *   allow generation attempts under Free Only Mode; provider billing errors
 *   (402 / insufficient credits) still fail the job and never enable paid flags.
 * - fal.ai billing exposes prepaid USD only — do not spend prepaid in Free Only.
 */

const { resolveActiveCredential } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');

const FAL_BILLING_URL = 'https://api.fal.ai/v1/account/billing?expand=credits';
const REPLICATE_ACCOUNT_URL = 'https://api.replicate.com/v1/account';

/**
 * @typedef {object} CreditStatus
 * @property {'replicate'|'fal'} provider
 * @property {boolean} connected
 * @property {boolean} freeCreditsVerifiable
 * @property {boolean} freeCreditsAvailable
 * @property {number|null} freeCreditsRemaining
 * @property {number|null} prepaidBalanceUsd
 * @property {string|null} currency
 * @property {boolean} attemptAllowedWhenUnverified  // Free Only may still try
 * @property {string} display
 * @property {string} note
 * @property {string} billingUrl
 * @property {string|null} error
 */

function emptyStatus(provider, extras = {}) {
  return {
    provider,
    connected: false,
    freeCreditsVerifiable: false,
    freeCreditsAvailable: false,
    freeCreditsRemaining: null,
    prepaidBalanceUsd: null,
    currency: null,
    attemptAllowedWhenUnverified: provider === 'replicate',
    display: 'Unavailable via API',
    note: '',
    billingUrl:
      provider === 'fal'
        ? 'https://fal.ai/dashboard/billing'
        : 'https://replicate.com/account/billing',
    error: null,
    ...extras,
  };
}

/**
 * Replicate: official Account API has no credit/balance fields.
 * Free Only may still attempt generation; billing failures stop the job.
 * @returns {Promise<CreditStatus>}
 */
async function getReplicateCreditStatus() {
  const { token } = resolveActiveCredential('replicate');
  if (!token) {
    return emptyStatus('replicate', {
      attemptAllowedWhenUnverified: false,
      display: 'No API token configured',
      note: 'Add a Replicate token in Admin → API Keys.',
      error: 'missing_token',
    });
  }

  try {
    const res = await fetch(REPLICATE_ACCOUNT_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }

    if (!res.ok) {
      return emptyStatus('replicate', {
        connected: false,
        attemptAllowedWhenUnverified: false,
        display: 'Unavailable via API',
        note: 'Could not verify the Replicate account. Fix the API token, then retry.',
        error: String(body.detail || body.error || text || `HTTP ${res.status}`).slice(0, 400),
      });
    }

    return emptyStatus('replicate', {
      connected: true,
      freeCreditsVerifiable: false,
      freeCreditsAvailable: false,
      attemptAllowedWhenUnverified: true,
      display: 'Unavailable via API',
      note:
        'Replicate does not expose free/trial balances on the Account API. ' +
        'Free Only Mode still allows generation attempts; if Replicate requires billing, the job fails and paid usage is not enabled. ' +
        'Check https://replicate.com/account/billing for real balances (never invented here).',
      error: null,
    });
  } catch (err) {
    return emptyStatus('replicate', {
      attemptAllowedWhenUnverified: false,
      display: 'Unavailable via API',
      note: 'Account check failed. Free Only generation is blocked until the account can be reached.',
      error: err.message,
    });
  }
}

/**
 * fal.ai: billing API returns prepaid credit balance (USD), not free trial.
 * Prepaid must not be spent in Free Only Mode.
 * @returns {Promise<CreditStatus>}
 */
async function getFalCreditStatus() {
  const { token } = resolveActiveCredential('fal');
  if (!token) {
    return emptyStatus('fal', {
      attemptAllowedWhenUnverified: false,
      display: 'No API key configured',
      note: 'Add a fal.ai key in Admin → API Keys (billing:usage:read needed for balance).',
      error: 'missing_token',
    });
  }

  try {
    const res = await fetch(FAL_BILLING_URL, {
      headers: { Authorization: `Key ${token}` },
    });
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }

    if (!res.ok) {
      const msg = String(body.detail || body.error || text || `HTTP ${res.status}`).slice(0, 400);
      const needsBillingPerm = res.status === 403 || /permission|billing/i.test(msg);
      return emptyStatus('fal', {
        connected: res.status !== 401,
        freeCreditsVerifiable: false,
        // No prepaid proven — allow Free Only attempt; billing errors still stop the job
        attemptAllowedWhenUnverified: true,
        display: 'Unavailable via API',
        note: needsBillingPerm
          ? 'fal billing endpoint needs billing:usage:read. Prepaid cannot be shown; Free Only may attempt until fal rejects for billing.'
          : 'Could not read fal billing. Free Only may attempt until fal rejects for billing.',
        error: msg,
      });
    }

    const prepaid =
      body?.credits?.current_balance != null ? Number(body.credits.current_balance) : null;
    const currency = body?.credits?.currency || (prepaid != null ? 'USD' : null);
    const hasPrepaid = prepaid != null && Number.isFinite(prepaid) && prepaid > 0;

    return emptyStatus('fal', {
      connected: true,
      freeCreditsVerifiable: false,
      freeCreditsAvailable: false,
      prepaidBalanceUsd: Number.isFinite(prepaid) ? prepaid : null,
      currency,
      // Do not allow Free Only spend when prepaid would be charged
      attemptAllowedWhenUnverified: !hasPrepaid,
      display: hasPrepaid
        ? `Prepaid ${currency || 'USD'} ${prepaid.toFixed(2)} (not free trial)`
        : prepaid === 0
          ? 'Prepaid $0.00 — free/trial not exposed separately'
          : 'Unavailable via API',
      note: hasPrepaid
        ? 'fal.ai billing shows prepaid credits. Free Only Mode never spends prepaid/paid balances — turn off Free Only and enable paid fal usage to use this balance.'
        : 'fal.ai does not expose a separate free/trial allowance. Free Only may attempt generation while prepaid is empty; billing errors stop the job without enabling paid usage.',
      error: null,
    });
  } catch (err) {
    return emptyStatus('fal', {
      attemptAllowedWhenUnverified: false,
      display: 'Unavailable via API',
      note: 'Billing check failed. Free Only generation is blocked until fal billing can be reached.',
      error: err.message,
    });
  }
}

async function getProviderCreditStatus(provider) {
  const name = String(provider || '').toLowerCase();
  if (name === 'fal') return getFalCreditStatus();
  if (name === 'replicate') return getReplicateCreditStatus();
  throw new AppError(`Unknown provider: ${provider}`, 400, 'VALIDATION_ERROR');
}

async function getAllCreditStatuses() {
  const [replicate, fal] = await Promise.all([
    getReplicateCreditStatus(),
    getFalCreditStatus(),
  ]);
  return { replicate, fal };
}

/**
 * Gate for Free Only Mode before starting a generation.
 *
 * @param {string} provider
 * @param {{ pricing?: { paid?: boolean }, displayName?: string, modelId?: string }|null} [model]
 */
async function assertFreeOnlyGenerationAllowed(provider, model = null) {
  const pricing = model?.pricing || {};
  if (pricing.paid === false) {
    return {
      allowed: true,
      reason: 'model_marked_unpaid',
      credits: null,
      message: `Model "${model.displayName || model.modelId || 'custom'}" is catalogued as unpaid.`,
    };
  }

  const credits = await getProviderCreditStatus(provider);

  if (credits.freeCreditsVerifiable && credits.freeCreditsAvailable) {
    return {
      allowed: true,
      reason: 'free_credits_verified',
      credits,
      message: 'Free/trial credits verified for this provider.',
    };
  }

  if (credits.freeCreditsVerifiable && !credits.freeCreditsAvailable) {
    throw new AppError(
      `Free Only Mode: free/trial credits for ${provider} are exhausted. ` +
        `Top up a free allowance on the provider, or turn off Free Only Mode and enable paid usage in Admin. ` +
        `Paid balances are never charged in Free Only Mode.`,
      402,
      'FREE_CREDITS_EXHAUSTED'
    );
  }

  // Official free balance not exposed — allow attempt only when safe
  if (credits.attemptAllowedWhenUnverified) {
    return {
      allowed: true,
      reason: 'free_only_attempt_allowed',
      credits,
      message:
        `${provider} does not expose free/trial balances via API. ` +
        `Free Only Mode allows the request; if the provider requires paid billing the job fails without enabling paid usage.`,
    };
  }

  if (credits.prepaidBalanceUsd != null && credits.prepaidBalanceUsd > 0) {
    throw new AppError(
      `Free Only Mode: ${provider} has a prepaid balance that would be charged. ` +
        `Turn off Free Only Mode and enable paid usage in Admin to use prepaid credits, or switch provider.`,
      403,
      'FREE_ONLY_PREPAID_BLOCKED'
    );
  }

  throw new AppError(
    `Free Only Mode: cannot safely start ${provider} generation (${credits.note || 'credit status unavailable'}). ` +
      `Fix API credentials, switch provider in Admin, or turn off Free Only Mode and enable paid usage.`,
    403,
    'FREE_CREDITS_UNVERIFIED'
  );
}

module.exports = {
  getReplicateCreditStatus,
  getFalCreditStatus,
  getProviderCreditStatus,
  getAllCreditStatuses,
  assertFreeOnlyGenerationAllowed,
};
