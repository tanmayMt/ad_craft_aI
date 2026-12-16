import { useEffect, useRef, useState } from 'react';
import { getGeneration } from '../services/generationService';

const TERMINAL = new Set(['succeeded', 'failed', 'canceled']);

/**
 * Poll job status through the backend (provider-agnostic).
 * The backend always uses the job's original provider.
 */
export function useJobPolling(jobId, { intervalMs = 4000, enabled = true } = {}) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const attempts = useRef(0);

  useEffect(() => {
    if (!jobId || !enabled) return undefined;
    let cancelled = false;
    let timer;

    async function poll() {
      try {
        const next = await getGeneration(jobId, { refresh: true });
        if (cancelled) return;
        setJob(next);
        setError('');
        attempts.current += 1;
        if (!TERMINAL.has(next.status) && attempts.current < 90) {
          timer = setTimeout(poll, intervalMs);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
        timer = setTimeout(poll, intervalMs * 1.5);
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, intervalMs, enabled]);

  return { job, error, setJob };
}
