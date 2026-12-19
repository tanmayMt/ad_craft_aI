'use strict';

const {
  resolveActiveCredential,
  resolveRouting,
} = require('../config/configResolver');
const { ReplicateProvider } = require('./replicate.provider');
const { FalProvider } = require('./fal.provider');
const { GeminiProvider } = require('./gemini.provider');
const { RunwareProvider } = require('./runware.provider');
const { OpenRouterProvider } = require('./openrouter.provider');

/** @type {Map<string, import('./types').AiProviderAdapter>} */
const cache = new Map();

function cacheKey(providerName, apiToken) {
  const tip = apiToken ? String(apiToken).slice(-8) : 'none';
  return `${providerName}:${tip}`;
}

/**
 * Create (or reuse) a provider adapter by name.
 * Credentials come only from the centralized resolver (Admin → env).
 * Existing jobs MUST continue on their original provider.
 *
 * @param {import('./types').ProviderName} [name]
 * @param {{ apiToken?: string }} [opts] Optional token override (in-flight jobs after rotation)
 * @returns {import('./types').AiProviderAdapter}
 */
function getProvider(name, opts = {}) {
  const routing = resolveRouting('image');
  const providerName = (name || routing.provider || 'replicate').toLowerCase();

  let apiToken = opts.apiToken;
  if (!apiToken) {
    const cred = resolveActiveCredential(providerName);
    apiToken = cred.token || undefined;
  }

  const key = cacheKey(providerName, apiToken);
  if (cache.has(key)) {
    return cache.get(key);
  }

  let adapter;
  if (providerName === 'replicate') {
    adapter = new ReplicateProvider(apiToken);
  } else if (providerName === 'fal') {
    adapter = new FalProvider(apiToken);
  } else if (providerName === 'gemini') {
    adapter = new GeminiProvider(apiToken);
  } else if (providerName === 'runware') {
    adapter = new RunwareProvider(apiToken);
  } else if (providerName === 'openrouter') {
    adapter = new OpenRouterProvider(apiToken);
  } else {
    throw new Error(`Unknown AI provider: ${providerName}`);
  }

  cache.set(key, adapter);
  return adapter;
}

/**
 * Sticky job helper: may use previous credential if job started before rotation.
 * Never switches provider or silently picks a different account.
 */
function getProviderForJob(job) {
  if (!job?.provider) return getProvider();
  try {
    const { resolveCredentialForJob } = require('../services/credentials.service');
    const token = resolveCredentialForJob(job.provider, job);
    return getProvider(job.provider, { apiToken: token || undefined });
  } catch {
    return getProvider(job.provider);
  }
}

function getDefaultProviderForKind(kind = 'image') {
  const routing = resolveRouting(kind);
  return getProvider(routing.provider);
}

function getDefaultProvider() {
  return getDefaultProviderForKind('image');
}

function getProviderInfo(name) {
  const image = resolveRouting('image');
  const video = resolveRouting('video');
  const providerName = (name || video.provider || image.provider || 'replicate').toLowerCase();
  return {
    provider: providerName,
    imageProvider: image.provider,
    videoProvider: video.provider,
    imageModel: image.modelId,
    videoModel: video.modelId,
    imageProviderSource: image.providerSource,
    videoProviderSource: video.providerSource,
    imageModelSource: image.modelSource,
    videoModelSource: video.modelSource,
    isDefault: providerName === image.provider || providerName === video.provider,
  };
}

function clearProviderCache() {
  cache.clear();
}

module.exports = {
  getProvider,
  getProviderForJob,
  getDefaultProvider,
  getDefaultProviderForKind,
  getProviderInfo,
  clearProviderCache,
};
