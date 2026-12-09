import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { listAdminGenerations } from '../../services/adminService';
import JobResult from '../JobResult';
import { SectionCard, EmptyState } from './adminUi';

const TYPE_FILTERS = [
  { id: '', label: 'All types' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
];

const STATUS_FILTERS = [
  { id: '', label: 'All statuses' },
  { id: 'succeeded', label: 'Succeeded' },
  { id: 'failed', label: 'Failed' },
  { id: 'processing', label: 'Processing' },
  { id: 'queued', label: 'Queued' },
];

const PAGE_SIZE = 24;

/**
 * Admin Generation History — same JobResult cards as user History,
 * across all users. Real sticky provider/model data only.
 */
export default function GenerationHistoryTab({ users = [] }) {
  const [jobs, setJobs] = useState([]);
  const [total, setTotal] = useState(0);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [userId, setUserId] = useState('');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listAdminGenerations({
        type: type || undefined,
        status: status || undefined,
        userId: userId || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setJobs(data.jobs || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message || 'Failed to load generation history');
      setJobs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [type, status, userId, offset]);

  useEffect(() => {
    load();
  }, [load]);

  function resetFilters() {
    setType('');
    setStatus('');
    setUserId('');
    setOffset(0);
  }

  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + jobs.length, total);
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < total;

  return (
    <div className="space-y-5">
      <SectionCard
        title="Filters"
        description="Filter by type, status, or user. Download and preview use the same job details as personal History."
        actions={
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--borderline)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--recessed)] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            Refresh
          </button>
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="block text-xs font-semibold text-[var(--ink)] min-w-[9rem]">
            Type
            <select
              className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2 text-sm font-normal"
              value={type}
              onChange={(e) => {
                setOffset(0);
                setType(e.target.value);
              }}
            >
              {TYPE_FILTERS.map((f) => (
                <option key={f.id || 'all-type'} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-[var(--ink)] min-w-[9rem]">
            Status
            <select
              className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2 text-sm font-normal"
              value={status}
              onChange={(e) => {
                setOffset(0);
                setStatus(e.target.value);
              }}
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.id || 'all-status'} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-[var(--ink)] min-w-[14rem] flex-1">
            User
            <select
              className="mt-1.5 w-full rounded-xl border border-[var(--borderline)] bg-[var(--canvas)] px-3 py-2 text-sm font-normal"
              value={userId}
              onChange={(e) => {
                setOffset(0);
                setUserId(e.target.value);
              }}
            >
              <option value="">All users</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name ? `${u.name} · ${u.email}` : u.email}
                </option>
              ))}
            </select>
          </label>

          {(type || status || userId) && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl border border-[var(--borderline)] px-3 py-2 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--recessed)] hover:text-[var(--ink)]"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="font-mono-ui text-xs text-[var(--muted)]">
            {loading
              ? 'Loading…'
              : total
                ? `Showing ${showingFrom}–${showingTo} of ${total}`
                : 'No matching jobs'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canPrev || loading}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              className="rounded-full border border-[var(--borderline)] px-3 py-1 text-xs font-semibold disabled:opacity-40 hover:bg-[var(--recessed)]"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!canNext || loading}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              className="rounded-full border border-[var(--borderline)] px-3 py-1 text-xs font-semibold disabled:opacity-40 hover:bg-[var(--recessed)]"
            >
              Next
            </button>
          </div>
        </div>
      </SectionCard>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      {!loading && !jobs.length && !error ? (
        <EmptyState>No generation jobs found for these filters.</EmptyState>
      ) : null}

      <div className="grid gap-4 sm:gap-5 grid-cols-1 md:grid-cols-2 2xl:grid-cols-3">
        {jobs.map((job) => (
          <div
            key={job.id}
            className="bg-[var(--surface)] border border-[var(--borderline)] rounded-2xl p-4 sm:p-5 shadow-sm min-w-0 overflow-hidden"
          >
            <JobResult job={job} adminView />
          </div>
        ))}
      </div>
    </div>
  );
}
