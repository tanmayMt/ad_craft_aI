import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 60000,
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
    const payload = err.response?.data?.error;
    const message = payload?.message || err.message || 'Request failed';
    const error = new Error(message);
    error.code = payload?.code;
    error.status = err.response?.status;
    return Promise.reject(error);
  }
);

export default api;
