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
    <div className="animate-fade-up">
      <h1 className="display text-5xl mb-2">History</h1>
      <p className="text-[var(--muted)] mb-8 max-w-2xl">
        Past jobs keep their original provider and model even if you switch{' '}
        <code className="text-[var(--ink)]">AI_PROVIDER</code> later.
      </p>

      {loading && <p className="text-[var(--muted)]">Loading…</p>}
      {error && <p className="text-[var(--danger)]">{error}</p>}

      {!loading && !jobs.length && (
        <p className="text-[var(--muted)]">No generations yet. Create one in the Studio.</p>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {jobs.map((job) => (
          <JobResult key={job.id} job={job} />
        ))}
      </div>
    </div>
  );
}
