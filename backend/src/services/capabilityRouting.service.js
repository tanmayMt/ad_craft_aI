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
    if (!['replicate', 'fal', 'gemini', 'runware', 'openrouter'].includes(provider)) {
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
  const caps = row.capabilities && typeof row.capabilities === 'object' ? row.capabilities : {};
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
    textToImage: Boolean(caps.textToImage),
    textToVideo: Boolean(caps.textToVideo),
    imageToVideo: Boolean(caps.imageToVideo),
    audio: Boolean(caps.audio),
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

async function listModelsForCapability(capability, { quality, provider, admin = false } = {}) {
  const routing = await getCapabilityRouting();
  const target = routing[capability] || routing.chat;
  const kinds = kindsForCapability(capability);
  const requestedProvider = provider ? String(provider).toLowerCase() : '';
  let models = await prisma.aiModelConfig.findMany({
    where: {
      ...(admin
        ? requestedProvider
          ? { provider: requestedProvider }
          : {}
        : { provider: target.provider }),
      enabled: true,
      ...(kinds ? { kind: { in: kinds } } : {}),
    },
    orderBy: [{ isDefault: 'desc' }, { displayName: 'asc' }],
  });
  if (admin) {
    models = models.filter((row) => hasCredential(row.provider));
  }
  const routedRow = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider: target.provider, modelId: target.modelId } },
  });
  const routedAllowed =
    routedRow?.enabled &&
    (!admin || hasCredential(routedRow.provider)) &&
    (!admin || !requestedProvider || requestedProvider === routedRow.provider);
  if (
    routedAllowed &&
    !models.some((m) => m.provider === routedRow.provider && m.modelId === routedRow.modelId)
  ) {
    models = [routedRow, ...models];
  }
  if (quality) {
    models = [
      ...models.filter((m) => m.qualityTier === quality),
      ...models.filter((m) => m.qualityTier !== quality),
    ];
  }
  if (capability === 'image_generation') {
    models = [
      ...models.filter((m) => m.capabilities?.textToImage),
      ...models.filter((m) => !m.capabilities?.textToImage),
    ];
  }
  if (capability === 'video_audio') {
    models = [
      ...models.filter((m) => m.capabilities?.audio),
      ...models.filter((m) => !m.capabilities?.audio),
    ];
  }
  const publicModels = models.map(publicModel);
  if (
    !admin &&
    !publicModels.some((m) => m.modelId === target.modelId) &&
    (!routedRow || routedRow.enabled)
  ) {
    publicModels.unshift(routedFallbackModel(target, capability));
  }
  if (admin && !publicModels.length && hasCredential(target.provider)) {
    publicModels.unshift(routedFallbackModel(target, capability));
  }
  return {
    capability,
    provider: admin && requestedProvider ? requestedProvider : target.provider,
    modelId: target.modelId,
    models: publicModels,
    adminSelection: Boolean(admin),
  };
}

async function resolveCapabilityTarget(capability, { modelId, quality, provider, userId } = {}) {
  const { isAdminUserId } = require('./adminAccess.service');
  const admin = userId ? await isAdminUserId(userId) : false;
  const routing = await getCapabilityRouting();
  const target = routing[capability];
  if (!target?.provider || !target?.modelId) {
    throw new AppError(`No model routed for ${capability}`, 503, 'CAPABILITY_NOT_ROUTED');
  }

  let chosenProvider = target.provider;
  let chosenModelId = target.modelId;
  const requestedProvider = admin && provider ? String(provider).toLowerCase() : '';

  if (admin && requestedProvider) {
    if (!['replicate', 'fal', 'gemini', 'runware'].includes(requestedProvider)) {
      throw new AppError(`Invalid provider for ${capability}`, 400, 'VALIDATION_ERROR');
    }
    chosenProvider = requestedProvider;
  }

  if (modelId) {
    const requested = String(modelId).trim();
    if (admin) {
      const selected = await prisma.aiModelConfig.findFirst({
        where: {
          modelId: requested,
          enabled: true,
          ...(requestedProvider ? { provider: requestedProvider } : {}),
        },
        orderBy: { isDefault: 'desc' },
      });
      if (selected) {
        chosenProvider = selected.provider;
        chosenModelId = selected.modelId;
      } else if (requested === target.modelId && (!requestedProvider || requestedProvider === target.provider)) {
        chosenModelId = target.modelId;
      } else {
        throw new AppError(
          'Selected model is not enabled. No other provider was substituted.',
          409,
          'MODEL_DISABLED'
        );
      }
    } else {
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
        // Auto mode can send the chat model while intent detection routes the prompt to another capability.
        // Keep the admin-routed model. Do not switch providers.
        chosenModelId = target.modelId;
      } else {
        chosenModelId = requested;
      }
    }
  } else if (quality || (admin && requestedProvider && !modelId)) {
    const listed = await listModelsForCapability(capability, {
      quality,
      provider: requestedProvider || undefined,
      admin,
    });
    const match =
      (quality && listed.models.find((m) => m.qualityTier === quality && m.provider === chosenProvider)) ||
      listed.models.find((m) => m.provider === chosenProvider) ||
      listed.models[0];
    if (match) {
      chosenProvider = match.provider;
      chosenModelId = match.modelId;
    }
  }

  if (!hasCredential(chosenProvider)) {
    throw new AppError(
      `${chosenProvider} is not configured. Add an API key in Admin → API Keys. No other provider was substituted.`,
      503,
      'PROVIDER_NOT_CONFIGURED'
    );
  }

  const model = await prisma.aiModelConfig.findUnique({
    where: { provider_modelId: { provider: chosenProvider, modelId: chosenModelId } },
  });
  if (model && !model.enabled) {
    throw new AppError(
      `Model ${chosenModelId} is disabled. No silent fallback was used.`,
      409,
      'MODEL_DISABLED'
    );
  }
  const verified = findVerified(chosenProvider, chosenModelId);
  return {
    capability,
    provider: chosenProvider,
    modelId: chosenModelId,
    model,
    verified: Boolean(verified),
    defaultModelId: defaultModelId(chosenProvider, capability.includes('video') ? 'video' : 'image'),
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
