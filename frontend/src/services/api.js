import axios from 'axios';

/**
 * Normalize API base URL so Vercel env can be either:
 * - https://ad-craft-ai.onrender.com/api  (preferred)
 * - https://ad-craft-ai.onrender.com      (auto-appends /api)
 */
function resolveBaseUrl() {
  const raw = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '');
  if (!raw || raw === '/api') return '/api';
  if (raw.endsWith('/api')) return raw;
  return `${raw}/api`;
}

const api = axios.create({
  baseURL: resolveBaseUrl(),
  timeout: 180000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('adcraft_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.code === 'ERR_CANCELED' || err.name === 'CanceledError' || err.name === 'AbortError') {
      const error = new Error('Stopped');
      error.code = 'ABORTED';
      return Promise.reject(error);
    }
    const payload = err.response?.data?.error;
    const message = payload?.message || err.message || 'Request failed';
    const error = new Error(message);
    error.code = payload?.code;
    error.status = err.response?.status;
    return Promise.reject(error);
  }
);

export default api;
