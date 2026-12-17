'use strict';

const { prisma } = require('../config/db');
const { AppError } = require('../utils/AppError');
const { detectIntentHeuristic, parseGeminiIntent } = require('./intent.service');
const { resolveCapabilityTarget } = require('./capabilityRouting.service');
const {
  ensureSignupGrant,
  reserveCredits,
  captureCredits,
  releaseCredits,
  creditCostFor,
} = require('./credits.service');
const { getProvider } = require('../providers/factory');
const { findVerified } = require('../providers/modelCatalog');
const { runtime } = require('../config/runtime');
const { createGenerationJob } = require('./generation.service');
const { logAdminGeneration, isAdminUserId } = require('./adminAccess.service');
const { uploadBuffer } = require('./cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { generateMusic, generateVoiceover, pollPrediction } = require('./tts.service');

async function waitForReplicateAudio(externalRequestId) {
  for (let i = 0; i < 40; i += 1) {
    const polled = await pollPrediction(externalRequestId);
    if (polled.status === 'succeeded' && polled.url) return polled.url;
    if (polled.status === 'failed' || polled.status === 'canceled') {
      throw new AppError(polled.error || 'Audio generation failed', 502, 'PROVIDER_FAILED');
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new AppError('Audio generation timed out', 504, 'PROVIDER_TIMEOUT');
}

function assertPaidForUnknownBilling(provider) {
  if (provider === 'gemini' || provider === 'runware' || provider === 'fal') {
    if (!runtime.paidGenerationAuthorized) {
      throw new AppError(
        `${provider} billing status is not verified as free. Enable Allow Paid Generation in Admin before this capability can run. No mock output was generated.`,
        402,
        'PAID_AUTH_REQUIRED'
      );
    }
  }
}

async function persistDataUrl(dataUrl, kind) {
  if (!dataUrl) return null;
  if (!isCloudinaryConfigured()) return dataUrl;
  if (dataUrl.startsWith('data:')) {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return dataUrl;
    const buffer = Buffer.from(match[2], 'base64');
    const uploaded = await uploadBuffer(buffer, {
      filename: `chat-${kind}`,
      folderSuffix: 'chat-outputs',
      resourceType: kind === 'video' ? 'video' : kind === 'audio' ? 'video' : 'image',
    });
    return uploaded.url;
  }
  return dataUrl;
}

async function detectIntent({ prompt, hasImage, hasDocument, allowGemini }) {
  const heuristic = detectIntentHeuristic({ prompt, hasImage, hasDocument });
  if (!allowGemini) return heuristic;
  try {
    const target = await resolveCapabilityTarget('chat');
    if (target.provider !== 'gemini') return heuristic;
    const gemini = getProvider('gemini');
    const raw = await gemini.classifyIntent({ prompt, hasImage, hasDocument });
    const capability = parseGeminiIntent(raw);
    if (capability) return { capability, source: 'gemini', confidence: 'high', raw };
  } catch {
    return { ...heuristic, geminiUnavailable: true };
  }
  return heuristic;
}

async function runCapability({
  userId,
  capability,
  prompt,
  files = [],
  options = {},
  conversationId,
}) {
  await ensureSignupGrant(userId);
  if (runtime.generationsPaused && !['chat', 'reasoning', 'code', 'document', 'image_understanding'].includes(capability)) {
    throw new AppError(runtime.pauseReason || 'Generations are paused', 503, 'GENERATIONS_PAUSED');
  }

  const target = await resolveCapabilityTarget(capability, {
    modelId: options.modelId,
    quality: options.quality,
    provider: options.provider,
    userId,
  });
  assertPaidForUnknownBilling(target.provider);
  const studioAsync = usesStudioJob(capability, target);
  const cost = await creditCostFor({ capability, model: target.model });
  const admin = await isAdminUserId(userId);
  const requestKey = options.clientRequestId || `${userId}:${Date.now()}:${capability}`;
  if (!studioAsync) {
    try {
      await reserveCredits({
        userId,
        amount: cost,
        idempotencyKey: `reserve:${requestKey}`,
        note: `${capability} reservation`,
      });
    } catch (err) {
      if (err.code === 'INSUFFICIENT_USER_CREDITS') {
        await prisma.providerConfigAudit.create({
          data: {
            action: 'credits.insufficient',
            details: { userId, capability, message: err.message },
          },
        });
      }
      throw err;
    }
  }

  try {
    const result = await executeCapability({
      userId,
      capability,
      prompt,
      files,
      options,
      target,
    });
    if (result.type === 'job') {
      await logAdminGeneration({
        userId,
        capability,
        provider: target.provider,
        model: target.modelId,
        jobId: result.jobId,
        estimatedCostUsd: result.job?.estimatedCostUsd ?? null,
        outcome: 'started',
      });
      return { ...result, capability, provider: target.provider, model: target.modelId, creditsCharged: 0, conversationId };
    }
    await captureCredits({
      userId,
      amount: cost,
      jobId: result.jobId || null,
      idempotencyKey: `capture:${requestKey}`,
    });
    await logAdminGeneration({
      userId,
      capability,
      provider: target.provider,
      model: target.modelId,
      outcome: 'succeeded',
    });
    return {
      ...result,
      capability,
      provider: target.provider,
      model: target.modelId,
      creditsCharged: admin ? 0 : cost,
      conversationId,
    };
  } catch (err) {
    if (!studioAsync) {
      await releaseCredits({
        userId,
        amount: cost,
        idempotencyKey: `release:${requestKey}`,
        note: err.message,
        type: 'refund',
      });
    }
    await logAdminGeneration({
      userId,
      capability,
      provider: target.provider,
      model: target.modelId,
      outcome: 'failed',
    });
    throw err;
  }
}

function usesStudioJob(capability, target) {
  if (['image_generation', 'image_edit', 'background_removal', 'upscale'].includes(capability)) {
    return target.provider !== 'gemini' && target.provider !== 'runware';
  }
  if (['text_to_video', 'image_to_video', 'video_audio'].includes(capability)) {
    return target.provider !== 'gemini' && target.provider !== 'runware';
  }
  return false;
}

async function executeCapability({ userId, capability, prompt, files, options, target }) {
  const imageFile = files.find((f) => f.kind === 'image');
  const docFile = files.find((f) => f.kind === 'document');

  if (['chat', 'reasoning', 'code', 'document', 'image_understanding'].includes(capability)) {
    if (target.provider !== 'gemini') {
      throw new AppError(
        `${capability} is routed to ${target.provider}, which has no chat adapter. Admin must route this capability to Gemini.`,
        503,
        'ADAPTER_MISSING'
      );
    }
    const gemini = getProvider('gemini');
    const chat = await gemini.chat({
      model: target.modelId,
      prompt,
      files: files.map((f) => ({
        kind: f.kind,
        mimeType: f.mimeType,
        base64: f.base64,
      })),
    });
    return { type: 'text', text: chat.text, interactionId: chat.interactionId };
  }

  if (capability === 'voice') {
    if (target.provider === 'gemini') {
      const gemini = getProvider('gemini');
      const speech = await gemini.generateSpeech({ prompt, model: target.modelId });
      const url = await persistDataUrl(speech.dataUrl, 'audio');
      return { type: 'audio', url, mimeType: speech.mimeType };
    }
    const voice = await generateVoiceover({
      text: prompt,
      language: options.voiceLanguage || 'en',
    });
    const url = await waitForReplicateAudio(voice.externalRequestId);
    return { type: 'audio', url, mimeType: 'audio/mpeg' };
  }

  if (capability === 'music') {
    if (target.provider === 'gemini') {
      const gemini = getProvider('gemini');
      const music = await gemini.generateMusic({ prompt, model: target.modelId });
      const url = await persistDataUrl(music.dataUrl, 'audio');
      return { type: 'audio', url, mimeType: music.mimeType };
    }
    const music = await generateMusic({ prompt, durationSec: options.durationSec || 10 });
    const url = await waitForReplicateAudio(music.externalRequestId);
    return { type: 'audio', url, mimeType: 'audio/mpeg' };
  }

  const mediaPrompt =
    capability === 'background_removal'
      ? `${prompt}\nRemove the background and keep the main subject. Return a clean cutout.`
      : capability === 'upscale'
        ? `${prompt}\nUpscale and enhance this image while preserving identity and details.`
        : prompt;

  if (['image_generation', 'image_edit', 'background_removal', 'upscale'].includes(capability)) {
    if (target.provider === 'gemini' || target.provider === 'runware') {
      const provider = getProvider(target.provider);
      const submitted = await provider.generateImage({
        prompt: mediaPrompt,
        model: target.modelId,
        inputImageUrl: imageFile?.url || options.inputImageUrl,
        inputImageBase64: imageFile?.base64,
        inputImageMimeType: imageFile?.mimeType,
      });
      const result = await provider.getJobResult(submitted.externalRequestId);
      const url = await persistDataUrl(result.outputs[0].url, 'image');
      return { type: 'image', url, externalRequestId: submitted.externalRequestId };
    }
    const verifiedCaps = findVerified(target.provider, target.modelId)?.capabilities;
    const textToImage = Boolean(
      verifiedCaps?.textToImage || target.model?.capabilities?.textToImage
    );
    if (!textToImage && !imageFile && !options.inputImageUrl) {
      throw new AppError(
        'The active image model requires an input image. Route text-to-image to a model that accepts text-only prompts, or upload an image.',
        400,
        'INPUT_IMAGE_REQUIRED'
      );
    }
    const job = await createGenerationJob({
      userId,
      type: 'image',
      prompt: mediaPrompt,
      inputImageUrl: imageFile?.url || options.inputImageUrl || null,
      aspectRatio: options.videoAspectRatio || options.aspectRatio,
      clientRequestId: options.clientRequestId,
      providerOverride: target.provider,
      modelOverride: target.modelId,
    });
    return { type: 'job', job, jobId: job.id };
  }

  if (['text_to_video', 'image_to_video', 'video_audio'].includes(capability)) {
    if (target.provider === 'gemini' || target.provider === 'runware') {
      const provider = getProvider(target.provider);
      const submitted = await provider.generateVideo({
        prompt,
        model: target.modelId,
        inputImageUrl: imageFile?.url || options.inputImageUrl,
        inputImageBase64: imageFile?.base64,
        inputImageMimeType: imageFile?.mimeType,
        durationSec: options.durationSec,
        resolution: options.resolution,
        videoAspectRatio: options.videoAspectRatio,
        generateAudio: capability === 'video_audio' || options.enableAudio !== false,
      });
      const result = await provider.getJobResult(submitted.externalRequestId);
      const url = await persistDataUrl(result.outputs[0].url, 'video');
      return { type: 'video', url, externalRequestId: submitted.externalRequestId };
    }
    const job = await createGenerationJob({
      userId,
      type: 'video',
      prompt,
      inputImageUrl: imageFile?.url || options.inputImageUrl || null,
      clientRequestId: options.clientRequestId,
      durationSec: options.durationSec || 8,
      videoSource: capability === 'text_to_video' && !imageFile ? 'text_to_video' : 'image_to_video',
      enableAudio: capability === 'video_audio' ? true : options.enableAudio !== false,
      resolution: options.resolution || '720p',
      videoAspectRatio: options.videoAspectRatio || '16:9',
      providerOverride: target.provider,
      modelOverride: target.modelId,
    });
    return { type: 'job', job, jobId: job.id };
  }

  throw new AppError(`Unsupported capability ${capability}`, 400, 'UNSUPPORTED_CAPABILITY');
}

async function ensureConversation(userId, conversationId, titleHint) {
  if (conversationId) {
    const existing = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
    });
    if (!existing) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
    return existing;
  }
  return prisma.conversation.create({
    data: {
      userId,
      title: String(titleHint || 'New chat').slice(0, 80),
      model: 'gemini-3.5-flash-lite',
    },
  });
}

module.exports = {
  detectIntent,
  runCapability,
  ensureConversation,
};
