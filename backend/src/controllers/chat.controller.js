'use strict';

const { z } = require('zod');
const { prisma } = require('../config/db');
const { ok } = require('../utils/response');
const { AppError } = require('../utils/AppError');
const { uploadBuffer } = require('../services/cloudinary.service');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { detectIntent, runCapability, ensureConversation } = require('../services/orchestrator.service');
const { getWallet, listTransactions, ensureSignupGrant } = require('../services/credits.service');
const { getCapabilityRouting, capabilityReady, listModelsForCapability } = require('../services/capabilityRouting.service');
const { hasCredential } = require('../config/configResolver');
const { CAPABILITY_LABELS } = require('../config/capabilities');
const { runtime } = require('../config/runtime');

const sendSchema = z.object({
  prompt: z.string().min(1).max(8000),
  conversationId: z.string().optional(),
  capability: z.string().optional(),
  clientRequestId: z.string().max(128).optional(),
  durationSec: z.coerce.number().int().optional(),
  enableAudio: z.preprocess((v) => v === true || v === 'true', z.boolean().optional()),
  resolution: z.string().optional(),
  videoAspectRatio: z.string().optional(),
  voiceLanguage: z.enum(['en', 'bn', 'hi']).optional(),
  quality: z.string().optional(),
  modelId: z.string().max(200).optional(),
  provider: z.string().max(40).optional(),
  inputImageUrl: z.string().url().optional(),
});

function fileKind(file) {
  if (!file) return null;
  if (file.mimetype.startsWith('image/')) return 'image';
  if (file.mimetype === 'application/pdf' || file.mimetype.startsWith('text/')) return 'document';
  return null;
}

async function toAttachment(file) {
  const kind = fileKind(file);
  if (!kind) throw new AppError('Only image, PDF, or text uploads are allowed', 400, 'UPLOAD_TYPE');
  let url = null;
  if (kind === 'image' && isCloudinaryConfigured()) {
    const uploaded = await uploadBuffer(file.buffer, {
      filename: file.originalname || 'upload',
      folderSuffix: 'chat-inputs',
      resourceType: 'image',
    });
    url = uploaded.url;
  }
  return {
    kind,
    mimeType: file.mimetype,
    name: file.originalname,
    url,
    base64: file.buffer.toString('base64'),
  };
}

async function listConversations(req, res) {
  const conversations = await prisma.conversation.findMany({
    where: { userId: req.user.id },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });
  return ok(res, { conversations });
}

async function withJobOutputs(messages, userId) {
  const ids = [...new Set(messages.map((message) => message.generationJobId).filter(Boolean))];
  if (!ids.length) return messages;
  const jobs = await prisma.generationJob.findMany({
    where: { id: { in: ids }, userId },
    select: {
      id: true,
      type: true,
      status: true,
      error: true,
      cloudinaryUrls: true,
      outputUrls: true,
      progress: true,
    },
  });
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  return messages.map((message) => {
    const job = message.generationJobId ? jobsById.get(message.generationJobId) : null;
    if (!job) return message;
    const url = job.cloudinaryUrls?.[0] || job.outputUrls?.[0] || '';
    const metadata = {
      ...(message.metadata || {}),
      jobStatus: job.status,
      jobError: job.error || null,
      jobProgress: job.progress || null,
    };
    if (job.status === 'succeeded' && url) {
      metadata.attachments = [{ kind: job.type === 'video' ? 'video' : job.type === 'audio' ? 'audio' : 'image', url }];
      const started = /^Generation started/i.test(message.content || '');
      return {
        ...message,
        content: started ? (job.type === 'video' ? 'Here is your video.' : 'Here is your image.') : message.content,
        metadata,
      };
    }
    if (job.status === 'failed' || job.status === 'canceled') {
      return {
        ...message,
        content: job.error || message.content,
        metadata,
      };
    }
    return { ...message, metadata };
  });
}

