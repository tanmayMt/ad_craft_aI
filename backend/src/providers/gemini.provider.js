'use strict';

const { GoogleGenAI } = require('@google/genai');
const { resolveActiveCredential, envModel } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');
const { mapProviderError } = require('./errors');

const resultStore = new Map();

function clientFor(apiKey) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta' },
  });
}

function defaultMime(kind) {
  if (kind === 'video') return 'video/mp4';
  if (kind === 'audio') return 'audio/wav';
  return 'image/png';
}

function encodeMediaData(raw) {
  if (!raw) return null;
  if (Buffer.isBuffer(raw)) return raw.toString('base64');
  if (raw instanceof Uint8Array) return Buffer.from(raw).toString('base64');
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const dataUrl = trimmed.match(/^data:([^;]+);base64,(.+)$/);
    return dataUrl ? dataUrl[2] : trimmed;
  }
  return null;
}

function mimeFromPart(part, kind) {
  const inline = part?.inlineData || part?.inline_data;
  return (
    part?.mime_type ||
    part?.mimeType ||
    inline?.mimeType ||
    inline?.mime_type ||
    defaultMime(kind)
  );
}

function partMatchesKind(part, kind) {
  if (!part || typeof part !== 'object') return false;
  const mime = String(mimeFromPart(part, kind) || '').toLowerCase();
  if (part.type === kind) return true;
  if (kind === 'image' && mime.startsWith('image/')) return true;
  if (kind === 'video' && mime.startsWith('video/')) return true;
  if (kind === 'audio' && mime.startsWith('audio/')) return true;
  return false;
}

function mediaFromPart(part, kind) {
  if (!partMatchesKind(part, kind) && !(part?.data || part?.inlineData || part?.inline_data)) {
    return null;
  }
  if (part?.type && part.type !== kind && !partMatchesKind(part, kind)) return null;
  const inline = part.inlineData || part.inline_data;
  const data = encodeMediaData(part.data ?? inline?.data);
  if (!data) {
    const uri = part.uri || part.file_uri || part.fileUri || null;
    return uri ? { data: null, mimeType: mimeFromPart(part, kind), uri } : null;
  }
  return { data, mimeType: mimeFromPart(part, kind), uri: null };
}

function collectParts(interaction) {
  const parts = [];
  if (!interaction || typeof interaction !== 'object') return parts;
  if (interaction.output_image) parts.push(interaction.output_image);
  if (interaction.outputImage) parts.push(interaction.outputImage);
  if (interaction.output_video) parts.push(interaction.output_video);
  if (interaction.outputVideo) parts.push(interaction.outputVideo);
  if (interaction.output_audio) parts.push(interaction.output_audio);
  if (interaction.outputAudio) parts.push(interaction.outputAudio);
  const steps = interaction.steps || interaction.outputs || [];
  for (const step of steps) {
    const content = step?.content || step?.contents || [];
    if (Array.isArray(content)) parts.push(...content);
    else if (content) parts.push(content);
  }
  const candidates = interaction.candidates || [];
  for (const candidate of candidates) {
    const candidateParts = candidate?.content?.parts || [];
    parts.push(...candidateParts);
  }
  return parts;
}

function mediaFromInteraction(interaction, kind) {
  if (!interaction) return null;
  for (const part of collectParts(interaction)) {
    const media = mediaFromPart(part, kind);
    if (media?.data || media?.uri) return media;
  }
  return null;
}

function googleMediaHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return (
    host === 'generativelanguage.googleapis.com' ||
    host === 'storage.googleapis.com' ||
    host.endsWith('.googleusercontent.com') ||
    host.endsWith('.googleapis.com')
  );
}

async function materializeMedia(media, apiKey) {
  if (!media) return null;
  if (media.data) return media;
  if (!media.uri) return null;
  let parsed;
  try {
    parsed = new URL(media.uri);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !googleMediaHost(parsed.hostname)) {
    throw new AppError(
      'Gemini returned a media URI from an unexpected host. No mock media was substituted.',
      502,
      'EMPTY_PROVIDER_RESULT'
    );
  }
  const res = await fetch(parsed.toString(), {
    headers: apiKey ? { 'x-goog-api-key': apiKey } : undefined,
  });
  if (!res.ok) {
    throw new AppError(
      `Gemini media download failed with HTTP ${res.status}. No mock media was substituted.`,
      502,
      'EMPTY_PROVIDER_RESULT'
    );
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) return null;
  return {
    data: buffer.toString('base64'),
    mimeType: media.mimeType || res.headers.get('content-type') || defaultMime('image'),
    uri: media.uri,
  };
}

function emptyMediaMessage(kind, interaction) {
  const text = textFromInteraction(interaction);
  const status = interaction?.status || 'completed';
  const detail = text ? ` Provider text: ${text.slice(0, 280)}` : '';
  return `Gemini ${kind} generation returned no ${kind} bytes (status: ${status}).${detail} No mock ${kind} was substituted.`;
}

