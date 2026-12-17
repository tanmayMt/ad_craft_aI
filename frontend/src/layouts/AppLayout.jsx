import { useEffect, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { Menu, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppSidebar from '../components/AppSidebar';
import WalletChip from '../components/WalletChip';
import ThemeToggle from '../components/ThemeToggle';

function initials(user) {
  const name = String(user?.name || '').trim();
  if (name) {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }
  return String(user?.email || 'A').slice(0, 1).toUpperCase();
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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
        user={user}
        onLogout={onLogout}
      />

      <div className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--borderline)] bg-[var(--canvas)] px-3 py-3 sm:px-5 shrink-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--recessed)] transition-colors"
            >
              <Menu className="w-5 h-5" aria-hidden />
            </button>
            <Link to="/" className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--borderline)] bg-[var(--surface)] text-[var(--ink)]">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <span className="truncate text-sm font-semibold tracking-tight sm:text-[15px]">AdCraft AI</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <WalletChip />
            <Link
              to="/profile"
              aria-label="Profile and settings"
              title={user?.name || user?.email || 'Profile'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--borderline)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--recessed)]"
            >
              {initials(user)}
            </Link>
          </div>
        </header>

        <main className="relative z-0 flex w-full min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <div className="create-shell">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
