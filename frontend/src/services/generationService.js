import api from './api';

/**
 * Frontend stays provider-agnostic: it only talks to /generations.
 * Provider name/model come back on the job for display only.
 */
export async function createGeneration({ type, prompt, file, inputImageUrl, clientRequestId }) {
  const form = new FormData();
  form.append('type', type);
  form.append('prompt', prompt);
  if (clientRequestId) form.append('clientRequestId', clientRequestId);
  if (inputImageUrl) form.append('inputImageUrl', inputImageUrl);
  if (file) form.append('image', file);

  const { data } = await api.post('/generations', form);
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
