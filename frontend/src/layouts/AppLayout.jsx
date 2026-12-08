import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--line)] bg-[rgba(243,239,230,0.72)] backdrop-blur-md sticky top-0 z-20">
        <div className="mx-auto max-w-6xl px-4 py-4 flex items-center justify-between gap-4">
          <NavLink to="/" className="display text-2xl tracking-tight">
            AdCraft <span className="text-[var(--accent)]">AI</span>
          </NavLink>
          <nav className="flex items-center gap-5 text-sm font-medium text-[var(--muted)]">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                isActive ? 'text-[var(--ink)]' : 'hover:text-[var(--ink)]'
              }
            >
              Studio
            </NavLink>
            <NavLink
              to="/history"
              className={({ isActive }) =>
                isActive ? 'text-[var(--ink)]' : 'hover:text-[var(--ink)]'
              }
            >
              History
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  isActive ? 'text-[var(--ink)]' : 'hover:text-[var(--ink)]'
                }
              >
                Admin
              </NavLink>
            )}
            <span className="hidden sm:inline text-[var(--muted)]">{user?.email}</span>
            <button
              type="button"
              onClick={logout}
              className="rounded-full border border-[var(--line)] px-3 py-1.5 hover:bg-white/60"
            >
              Sign out
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
