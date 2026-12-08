import api from './api';

export async function register({ email, password, name }) {
  const { data } = await api.post('/auth/register', { email, password, name });
  return data.data;
}

export async function login({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  return data.data;
}

export async function me() {
  const { data } = await api.get('/auth/me');
  return data.data.user;
}
