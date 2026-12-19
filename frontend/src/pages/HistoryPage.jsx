import { useEffect, useState } from 'react';
import { listGenerations } from '../services/generationService';
import JobResult from '../components/JobResult';

export default function HistoryPage() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listGenerations({ limit: 40 })
      .then(setJobs)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="animate-fade-up flex flex-col gap-5 sm:gap-6 w-full min-w-0">
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-ui text-xs font-semibold uppercase tracking-widest text-[var(--forest)]">
            Library
          </span>
          <span className="text-[var(--borderline)]">•</span>
          <span className="font-mono-ui text-xs text-[var(--muted)]">Past generations</span>
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl lg:text-5xl text-[var(--ink)] leading-tight tracking-tight">
          My Creations
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
          Review your images and videos, including whether each one completed and how many credits it used.
        </p>
      </section>

      {loading && <p className="text-[var(--muted)] text-sm">Loading…</p>}
      {error && <p className="text-[var(--danger)] text-sm">{error}</p>}

      {!loading && !jobs.length && (
        <div className="rounded-2xl border border-dashed border-[var(--borderline)] bg-[var(--surface)] p-6 sm:p-10 text-center">
          <p className="text-sm font-medium text-[var(--ink)]">No generations yet</p>
          <p className="text-xs text-[var(--muted)] mt-1">Create an image, video, or advertisement from the home screen.</p>
        </div>
      )}

      <div className="grid gap-4 sm:gap-5 grid-cols-1 md:grid-cols-2 2xl:grid-cols-3">
        {jobs.map((job) => (
          <div
            key={job.id}
            className="bg-[var(--surface)] border border-[var(--borderline)] rounded-2xl p-4 sm:p-5 shadow-sm min-w-0 overflow-hidden"
          >
            <p className="mb-3 text-xs text-[var(--muted)]">
              {job.type === 'video' ? 'Video' : 'Image'} · {job.status === 'succeeded' ? 'Completed' : job.status === 'failed' ? 'Failed' : job.status}
              {job.creditsCharged != null ? ` · ${job.creditsCharged} credit${job.creditsCharged === 1 ? '' : 's'} used` : ''}
            </p>
            <JobResult job={job} />
          </div>
        ))}
      </div>
    </div>
  );
}
