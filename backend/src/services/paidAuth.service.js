'use strict';

const {
  resolveGenerationTarget,
  assertJobProviderAllowed,
} = require('./usageAuthorization.service');

/**
 * Resolve provider/model/billing path for a NEW generation.
 * Uses Automatic Usage Mode, Free Only, paid auth, and optional provider fallback.
 * Never rotates API keys. Never invents balances.
 *
 * @param {'image'|'video'} kind
 */
async function resolveAuthorizedGeneration(kind) {
  const target = await resolveGenerationTarget(kind);
  return {
    mode: target.path,
    provider: target.provider,
    modelId: target.modelId,
    model: target.model,
    fallbackUsed: Boolean(target.fallbackUsed),
    fallbackFrom: target.fallbackFrom || null,
    credits: target.credits || null,
    message: target.message,
  };
}

/**
 * Gate sticky job retries — same provider only (no mid-job provider switch).
 *
 * @param {'replicate' | 'fal' | string} providerName
 * @param {{ pricing?: object, displayName?: string, modelId?: string }|null} [model]
 */
async function assertGenerationAllowed(providerName, model = null) {
  return assertJobProviderAllowed(providerName, model);
}

/** @deprecated use assertGenerationAllowed */
async function assertPaidAuthorized(providerName, model = null) {
  return assertGenerationAllowed(providerName, model);
}

module.exports = {
  resolveAuthorizedGeneration,
  assertGenerationAllowed,
  assertPaidAuthorized,
};
