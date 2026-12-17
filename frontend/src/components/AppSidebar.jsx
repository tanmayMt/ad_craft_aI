import { NavLink } from 'react-router-dom';
import { isAdminRole } from '../utils/adminRole';
import {
  Sparkles,
  Clapperboard,
  History,
  Activity,
  LayoutDashboard,
  LogOut,
  X,
  MessageSquarePlus,
  Image,
  Film,
  Pencil,
  AudioLines,
  FileText,
  LayoutTemplate,
  MessagesSquare,
  Coins,
  BadgeIndianRupee,
  Receipt,
  UserRound,
} from 'lucide-react';

const NAV_GROUPS = [
  {
    label: 'Create',
    items: [
      { to: '/', label: 'New Chat', icon: MessageSquarePlus, end: true },
      { to: '/studio', label: 'AI Studio', icon: Clapperboard },
      { to: '/images', label: 'Image Generation', icon: Image },
      { to: '/videos', label: 'Video Generation', icon: Film },
      { to: '/edit', label: 'Image Editing', icon: Pencil },
      { to: '/audio', label: 'Audio Studio', icon: AudioLines },
      { to: '/documents', label: 'Document Analysis', icon: FileText },
      { to: '/templates', label: 'Templates', icon: LayoutTemplate },
    ],
  },
  {
    label: 'Library',
    items: [
      { to: '/history', label: 'My Creations', icon: History },
      { to: '/conversations', label: 'Conversation History', icon: MessagesSquare },
    ],
  },
  {
    label: 'Account',
    items: [
      { to: '/credits', label: 'My Credits', icon: Coins },
      { to: '/pricing', label: 'Pricing & Plans', icon: BadgeIndianRupee },
      { to: '/billing', label: 'Billing History', icon: Receipt },
      { to: '/profile', label: 'Profile & Settings', icon: UserRound },
    ],
  },
  {
    label: 'Admin',
    adminOnly: true,
    items: [
      { to: '/admin/studio', label: 'Admin AI Studio', icon: Sparkles },
      { to: '/admin/history', label: 'Generation Activity', icon: Activity },
      { to: '/admin', label: 'Admin Console', icon: LayoutDashboard, end: true },
    ],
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

function BrandHeader({ onClose }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--borderline)] px-3 py-3.5 shrink-0">
      <NavLink
        to="/"
        onClick={onClose}
        className="flex min-w-0 items-center gap-2.5"
        title="AdCraft AI"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--borderline)] bg-[var(--recessed)] text-[var(--ink)]">
          <Sparkles className="w-4 h-4" aria-hidden />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-[var(--ink)]">
            AdCraft AI
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--muted)]">Create anything with AI</div>
        </div>
      </NavLink>
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--recessed)] hover:text-[var(--ink)] transition-colors"
      >
        <X className="w-4 h-4" aria-hidden />
      </button>
    </div>
  );
}

function NavItems({ onNavigate, isAdmin }) {
  const groups = NAV_GROUPS.filter((group) => !group.adminOnly || isAdmin);

  return (
    <nav aria-label="Primary navigation" className="flex flex-col gap-4 p-3">
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
            {group.label}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                title={item.label}
                className={({ isActive }) =>
                  ['sidebar-nav-link px-3', isActive ? 'is-active' : ''].filter(Boolean).join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className="w-4 h-4 shrink-0"
                      aria-hidden
                      strokeWidth={isActive ? 2.25 : 2}
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function UserFooter({ user, onLogout }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-[var(--borderline)] p-3 shrink-0">
      <div className="flex min-w-0 items-center gap-2.5 px-1">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--borderline)] bg-[var(--recessed)] text-xs font-semibold text-[var(--ink)]">
          {initials(user)}
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-[var(--ink)]">
            {user?.name || 'Account'}
          </div>
          <div className="truncate text-[11px] text-[var(--muted)]">{user?.email}</div>
          {isAdminRole(user?.role) ? (
            <div className="mt-0.5 text-[10px] uppercase tracking-wide text-[var(--forest)]">
              {String(user.role).toLowerCase().includes('super') ? 'Super Admin' : 'Admin'}
            </div>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        onClick={onLogout}
        title="Sign out"
        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--muted)] transition-colors hover:bg-[var(--recessed)] hover:text-[var(--ink)]"
      >
        <LogOut className="w-4 h-4 shrink-0" aria-hidden />
        <span>Sign out</span>
      </button>
    </div>
  );
}

export default function AppSidebar({ open, onClose, user, onLogout }) {
  const isAdmin = isAdminRole(user?.role);

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/55"
          aria-label="Close navigation overlay"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 h-dvh w-[min(17rem,88vw)] overflow-hidden border-r border-[var(--borderline)] bg-[var(--surface)] text-[var(--ink)] transition-transform duration-200 ease-out',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        aria-hidden={!open}
      >
        <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
          <BrandHeader onClose={onClose} />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <NavItems onNavigate={onClose} isAdmin={isAdmin} />
          </div>
          <UserFooter user={user} onLogout={onLogout} />
        </div>
      </aside>
    </>
  );
}
