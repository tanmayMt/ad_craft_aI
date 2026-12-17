import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'adcraft_theme';
const ThemeContext = createContext(null);

function readPreference() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    /* ignore */
  }
  return 'system';
}

function resolveTheme(preference) {
  if (preference === 'light' || preference === 'dark') return preference;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches) return 'light';
  return 'dark';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readPreference);
  const [theme, setTheme] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.dataset.theme || resolveTheme(readPreference()) : 'dark'
  );

  useEffect(() => {
    const sync = () => {
      const next = resolveTheme(preference);
      applyTheme(next);
      setTheme(next);
    };
    sync();
    if (preference !== 'system') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [preference]);

  const value = useMemo(
    () => ({
      theme,
      preference,
      setPreference(next) {
        const safe = next === 'light' || next === 'dark' || next === 'system' ? next : 'system';
        try {
          localStorage.setItem(STORAGE_KEY, safe);
        } catch {
          /* ignore */
        }
        setPreferenceState(safe);
      },
      toggleTheme() {
        const next = theme === 'dark' ? 'light' : 'dark';
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch {
          /* ignore */
        }
        setPreferenceState(next);
      },
    }),
    [theme, preference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
