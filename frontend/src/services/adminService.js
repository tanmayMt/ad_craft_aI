import api from './api';

export async function getAdminSettings() {
  const { data } = await api.get('/admin/settings');
  return data.data.settings;
}

export async function updateAdminSettings(patch) {
  const { data } = await api.patch('/admin/settings', patch);
  return data.data.settings;
}
