import { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Menu, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppSidebar from '../components/AppSidebar';

const COLLAPSE_KEY = 'adcraft_sidebar_collapsed';

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  function onLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--canvas)] text-[var(--ink)]">
      <AppSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        user={user}
        onLogout={onLogout}
      />

      <div className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact top bar — mobile menu + brand; desktop keeps content-first */}
        <header className="flex items-center gap-3 border-b border-[var(--borderline)] bg-[var(--surface)] px-3 py-2.5 sm:px-4 lg:hidden shrink-0">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--borderline)] text-[var(--ink)] hover:bg-[var(--recessed)] transition-colors"
          >
            <Menu className="w-4 h-4" aria-hidden />
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-[var(--forest)] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5" aria-hidden />
            </div>
            <span className="font-[family-name:var(--font-display)] text-lg tracking-tight leading-none truncate">
              AdCraft AI
            </span>
          </div>
        </header>

        <main className="relative z-0 flex w-full min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <div className="app-shell py-[var(--page-y)] w-full min-w-0">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
