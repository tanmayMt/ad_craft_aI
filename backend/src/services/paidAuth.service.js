'use strict';

const { resolvePaidAuthorized } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');
const { assertFreeOnlyGenerationAllowed } = require('./freeCredits.service');

/**
 * Gate generation for the active provider.
 *
 * - Free Only Mode ON: allow only when free/trial credits are verifiable & available,
 *   or the model is catalogued unpaid. Never spend prepaid/paid balances.
 * - Free Only Mode OFF: require Admin paid preference for the provider.
 * Never auto-enables paid usage or switches providers.
 *
 * @param {'replicate' | 'fal' | string} providerName
 * @param {{ pricing?: object, displayName?: string, modelId?: string }|null} [model]
 */
async function assertGenerationAllowed(providerName, model = null) {
  const name = String(providerName || '').toLowerCase();
  const paid = resolvePaidAuthorized(name);

  if (paid.freeOnlyMode) {
    await assertFreeOnlyGenerationAllowed(name, model);
    return { mode: 'free_only', provider: name };
  }

  if (name === 'fal' && !paid.authorized) {
    throw new AppError(
      'fal.ai generation is paid and blocked. Enable paid fal usage in Admin → AI Providers after explicit confirmation (or turn on Free Only Mode to use verified free/trial credits only).',
      403,
      'PAID_NOT_AUTHORIZED'
    );
  }
  if (name === 'replicate' && !paid.authorized) {
    throw new AppError(
      'Replicate generation is paid and blocked. Enable paid Replicate usage in Admin → AI Providers after explicit confirmation (or turn on Free Only Mode to use verified free/trial credits only). No mock output is returned.',
      403,
      'PAID_NOT_AUTHORIZED'
    );
  }
  return { mode: 'paid_authorized', provider: name };
}

/** @deprecated use assertGenerationAllowed */
async function assertPaidAuthorized(providerName, model = null) {
  return assertGenerationAllowed(providerName, model);
}

module.exports = { assertGenerationAllowed, assertPaidAuthorized };
