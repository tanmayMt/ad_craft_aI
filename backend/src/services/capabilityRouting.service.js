'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { CAPABILITIES, DEFAULT_CREDIT_COSTS } = require('../config/capabilities');
const { hasCredential } = require('../config/configResolver');
const { findVerified, defaultModelId } = require('../providers/modelCatalog');
const { AppError } = require('../utils/AppError');

const DEFAULT_ROUTING = Object.freeze({
  chat: { provider: 'gemini', modelId: env.geminiChatModel },
  reasoning: { provider: 'gemini', modelId: env.geminiChatModel },
  code: { provider: 'gemini', modelId: env.geminiChatModel },
  document: { provider: 'gemini', modelId: env.geminiChatModel },
  image_understanding: { provider: 'gemini', modelId: env.geminiChatModel },
  image_generation: { provider: 'replicate', modelId: 'black-forest-labs/flux-schnell' },
  image_edit: { provider: runtime.imageProvider || 'replicate', modelId: runtime.imageModelId },
  text_to_video: { provider: runtime.videoProvider || 'replicate', modelId: runtime.videoModelId },
  image_to_video: { provider: runtime.videoProvider || 'replicate', modelId: runtime.videoModelId },
  video_audio: { provider: runtime.videoProvider || 'replicate', modelId: runtime.videoModelId },
  voice: { provider: 'gemini', modelId: env.geminiTtsModel },
  music: { provider: 'replicate', modelId: env.replicateMusicModel || process.env.REPLICATE_MUSIC_MODEL || 'meta/musicgen' },
  background_removal: { provider: 'gemini', modelId: env.geminiImageModel },
  upscale: { provider: 'gemini', modelId: env.geminiImageModel },
});

function currentRoutingMap(settings) {
  const stored = settings?.capabilityRouting && typeof settings.capabilityRouting === 'object'
    ? settings.capabilityRouting
    : {};
  const out = {};
  for (const cap of CAPABILITIES) {
    out[cap] = {
      provider: stored[cap]?.provider || DEFAULT_ROUTING[cap].provider,
      modelId: stored[cap]?.modelId || DEFAULT_ROUTING[cap].modelId,
    };
  }
  // Keep studio image/video defaults aligned with existing Admin routing unless overridden
  if (!stored.image_edit) {
    out.image_edit = { provider: runtime.imageProvider, modelId: runtime.imageModelId };
  }
  if (!stored.text_to_video) {
    out.text_to_video = { provider: runtime.videoProvider, modelId: runtime.videoModelId };
  }
  if (!stored.image_to_video) {
    out.image_to_video = { provider: runtime.videoProvider, modelId: runtime.videoModelId };
  }
  if (!stored.video_audio) {
    out.video_audio = { provider: runtime.videoProvider, modelId: runtime.videoModelId };
  }
  return out;
}

async function getCapabilityRouting() {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  return currentRoutingMap(settings);
}

async function updateCapabilityRouting(patch, adminUserId) {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  const next = { ...currentRoutingMap(settings), ...(settings?.capabilityRouting || {}) };
  for (const [cap, value] of Object.entries(patch || {})) {
    if (!CAPABILITIES.includes(cap)) {
      throw new AppError(`Unknown capability: ${cap}`, 400, 'VALIDATION_ERROR');
    }
    const provider = String(value.provider || '').toLowerCase();
    const modelId = String(value.modelId || '').trim();
    if (!['replicate', 'fal', 'gemini', 'runware'].includes(provider)) {
      throw new AppError(`Invalid provider for ${cap}`, 400, 'VALIDATION_ERROR');
    }
    if (!modelId) throw new AppError(`modelId required for ${cap}`, 400, 'VALIDATION_ERROR');
    next[cap] = { provider, modelId };
  }
  await prisma.appSettings.update({
    where: { id: 'default' },
    data: { capabilityRouting: next, updatedByUserId: adminUserId || null },
  });
  await prisma.providerConfigAudit.create({
    data: {
      adminUserId: adminUserId || null,
      action: 'capability.routing.update',
      details: next,
    },
  });
  return next;
}

function kindsForCapability(capability) {
  if (['chat', 'reasoning', 'code', 'document', 'image_understanding'].includes(capability)) {
    return ['chat', 'text'];
  }
  if (['image_generation', 'image_edit', 'background_removal', 'upscale'].includes(capability)) {
    return ['image'];
  }
  if (['text_to_video', 'image_to_video', 'video_audio'].includes(capability)) {
    return ['video'];
  }
  if (capability === 'voice') return ['audio'];
  if (capability === 'music') return ['audio', 'music'];
  return null;
}

