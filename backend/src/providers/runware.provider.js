'use strict';

const crypto = require('crypto');
const { resolveActiveCredential, envModel } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');
const { mapProviderError } = require('./errors');

const RUNWARE_URL = 'https://api.runware.ai/v1';
const resultStore = new Map();

async function runwareRequest(apiKey, tasks) {
  const res = await fetch(RUNWARE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(tasks),
  });
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const message =
      body?.errors?.[0]?.message || body?.error || `Runware HTTP ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  if (Array.isArray(body.errors) && body.errors.length && !(body.data || []).length) {
    throw new Error(body.errors[0].message || 'Runware task failed');
  }
  return body;
}

class RunwareProvider {
  constructor(apiKey) {
    const key = apiKey || resolveActiveCredential('runware').token;
    if (!key) {
      throw new Error('Runware API key required (Admin Configuration or RUNWARE_API_KEY env).');
    }
    this.name = 'runware';
    this.apiKey = key;
    this.completesSynchronously = true;
  }

  get imageModel() {
    return envModel('runware', 'image');
  }

  get videoModel() {
    return envModel('runware', 'video');
  }

  async ping() {
    const body = await runwareRequest(this.apiKey, [
      { taskType: 'authentication', apiKey: this.apiKey },
    ]);
    return body;
  }

  async generateImage(input) {
    const model = input.model || this.imageModel;
    if (!model) {
      throw new AppError('No Runware image model configured', 400, 'MODEL_NOT_CONFIGURED');
    }
    const taskUUID = crypto.randomUUID();
    const task = {
      taskType: 'imageInference',
      taskUUID,
      model,
      positivePrompt: String(input.prompt || ''),
      width: input.width || 1024,
      height: input.height || 1024,
      numberResults: 1,
      deliveryMethod: 'sync',
    };
    if (input.inputImageUrl) {
      task.seedImage = input.inputImageUrl;
    }
    try {
      const body = await runwareRequest(this.apiKey, [task]);
      const imageURL = body?.data?.[0]?.imageURL;
      if (!imageURL) {
        throw new AppError(
          'Runware returned no image URL. No mock image was substituted.',
          502,
          'EMPTY_PROVIDER_RESULT'
        );
      }
      resultStore.set(taskUUID, {
        status: 'succeeded',
        outputs: [{ url: imageURL, mediaType: 'image' }],
        model,
      });
      return {
        externalRequestId: taskUUID,
        model,
        provider: 'runware',
        status: 'succeeded',
        rawStatus: 'success',
      };
    } catch (err) {
      throw mapProviderError(err, 'runware');
    }
  }

  async generateVideo(input) {
    const model = input.model || this.videoModel;
    if (!model) {
      throw new AppError(
        'No Runware video model is configured. Admin must set a verified Runware video model ID before video jobs can run.',
        400,
        'MODEL_NOT_CONFIGURED'
      );
    }
    const taskUUID = crypto.randomUUID();
    const task = {
      taskType: 'videoInference',
      taskUUID,
      model,
      positivePrompt: String(input.prompt || ''),
      duration: Number(input.durationSec) || 5,
      deliveryMethod: 'sync',
    };
    if (input.inputImageUrl) {
      task.frameImages = [{ inputImage: input.inputImageUrl }];
    }
    try {
      const body = await runwareRequest(this.apiKey, [task]);
      const videoURL = body?.data?.[0]?.videoURL || body?.data?.[0]?.outputURL;
      if (!videoURL) {
        throw new AppError(
          'Runware returned no video URL. No mock video was substituted.',
          502,
          'EMPTY_PROVIDER_RESULT'
        );
      }
      resultStore.set(taskUUID, {
        status: 'succeeded',
        outputs: [{ url: videoURL, mediaType: 'video' }],
        model,
      });
      return {
        externalRequestId: taskUUID,
        model,
        provider: 'runware',
        status: 'succeeded',
        rawStatus: 'success',
      };
    } catch (err) {
      throw mapProviderError(err, 'runware');
    }
  }

  async getJobStatus(externalRequestId) {
    const stored = resultStore.get(externalRequestId);
    if (!stored) {
      return {
        externalRequestId,
        status: 'failed',
        error: 'Runware result expired from process memory. Retry the generation.',
      };
    }
    return { externalRequestId, status: stored.status };
  }

  async getJobResult(externalRequestId) {
    const stored = resultStore.get(externalRequestId);
    if (!stored) {
      throw new AppError(
        'Runware result expired from process memory. Retry the generation.',
        502,
        'PROVIDER_RESULT_EXPIRED'
      );
    }
    return { externalRequestId, status: stored.status, outputs: stored.outputs };
  }

  async cancelJob() {
    return {
      canceled: false,
      note: 'Runware jobs complete in-process. There is no remote prediction to cancel after submit.',
    };
  }
}

module.exports = { RunwareProvider, runwareRequest };
