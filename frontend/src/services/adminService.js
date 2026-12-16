import api from './api';

export async function getAdminSettings() {
  const { data } = await api.get('/admin/settings');
  return data.data.settings;
}

export async function updateAdminSettings(patch) {
  const { data } = await api.patch('/admin/settings', patch);
  return data.data.settings;
}

export async function getUsageDashboard() {
  const { data } = await api.get('/admin/usage-dashboard');
  return data.data;
}

export async function syncUsageDashboard() {
  const { data } = await api.post('/admin/usage-dashboard/sync');
  return data.data;
}

export async function listAdminUsers() {
  const { data } = await api.get('/admin/users');
  return data.data.users;
}

export async function updateUserLimits(userId, patch) {
  const { data } = await api.patch(`/admin/users/${userId}/limits`, patch);
  return data.data.user;
}

export async function getProviderConfig() {
  const { data } = await api.get('/admin/providers');
  return data.data;
}

export async function updateProviderRouting(patch) {
  const { data } = await api.patch('/admin/providers/routing', patch);
  return data.data;
}

export async function testProviderConnection(provider) {
  const { data } = await api.post(`/admin/providers/${provider}/test`);
  return data.data.result;
}

export async function upsertAdminModel(body) {
  const { data } = await api.put('/admin/models', body);
  return data.data.model;
}

export async function setAdminModelEnabled(id, enabled) {
  const { data } = await api.patch(`/admin/models/${id}/enabled`, { enabled });
  return data.data.model;
}

export async function deleteAdminModel(id) {
  const { data } = await api.delete(`/admin/models/${id}`);
  return data.data;
}

export async function getCredentialsStatus() {
  const { data } = await api.get('/admin/credentials');
  return data.data.credentials;
}

/** Test candidate credential without saving (pass value), or test active credential. */
export async function testProviderCredential(provider, value) {
  const { data } = await api.post(`/admin/providers/${provider}/test`, value ? { value } : {});
  return data.data.result;
}

export async function saveProviderCredential(provider, value) {
  const { data } = await api.put(`/admin/credentials/${provider}`, { value });
  return data.data;
}

export async function restoreCredentialEnv(provider) {
  const { data } = await api.post(`/admin/credentials/${provider}/restore-env`);
  return data.data;
}

export async function removeDatabaseCredential(provider) {
  const { data } = await api.delete(`/admin/credentials/${provider}`);
  return data.data;
}

export async function getApiKeys() {
  const { data } = await api.get('/admin/api-keys');
  return data.data;
}

export async function createApiKey({ provider, name, value }) {
  const { data } = await api.post('/admin/api-keys', { provider, name, value });
  return data.data;
}

export async function updateApiKey(id, patch) {
  const { data } = await api.patch(`/admin/api-keys/${id}`, patch);
  return data.data;
}

export async function enableApiKey(id) {
  const { data } = await api.post(`/admin/api-keys/${id}/enable`);
  return data.data;
}

export async function disableApiKey(id) {
  const { data } = await api.post(`/admin/api-keys/${id}/disable`);
  return data.data;
}

export async function activateApiKey(id) {
  const { data } = await api.post(`/admin/api-keys/${id}/activate`);
  return data.data;
}

export async function deleteApiKey(id) {
  const { data } = await api.delete(`/admin/api-keys/${id}`);
  return data.data;
}

export async function testApiKey(id) {
  const { data } = await api.post(`/admin/api-keys/${id}/test`);
  return data.data.result;
}

export async function revealApiKey(id, password) {
  const { data } = await api.post(`/admin/api-keys/${id}/reveal`, { password });
  return data.data.revealed;
}

/** Admin: all users' generation jobs (real sticky provider/model data). */
export async function listAdminGenerations({
  type,
  status,
  userId,
  limit = 40,
  offset = 0,
} = {}) {
  const { data } = await api.get('/admin/generations', {
    params: { type, status, userId, limit, offset },
  });
  return data.data;
}
