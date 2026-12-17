import api from './api';

/**
 * Frontend stays provider-agnostic: it only talks to /generations.
 */
export async function createGeneration(payload) {
  const {
    type,
    prompt,
    file,
    inputImageUrl,
    clientRequestId,
    videoMode,
    durationSec,
    videoSource,
    enableAudio,
    enableMusic,
    enableVoiceover,
    voiceLanguage,
    voiceScript,
    musicPrompt,
    resolution,
    videoAspectRatio,
    provider,
    modelId,
  } = payload;

  const form = new FormData();
  form.append('type', type);
  form.append('prompt', prompt);
  if (clientRequestId) form.append('clientRequestId', clientRequestId);
  if (inputImageUrl) form.append('inputImageUrl', inputImageUrl);
  if (file) form.append('image', file);
  if (videoMode) form.append('videoMode', videoMode);
  if (durationSec != null) form.append('durationSec', String(durationSec));
  if (videoSource) form.append('videoSource', videoSource);
  if (enableAudio != null) form.append('enableAudio', String(enableAudio));
  if (enableMusic != null) form.append('enableMusic', String(enableMusic));
  if (enableVoiceover != null) form.append('enableVoiceover', String(enableVoiceover));
  if (voiceLanguage) form.append('voiceLanguage', voiceLanguage);
  if (voiceScript) form.append('voiceScript', voiceScript);
  if (musicPrompt) form.append('musicPrompt', musicPrompt);
  if (resolution) form.append('resolution', resolution);
  if (videoAspectRatio) form.append('videoAspectRatio', videoAspectRatio);
  if (provider) form.append('provider', provider);
  if (modelId) form.append('modelId', modelId);

  const { data } = await api.post('/generations', form);
  return data.data.job;
}

export async function estimatePromoVideo(body) {
  const { data } = await api.post('/generations/promo/estimate', body);
  return data.data;
}

export async function retryPromoScenes(id) {
  const { data } = await api.post(`/generations/${id}/retry-scenes`);
  return data.data.job;
}

export async function cancelGeneration(id) {
  const { data } = await api.post(`/generations/${id}/cancel`);
  return data.data.job;
}

export async function getGeneration(id, { refresh = true } = {}) {
  const { data } = await api.get(`/generations/${id}`, {
    params: refresh ? { refresh: 1 } : undefined,
  });
  return data.data.job;
}

export async function listGenerations({ type, limit } = {}) {
  const { data } = await api.get('/generations', { params: { type, limit } });
  return data.data.jobs;
}

export async function getUsage() {
  const { data } = await api.get('/generations/usage');
  return data.data.usage;
}

export async function getProviderMeta() {
  const { data } = await api.get('/generations/provider');
  return data.data;
}
