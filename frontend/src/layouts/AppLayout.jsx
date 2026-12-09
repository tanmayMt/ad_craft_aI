import { NavLink, Outlet } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function navClass({ isActive }) {
  return [
    'nav-pill px-3 py-1.5 sm:px-3.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap',
    isActive ? 'is-active' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export default function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--ink)] overflow-x-hidden">
      <header className="bg-[var(--surface)] border-b border-[var(--borderline)] sticky top-0 z-20">
        <div className="app-shell py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <NavLink to="/" className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink">
            <div className="w-8 h-8 rounded-lg bg-[var(--forest)] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden />
            </div>
            <span className="font-[family-name:var(--font-display)] text-xl sm:text-2xl tracking-tight leading-none truncate">
              AdCraft AI
            </span>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono-ui bg-[var(--recessed)] text-[var(--muted)] border border-[var(--borderline)] shrink-0">
              STUDIO v2
            </span>
          </NavLink>

          <nav
            aria-label="Primary navigation"
            className="order-3 w-full sm:order-none sm:w-auto flex items-center justify-center sm:justify-start gap-1 sm:gap-2 overflow-x-auto"
          >
            <NavLink to="/" end className={navClass}>
              Studio
            </NavLink>
            <NavLink to="/history" className={navClass}>
              History
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0 ml-auto sm:ml-0">
            <span className="hidden md:inline-block text-xs font-mono-ui text-[var(--muted)] truncate max-w-[12rem] lg:max-w-[18rem] xl:max-w-[22rem]">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="px-3 sm:px-3.5 py-1.5 rounded-full border border-[var(--borderline)] bg-[var(--surface)] hover:bg-[var(--recessed)] text-[var(--ink)] text-xs font-semibold transition-colors shrink-0"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full min-w-0">
        <div className="app-shell py-[var(--page-y)]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
