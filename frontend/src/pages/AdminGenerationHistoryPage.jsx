import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { listAdminUsers } from '../services/adminService';
import GenerationHistoryTab from '../components/admin/GenerationHistoryTab';

/**
 * Admin-only page: all users' generation history.
 * Reuses GenerationHistoryTab (filters, JobResult cards, pagination).
 */
export default function AdminGenerationHistoryPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    setLoading(true);
    listAdminUsers()
      .then(setUsers)
      .catch((err) => setError(err.message || 'Failed to load users'))
      .finally(() => setLoading(false));
  }, [user]);

  if (user?.role !== 'admin') return <Navigate to="/" replace />;

  return (
    <div className="animate-fade-up flex flex-col gap-5 sm:gap-6 w-full min-w-0">
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-ui text-xs font-semibold uppercase tracking-widest text-[var(--forest)]">
            Admin
          </span>
          <span className="text-[var(--borderline)]">•</span>
          <span className="font-mono-ui text-xs text-[var(--muted)]">All users</span>
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl lg:text-5xl text-[var(--ink)] leading-tight tracking-tight">
          Generation History
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
          Past jobs keep their original provider and model even if Admin switches routing later.
          Monitor every user’s image and video activity.
        </p>
      </section>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="text-sm text-[var(--muted)] animate-pulse-soft">Loading…</p>
      ) : (
        <GenerationHistoryTab users={users} />
      )}
    </div>
  );
}