function publicModel(row) {
  return {
    id: row.id,
    provider: row.provider,
    modelId: row.modelId,
    displayName: row.displayName,
    kind: row.kind,
    qualityTier: row.qualityTier,
    creditCost: row.creditCost,
    paidEligible: row.paidEligible,
    freeEligible: row.freeEligible,
  };
}

function routedFallbackModel(target, capability) {
  const verified = findVerified(target.provider, target.modelId);
  return {
    id: `${target.provider}:${target.modelId}`,
    provider: target.provider,
    modelId: target.modelId,
    displayName: verified?.displayName || target.modelId,
    kind: verified?.kind || (capability === 'music' ? 'music' : capability === 'voice' ? 'audio' : 'custom'),
    qualityTier: 'professional',
    creditCost: DEFAULT_CREDIT_COSTS[capability] ?? 1,
    paidEligible: true,
    freeEligible: false,
  };
}

async function listModelsForCapability(capability, { quality } = {}) {
  const routing = await getCapabilityRouting();
  const target = routing[capability] || routing.chat;
  const kinds = kindsForCapability(capability);
  let models = await prisma.aiModelConfig.findMany({
    where: {
      provider: target.provider,
      enabled: true,
      ...(kinds ? { kind: { in: kinds } } : {}),
    },
    orderBy: [{ isDefault: 'desc' }, { displayName: 'asc' }],
  });
  const routedRow = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider: target.provider, modelId: target.modelId } },
  });
  if (routedRow?.enabled && !models.some((m) => m.modelId === routedRow.modelId)) {
    models = [routedRow, ...models];
  }
  if (quality) {
    models = [
      ...models.filter((m) => m.qualityTier === quality),
      ...models.filter((m) => m.qualityTier !== quality),
    ];
  }
  const publicModels = models.map(publicModel);
  if (!publicModels.some((m) => m.modelId === target.modelId) && (!routedRow || routedRow.enabled)) {
    publicModels.unshift(routedFallbackModel(target, capability));
  }
  return {
    capability,
    provider: target.provider,
    modelId: target.modelId,
    models: publicModels,
  };
}

async function resolveCapabilityTarget(capability, { modelId, quality } = {}) {
  const routing = await getCapabilityRouting();
  const target = routing[capability];
  if (!target?.provider || !target?.modelId) {
    throw new AppError(`No model routed for ${capability}`, 503, 'CAPABILITY_NOT_ROUTED');
  }
  if (!hasCredential(target.provider)) {
    throw new AppError(
      `${target.provider} is not configured. Add an API key in Admin → API Keys. No other provider was substituted.`,
      503,
      'PROVIDER_NOT_CONFIGURED'
    );
  }

  let chosenModelId = target.modelId;
  if (modelId) {
    const requested = String(modelId).trim();
    const selected = await prisma.aiModelConfig.findUnique({
      where: { provider_modelId: { provider: target.provider, modelId: requested } },
    });
    if (selected && !selected.enabled) {
      throw new AppError(
        'Selected model is not enabled for the routed provider. No other provider was substituted.',
        409,
        'MODEL_DISABLED'
      );
    }
    if (!selected && requested !== target.modelId) {
      throw new AppError(
        'Selected model is not enabled for the routed provider. No other provider was substituted.',
        409,
        'MODEL_DISABLED'
      );
    }
    chosenModelId = requested;
  } else if (quality) {
    const listed = await listModelsForCapability(capability, { quality });
    const match = listed.models.find((m) => m.qualityTier === quality);
    if (match) chosenModelId = match.modelId;
  }

  const model = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider: target.provider, modelId: chosenModelId } },
  });
  if (model && !model.enabled) {
    throw new AppError(
      `Model ${chosenModelId} is disabled. No silent fallback was used.`,
      409,
      'MODEL_DISABLED'
    );
  }
  const verified = findVerified(target.provider, chosenModelId);
  return {
    capability,
    provider: target.provider,
    modelId: chosenModelId,
    model,
    verified: Boolean(verified),
    defaultModelId: defaultModelId(target.provider, capability.includes('video') ? 'video' : 'image'),
  };
}

function capabilityReady(target) {
  return Boolean(target?.provider && target?.modelId && hasCredential(target.provider));
}

module.exports = {
  DEFAULT_ROUTING,
  getCapabilityRouting,
  updateCapabilityRouting,
  resolveCapabilityTarget,
  listModelsForCapability,
  capabilityReady,
};
