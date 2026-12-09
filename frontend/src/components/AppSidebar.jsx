import { NavLink } from 'react-router-dom';
import {
  Sparkles,
  Clapperboard,
  History,
  Activity,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Studio', icon: Clapperboard, end: true },
  { to: '/history', label: 'History', icon: History },
  {
    to: '/admin/history',
    label: 'Generation Activity',
    icon: Activity,
    adminOnly: true,
  },
  {
    to: '/admin',
    label: 'Admin Console',
    icon: LayoutDashboard,
    adminOnly: true,
    end: true,
  },
];

function initials(user) {
  const name = String(user?.name || '').trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    return parts
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  }
  const email = String(user?.email || 'A');
  return email.slice(0, 2).toUpperCase();
}

function BrandHeader({ collapsed, onToggleCollapse, onClose, showClose }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--borderline)] px-3 py-3.5 shrink-0">
      <NavLink
        to="/"
        onClick={onClose}
        className="flex min-w-0 items-center gap-2.5"
        title="AdCraft AI"
      >
        <div className="w-8 h-8 rounded-lg bg-[var(--forest)] text-white flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" aria-hidden />
        </div>
        {!collapsed ? (
          <div className="min-w-0">
            <div className="font-[family-name:var(--font-display)] text-xl tracking-tight leading-none truncate text-[var(--ink)]">
              AdCraft AI
            </div>
            <div className="mt-0.5 font-mono-ui text-[10px] uppercase tracking-wider text-[var(--muted)]">
              Studio v2
            </div>
          </div>
        ) : null}
      </NavLink>

      <div className="flex shrink-0 items-center gap-0.5">
        {onToggleCollapse ? (
          <button
            type="button"
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={onToggleCollapse}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--recessed)] hover:text-[var(--ink)] transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden />
            )}
          </button>
        ) : null}
        {showClose ? (
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--recessed)] hover:text-[var(--ink)] transition-colors"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function NavItems({ collapsed, onNavigate, isAdmin }) {
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <nav aria-label="Primary navigation" className="flex flex-col gap-1 p-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={item.label}
            className={({ isActive }) =>
              [
                'sidebar-nav-link',
                collapsed ? 'justify-center px-2' : 'px-3',
                isActive ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className="w-4 h-4 shrink-0"
                  aria-hidden
                  strokeWidth={isActive ? 2.25 : 2}
                />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
                {collapsed ? <span className="sr-only">{item.label}</span> : null}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

function UserFooter({ user, onLogout, collapsed }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-[var(--borderline)] p-3 shrink-0">
      {!collapsed ? (
        <div className="flex min-w-0 items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--borderline)] bg-[var(--forest-tint)] font-mono-ui text-xs font-semibold text-[var(--forest)]">
            {initials(user)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[var(--ink)]">
              {user?.name || 'Account'}
            </div>
            <div className="truncate font-mono-ui text-[11px] text-[var(--muted)]">
              {user?.email}
            </div>
            {user?.role === 'admin' ? (
              <div className="mt-0.5 font-mono-ui text-[10px] uppercase tracking-wide text-[var(--forest)]">
                Admin
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[var(--borderline)] bg-[var(--forest-tint)] font-mono-ui text-xs font-semibold text-[var(--forest)]"
          title={user?.email || user?.name || 'Account'}
        >
          {initials(user)}
        </div>
      )}
      <button
        type="button"
        onClick={onLogout}
        title="Sign out"
        className={[
          'flex items-center gap-2.5 rounded-xl py-2 text-sm font-medium text-[var(--muted)] transition-colors hover:bg-[var(--recessed)] hover:text-[var(--ink)]',
          collapsed ? 'justify-center px-2' : 'px-3',
        ].join(' ')}
      >
        <LogOut className="w-4 h-4 shrink-0" aria-hidden />
        {!collapsed ? <span>Sign out</span> : <span className="sr-only">Sign out</span>}
      </button>
    </div>
  );
}

function RailBody({
  collapsed,
  onToggleCollapse,
  onClose,
  showClose,
  onNavigate,
  user,
  onLogout,
  isAdmin,
}) {
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col bg-[var(--surface)]">
      <BrandHeader
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        onClose={onClose}
        showClose={showClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <NavItems collapsed={collapsed} onNavigate={onNavigate} isAdmin={isAdmin} />
      </div>
      <UserFooter user={user} onLogout={onLogout} collapsed={collapsed} />
    </div>
  );
}

/**
 * Dual sidebar: mobile overlay drawer + desktop collapsible rail.
 */
export default function AppSidebar({
  open,
  onClose,
  collapsed,
  onToggleCollapse,
  user,
  onLogout,
}) {
  const isAdmin = user?.role === 'admin';
  const shell =
    'border-[var(--borderline)] bg-[var(--surface)] text-[var(--ink)]';

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          aria-label="Close navigation overlay"
          onClick={onClose}
        />
      ) : null}

      {/* Mobile drawer */}
      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 h-dvh w-[min(16.5rem,88vw)] overflow-hidden border-r transition-transform duration-200 ease-out lg:hidden',
          shell,
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        aria-hidden={!open}
      >
        <RailBody
          collapsed={false}
          showClose
          onClose={onClose}
          onNavigate={onClose}
          user={user}
          onLogout={onLogout}
          isAdmin={isAdmin}
        />
      </aside>

      {/* Desktop rail */}
      <aside
        data-collapsed={collapsed ? 'true' : 'false'}
        className={[
          'relative z-0 hidden h-dvh shrink-0 overflow-hidden border-r transition-[width] duration-200 ease-out lg:flex',
          shell,
          collapsed ? 'w-[4.5rem]' : 'w-[16.5rem]',
        ].join(' ')}
      >
        <RailBody
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          showClose={false}
          user={user}
          onLogout={onLogout}
          isAdmin={isAdmin}
        />
      </aside>
    </>
  );
}