async function getConversation(req, res) {
  const conversation = await prisma.conversation.findFirst({
    where: { id: req.params.id, userId: req.user.id },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  if (!conversation) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
  const messages = await withJobOutputs(conversation.messages, req.user.id);
  return ok(res, { conversation: { ...conversation, messages } });
}

async function createConversation(req, res) {
  const conversation = await prisma.conversation.create({
    data: {
      userId: req.user.id,
      title: String(req.body?.title || 'New chat').slice(0, 80),
      model: String(req.body?.model || 'gemini-3.5-flash-lite'),
    },
  });
  return ok(res, { conversation }, 201);
}

async function sendMessage(req, res) {
  const body = sendSchema.parse(req.body);
  const { isAdminRole } = require('../services/adminAccess.service');
  if (body.provider && !isAdminRole(req.user.role)) {
    throw new AppError('Only an admin can choose a provider.', 403, 'FORBIDDEN');
  }
  const files = [];
  for (const file of req.files || []) {
    files.push(await toAttachment(file));
  }
  const hasImage = files.some((f) => f.kind === 'image');
  const hasDocument = files.some((f) => f.kind === 'document');
  const intent = body.capability
    ? { capability: body.capability, source: 'user', confidence: 'high' }
    : await detectIntent({
        prompt: body.prompt,
        hasImage,
        hasDocument,
        allowGemini: hasCredential('gemini') && runtime.paidGenerationAuthorized,
      });

  const conversation = await ensureConversation(req.user.id, body.conversationId, body.prompt);
  await prisma.chatMessage.create({
    data: {
      conversationId: conversation.id,
      role: 'user',
      content: body.prompt,
      kind: files[0]?.kind || 'text',
      attachmentName: files[0]?.name || null,
      metadata: {
        capability: intent.capability,
        attachments: files.map((f) => ({ kind: f.kind, name: f.name, url: f.url, mimeType: f.mimeType })),
      },
    },
  });

  let result;
  try {
    result = await runCapability({
      userId: req.user.id,
      capability: intent.capability,
      prompt: body.prompt,
      files,
      conversationId: conversation.id,
      options: body,
    });
  } catch (err) {
    const message = await prisma.chatMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: err.message || 'The request could not be completed.',
        kind: 'text',
        metadata: {
          capability: intent.capability,
          failed: true,
        },
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        updatedAt: new Date(),
        title: conversation.title === 'New chat' ? body.prompt.slice(0, 80) : conversation.title,
      },
    });
    const wallet = await getWallet(req.user.id);
    return ok(res, {
      conversationId: conversation.id,
      intent,
      result: { failed: true, error: err.message || 'The request could not be completed.' },
      message,
      wallet: { ...wallet, adminExempt: isAdminRole(req.user.role) },
    });
  }

  const assistantText =
    result.text ||
    (result.url ? `Generated ${result.type}: ${result.url}` : result.job ? `Generation started (${result.job.id}).` : 'Done.');

  const message = await prisma.chatMessage.create({
    data: {
      conversationId: conversation.id,
      role: 'assistant',
      content: assistantText,
      kind: result.type || 'text',
      model: result.model || null,
      creditsCharged: result.creditsCharged || 0,
      generationJobId: result.jobId || null,
      metadata: {
        capability: intent.capability,
        attachments: result.url ? [{ kind: result.type, url: result.url }] : [],
      },
    },
  });
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { updatedAt: new Date(), title: conversation.title === 'New chat' ? body.prompt.slice(0, 80) : conversation.title },
  });

  const wallet = await getWallet(req.user.id);
  return ok(res, {
    conversationId: conversation.id,
    intent,
    result,
    message,
    wallet: { ...wallet, adminExempt: isAdminRole(req.user.role) },
  });
}

async function wallet(req, res) {
  await ensureSignupGrant(req.user.id);
  const { isAdminRole } = require('../services/adminAccess.service');
  const data = await getWallet(req.user.id);
  const transactions = await listTransactions(req.user.id);
  return ok(res, {
    wallet: { ...data, adminExempt: isAdminRole(req.user.role) },
    transactions,
  });
}

async function capabilities(_req, res) {
  const routing = await getCapabilityRouting();
  const items = Object.entries(routing).map(([capability, target]) => ({
    capability,
    label: CAPABILITY_LABELS[capability] || capability,
    provider: target.provider,
    modelId: target.modelId,
    ready: capabilityReady(target),
    credentialConfigured: hasCredential(target.provider),
  }));
  return ok(res, { capabilities: items, paidGenerationAuthorized: runtime.paidGenerationAuthorized });
}

async function chatModels(req, res) {
  const { isAdminRole } = require('../services/adminAccess.service');
  const capability = String(req.query.capability || 'chat');
  const quality = req.query.quality ? String(req.query.quality) : undefined;
  const provider = req.query.provider ? String(req.query.provider) : undefined;
  const data = await listModelsForCapability(capability, {
    quality,
    provider: isAdminRole(req.user.role) ? provider : undefined,
    admin: isAdminRole(req.user.role),
  });
  return ok(res, data);
}

module.exports = {
  listConversations,
  getConversation,
  createConversation,
  sendMessage,
  wallet,
  capabilities,
  chatModels,
};