function textFromInteraction(interaction) {
  if (!interaction) return '';
  if (interaction.output_text) return String(interaction.output_text);
  const steps = interaction.steps || [];
  const chunks = [];
  for (const step of steps) {
    if (step.type && step.type !== 'model_output') continue;
    for (const part of step.content || []) {
      if (part?.text) chunks.push(part.text);
    }
  }
  return chunks.join('\n').trim();
}

class GeminiProvider {
  constructor(apiKey) {
    const key = apiKey || resolveActiveCredential('gemini').token;
    if (!key) {
      throw new Error('Google Gemini API key required (Admin Configuration or GEMINI_API_KEY env).');
    }
    this.name = 'gemini';
    this.apiKey = key;
    this.client = clientFor(key);
    this.completesSynchronously = true;
  }

  get imageModel() {
    return envModel('gemini', 'image');
  }

  get videoModel() {
    return envModel('gemini', 'video');
  }

  async listModels() {
    try {
      const pager = await this.client.models.list();
      const models = [];
      for await (const model of pager) {
        models.push({
          name: model.name,
          id: String(model.name || '').replace(/^models\//, '') || model.baseModelId || model.id,
          displayName: model.displayName || model.name,
          description: model.description || '',
          supportedGenerationMethods: model.supportedGenerationMethods || [],
          inputTokenLimit: model.inputTokenLimit || null,
          outputTokenLimit: model.outputTokenLimit || null,
        });
      }
      return models;
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async verifyModel(modelId) {
    const models = await this.listModels();
    const found = models.find(
      (m) => m.id === modelId || m.name === modelId || m.name === `models/${modelId}`
    );
    return {
      available: Boolean(found),
      model: found || null,
      checkedAt: new Date().toISOString(),
    };
  }

  async chat({ model, prompt, history = [], files = [], previousInteractionId = null }) {
    const modelId = model || envModel('gemini', 'chat');
    const input = [];
    if (history.length) {
      for (const turn of history) {
        input.push({
          type: turn.role === 'assistant' ? 'model_output' : 'user_input',
          content: [{ type: 'text', text: String(turn.content || '') }],
        });
      }
    }
    const content = [{ type: 'text', text: String(prompt || '') }];
    for (const file of files) {
      content.push({
        type: file.kind === 'document' ? 'document' : 'image',
        mime_type: file.mimeType,
        data: file.base64,
      });
    }
    input.push({ type: 'user_input', content });

    try {
      const interaction = await this.client.interactions.create({
        model: modelId,
        input: history.length || files.length ? input : String(prompt || ''),
        previous_interaction_id: previousInteractionId || undefined,
      });
      const text = textFromInteraction(interaction);
      if (!text) {
        throw new AppError(
          'Gemini returned an empty chat response. No mock text was substituted.',
          502,
          'EMPTY_PROVIDER_RESULT'
        );
      }
      return {
        text,
        interactionId: interaction.id || null,
        model: modelId,
        rawStatus: interaction.status || 'completed',
      };
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async classifyIntent({ prompt, hasImage, hasDocument }) {
    const result = await this.chat({
      model: envModel('gemini', 'chat'),
      prompt:
        'Classify the user request into exactly one capability token and reply with only that token.\n' +
        'Tokens: CHAT, REASONING, CODE, DOCUMENT, IMAGE_UNDERSTANDING, IMAGE_GENERATION, IMAGE_EDIT, TEXT_TO_VIDEO, IMAGE_TO_VIDEO, VIDEO_AUDIO, VOICE, MUSIC, BACKGROUND_REMOVAL, UPSCALE.\n' +
        `Has image: ${hasImage ? 'yes' : 'no'}. Has document: ${hasDocument ? 'yes' : 'no'}.\n` +
        `User request: ${prompt}`,
    });
    return result.text;
  }

  async generateImage(input) {
    const model = input.model || this.imageModel;
    const parts = [{ type: 'text', text: String(input.prompt || '') }];
    if (input.inputImageBase64) {
      parts.push({
        type: 'image',
        mime_type: input.inputImageMimeType || 'image/png',
        data: input.inputImageBase64,
      });
    }
    try {
      const interaction = await this.client.interactions.create({
        model,
        input: parts.length === 1 ? input.prompt : parts,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          image_size: input.imageSize || '1K',
          aspect_ratio: input.aspectRatio || input.videoAspectRatio || undefined,
          delivery: 'inline',
        },
      });
      let media = await materializeMedia(mediaFromInteraction(interaction, 'image'), this.apiKey);
      if (!media?.data) {
        media = await this.generateImageViaGenerateContent(input, model);
      }
      if (!media?.data) {
        throw new AppError(emptyMediaMessage('image', interaction), 502, 'EMPTY_PROVIDER_RESULT');
      }
      const id = interaction.id || `gemini-image-${Date.now()}`;
      const dataUrl = `data:${media.mimeType};base64,${media.data}`;
      resultStore.set(id, {
        status: 'succeeded',
        outputs: [{ url: dataUrl, mediaType: 'image', contentType: media.mimeType }],
        model,
      });
      return {
        externalRequestId: id,
        model,
        provider: 'gemini',
        status: 'succeeded',
        rawStatus: interaction.status || 'completed',
      };
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async generateImageViaGenerateContent(input, model) {
    const parts = [{ text: String(input.prompt || '') }];
    if (input.inputImageBase64) {
      parts.push({
        inlineData: {
          mimeType: input.inputImageMimeType || 'image/png',
          data: input.inputImageBase64,
        },
      });
    }
    const response = await this.client.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          imageSize: input.imageSize || '1K',
          aspectRatio: input.aspectRatio || input.videoAspectRatio || undefined,
        },
      },
    });
    return materializeMedia(mediaFromInteraction(response, 'image'), this.apiKey);
  }

  async generateVideo(input) {
    const model = input.model || this.videoModel;
    const duration = Math.min(15, Math.max(3, Number(input.durationSec) || 8));
    const parts = [];
    if (input.inputImageBase64) {
      parts.push({
        type: 'image',
        mime_type: input.inputImageMimeType || 'image/jpeg',
        data: input.inputImageBase64,
      });
    }
    parts.push({ type: 'text', text: String(input.prompt || '') });
    try {
      const interaction = await this.client.interactions.create({
        model,
        input: parts.length === 1 ? input.prompt : parts,
        response_format: {
          type: 'video',
          aspect_ratio: input.videoAspectRatio === '9:16' ? '9:16' : '16:9',
          resolution: input.resolution === '4k' ? '4k' : input.resolution === '1080p' ? '1080p' : '720p',
          duration: `${duration}s`,
        },
      });
      const media = await materializeMedia(mediaFromInteraction(interaction, 'video'), this.apiKey);
      if (!media?.data) {
        throw new AppError(emptyMediaMessage('video', interaction), 502, 'EMPTY_PROVIDER_RESULT');
      }
      const id = interaction.id || `gemini-video-${Date.now()}`;
      resultStore.set(id, {
        status: 'succeeded',
        outputs: [{ url: `data:${media.mimeType};base64,${media.data}`, mediaType: 'video', contentType: media.mimeType }],
        model,
      });
      return {
        externalRequestId: id,
        model,
        provider: 'gemini',
        status: 'succeeded',
        rawStatus: interaction.status || 'completed',
      };
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async generateSpeech({ prompt, model, voice = 'Kore' }) {
    const modelId = model || envModel('gemini', 'audio');
    try {
      const interaction = await this.client.interactions.create({
        model: modelId,
        input: [
          {
            type: 'user_input',
            content: [{ type: 'text', text: String(prompt || '') }],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice }] },
      });
      const media = await materializeMedia(mediaFromInteraction(interaction, 'audio'), this.apiKey);
      if (!media?.data) {
        throw new AppError(emptyMediaMessage('audio', interaction), 502, 'EMPTY_PROVIDER_RESULT');
      }
      return {
        dataUrl: `data:${media.mimeType};base64,${media.data}`,
        mimeType: media.mimeType,
        model: modelId,
        interactionId: interaction.id || null,
      };
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async generateMusic({ prompt, model }) {
    const modelId = model || envModel('gemini', 'music');
    try {
      const interaction = await this.client.interactions.create({
        model: modelId,
        input: String(prompt || ''),
        store: false,
        response_format: { type: 'audio' },
      });
      const media = await materializeMedia(mediaFromInteraction(interaction, 'audio'), this.apiKey);
      if (!media?.data) {
        throw new AppError(emptyMediaMessage('audio', interaction), 502, 'EMPTY_PROVIDER_RESULT');
      }
      return {
        dataUrl: `data:${media.mimeType};base64,${media.data}`,
        mimeType: media.mimeType,
        model: modelId,
        interactionId: interaction.id || null,
      };
    } catch (err) {
      throw mapProviderError(err, 'gemini');
    }
  }

  async getJobStatus(externalRequestId) {
    const stored = resultStore.get(externalRequestId);
    if (!stored) {
      return {
        externalRequestId,
        status: 'failed',
        error: 'Gemini result expired from process memory. Retry the generation.',
      };
    }
    return { externalRequestId, status: stored.status, rawStatus: stored.status };
  }

  async getJobResult(externalRequestId) {
    const stored = resultStore.get(externalRequestId);
    if (!stored) {
      throw new AppError(
        'Gemini result expired from process memory. Retry the generation.',
        502,
        'PROVIDER_RESULT_EXPIRED'
      );
    }
    return {
      externalRequestId,
      status: stored.status,
      outputs: stored.outputs,
    };
  }

  async cancelJob() {
    return {
      canceled: false,
      note: 'Gemini jobs complete in-process. There is no remote prediction to cancel after submit.',
    };
  }
}

module.exports = {
  GeminiProvider,
  clientFor,
  mediaFromInteraction,
  mediaFromPart,
};
