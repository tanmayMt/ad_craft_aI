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
