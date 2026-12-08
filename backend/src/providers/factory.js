'use strict';

const { env } = require('../config/env');
const { getProviderModels } = require('./types');
const { ReplicateProvider } = require('./replicate.provider');
const { FalProvider } = require('./fal.provider');

/** @type {Map<string, import('./types').AiProviderAdapter>} */
const cache = new Map();

/**
 * Create (or reuse) a provider adapter by name.
 * Existing generation jobs MUST continue on their original provider
 * even after AI_PROVIDER is switched.
 *
 * @param {import('./types').ProviderName} [name]
 * @returns {import('./types').AiProviderAdapter}
 */
function getProvider(name) {
  const providerName = (name || env.aiProvider || 'replicate').toLowerCase();

  if (cache.has(providerName)) {
    return cache.get(providerName);
  }

  let adapter;
  if (providerName === 'replicate') {
    adapter = new ReplicateProvider();
  } else if (providerName === 'fal') {
    adapter = new FalProvider();
  } else {
    throw new Error(`Unknown AI provider: ${providerName}`);
  }

  cache.set(providerName, adapter);
  return adapter;
}

/** Active provider for NEW jobs (from AI_PROVIDER). */
function getDefaultProvider() {
  return getProvider(env.aiProvider);
}

function getProviderInfo(name) {
  const providerName = (name || env.aiProvider || 'replicate').toLowerCase();
  const models = getProviderModels(providerName);
  return {
    provider: providerName,
    imageModel: models.image,
    videoModel: models.video,
    isDefault: providerName === env.aiProvider,
  };
}

function clearProviderCache() {
  cache.clear();
}

module.exports = {
  getProvider,
  getDefaultProvider,
  getProviderInfo,
  clearProviderCache,
};
