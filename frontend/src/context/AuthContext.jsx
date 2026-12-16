import { createContext, useContext, useEffect, useState } from 'react';
import * as authService from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('adcraft_token');
    if (!token) {
      setLoading(false);
      return;
    }
    authService
      .me()
      .then(setUser)
      .catch((err) => {
        if (err.status === 401 || err.status === 403) {
          localStorage.removeItem('adcraft_token');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(credentials) {
    const data = await authService.login(credentials);
    localStorage.setItem('adcraft_token', data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    const data = await authService.register(payload);
    localStorage.setItem('adcraft_token', data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    localStorage.removeItem('adcraft_token');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
