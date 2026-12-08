'use strict';

const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { ReplicateProvider } = require('./replicate.provider');
const { FalProvider } = require('./fal.provider');

/** @type {Map<string, import('./types').AiProviderAdapter>} */
const cache = new Map();

/**
 * Create (or reuse) a provider adapter by name.
 * Existing generation jobs MUST continue on their original provider
 * even after runtime routing is switched.
 *
 * @param {import('./types').ProviderName} [name]
 * @returns {import('./types').AiProviderAdapter}
 */
function getProvider(name) {
  const providerName = (name || runtime.imageProvider || env.aiProvider || 'replicate').toLowerCase();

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

/** Active provider for NEW jobs of a given kind (image | video). */
function getDefaultProviderForKind(kind = 'image') {
  const name =
    kind === 'video'
      ? runtime.videoProvider || env.aiProvider
      : runtime.imageProvider || env.aiProvider;
  return getProvider(name);
}

/** @deprecated prefer getDefaultProviderForKind — kept for callers that share one provider */
function getDefaultProvider() {
  return getDefaultProviderForKind('image');
}

function getProviderInfo(name) {
  const providerName = (name || runtime.videoProvider || env.aiProvider || 'replicate').toLowerCase();
  return {
    provider: providerName,
    imageProvider: runtime.imageProvider,
    videoProvider: runtime.videoProvider,
    imageModel: runtime.imageModelId,
    videoModel: runtime.videoModelId,
    isDefault:
      providerName === runtime.imageProvider || providerName === runtime.videoProvider,
  };
}

function clearProviderCache() {
  cache.clear();
}

module.exports = {
  getProvider,
  getDefaultProvider,
  getDefaultProviderForKind,
  getProviderInfo,
  clearProviderCache,
};
