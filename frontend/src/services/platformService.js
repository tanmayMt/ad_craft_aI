import api from './api';

export async function listConversations() {
  const { data } = await api.get('/chat/conversations');
  return data.data.conversations;
}

export async function getConversation(id) {
  const { data } = await api.get(`/chat/conversations/${id}`);
  return data.data.conversation;
}

export async function sendChatMessage(payload, { signal } = {}) {
  const form = new FormData();
  form.append('prompt', payload.prompt);
  if (payload.conversationId) form.append('conversationId', payload.conversationId);
  if (payload.capability) form.append('capability', payload.capability);
  if (payload.clientRequestId) form.append('clientRequestId', payload.clientRequestId);
  if (payload.durationSec) form.append('durationSec', String(payload.durationSec));
  if (payload.enableAudio != null) form.append('enableAudio', String(payload.enableAudio));
  if (payload.resolution) form.append('resolution', payload.resolution);
  if (payload.videoAspectRatio) form.append('videoAspectRatio', payload.videoAspectRatio);
  if (payload.voiceLanguage) form.append('voiceLanguage', payload.voiceLanguage);
  if (payload.quality) form.append('quality', payload.quality);
  if (payload.modelId) form.append('modelId', payload.modelId);
  if (payload.provider) form.append('provider', payload.provider);
  if (payload.inputImageUrl) form.append('inputImageUrl', payload.inputImageUrl);
  for (const file of payload.files || []) form.append('files', file);
  const { data } = await api.post('/chat/messages', form, { signal });
  return data.data;
}

export async function getCapabilities() {
  const { data } = await api.get('/chat/capabilities');
  return data.data;
}

export async function listChatModels({ capability, quality, provider } = {}) {
  const { data } = await api.get('/chat/models', { params: { capability, quality, provider } });
  return data.data;
}

export async function getWallet() {
  const { data } = await api.get('/wallet');
  return data.data;
}

export async function listPlans() {
  const { data } = await api.get('/plans');
  return data.data;
}

export async function createCheckout(body) {
  const { data } = await api.post('/billing/checkout', body);
  return data.data;
}

export async function verifyCheckout(body) {
  const { data } = await api.post('/billing/verify', body);
  return data.data;
}

export async function billingHistory() {
  const { data } = await api.get('/billing/history');
  return data.data;
}

export async function cancelBilling() {
  const { data } = await api.post('/billing/cancel');
  return data.data;
}

export async function listTemplates() {
  const { data } = await api.get('/templates');
  return data.data.templates;
}

export async function getProfile() {
  const { data } = await api.get('/profile');
  return data.data.user;
}

export async function updateProfile(name) {
  const { data } = await api.patch('/profile', { name });
  return data.data.user;
}

export async function adminPlatform(path, options = {}) {
  const { data } = await api({ url: `/admin/platform${path}`, ...options });
  return data.data;
}

export function subscribeJobEvents(jobId, onEvent) {
  const token = localStorage.getItem('adcraft_token');
  const controller = new AbortController();
  (async () => {
    const res = await fetch(`/api/generations/${jobId}/events`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    });
    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        const line = part.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        try {
          onEvent(JSON.parse(line.slice(6)));
        } catch {
          /* ignore malformed event */
        }
      }
    }
  })().catch(() => {});
  return () => controller.abort();
}
