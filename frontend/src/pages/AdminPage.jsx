import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getAdminSettings, updateAdminSettings } from '../services/adminService';

/**
 * Admin-only settings. Studio / History UI remain unchanged.
 * Tokens are submitted to the backend only — never stored in localStorage.
 */
export default function AdminPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState(null);
  const [dailyImageLimit, setDailyImageLimit] = useState(20);
  const [dailyVideoLimit, setDailyVideoLimit] = useState(5);
  const [usageTimezone, setUsageTimezone] = useState('UTC');
  const [replicateApiToken, setReplicateApiToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    getAdminSettings()
      .then((s) => {
        setSettings(s);
        setDailyImageLimit(s.dailyImageLimit);
        setDailyVideoLimit(s.dailyVideoLimit);
        setUsageTimezone(s.usageTimezone);
      })
      .catch((err) => setError(err.message));
  }, [user]);

  if (user?.role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  async function onSaveLimits(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const next = await updateAdminSettings({
        dailyImageLimit: Number(dailyImageLimit),
        dailyVideoLimit: Number(dailyVideoLimit),
        usageTimezone,
      });
      setSettings(next);
      setMessage('Limits saved. History and usage records were preserved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onSaveToken(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const patch = replicateApiToken.trim()
        ? { replicateApiToken: replicateApiToken.trim() }
        : { replicateApiToken: null };
      const next = await updateAdminSettings(patch);
      setSettings(next);
      setReplicateApiToken('');
      setMessage(
        replicateApiToken.trim()
          ? 'Replicate token replaced on the server. Generation history preserved.'
          : 'Cleared database token override; using environment REPLICATE_API_TOKEN again.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-fade-up max-w-2xl">
      <p className="text-sm uppercase tracking-[0.18em] text-[var(--accent)] mb-2">Admin</p>
      <h1 className="display text-5xl mb-2">Generation settings</h1>
      <p className="text-[var(--muted)] mb-8">
        Configure daily limits and Replicate credentials. Changing tokens or providers never deletes
        generation history or usage rows. Free accounts are never auto-rotated.
      </p>

      {error && <p className="mb-4 text-sm text-[var(--danger)]">{error}</p>}
      {message && <p className="mb-4 text-sm text-[var(--accent)]">{message}</p>}

      <form
        onSubmit={onSaveLimits}
        className="space-y-4 rounded-3xl border border-[var(--line)] bg-white/50 p-6 mb-6"
      >
        <h2 className="display text-2xl">Daily limits</h2>
        <p className="text-sm text-[var(--muted)]">
          Defaults are 20 images and 5 videos per user per day. Counters reset at midnight in the
          timezone below.
        </p>
        <label className="block text-sm">
          Daily image limit
          <input
            type="number"
            min={0}
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            value={dailyImageLimit}
            onChange={(e) => setDailyImageLimit(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Daily video limit
          <input
            type="number"
            min={0}
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            value={dailyVideoLimit}
            onChange={(e) => setDailyVideoLimit(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Usage timezone (any location — IANA name)
          <input
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            value={usageTimezone}
            onChange={(e) => setUsageTimezone(e.target.value)}
            placeholder="UTC"
            required
          />
          <span className="mt-1 block text-xs text-[var(--muted)]">
            Examples: UTC, America/New_York, America/Chicago, Asia/Kolkata, Europe/London, Asia/Tokyo
          </span>
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-[var(--accent)] hover:bg-[var(--accent-deep)] text-white px-5 py-2.5 font-medium disabled:opacity-60"
        >
          Save limits
        </button>
      </form>

      <form
        onSubmit={onSaveToken}
        className="space-y-4 rounded-3xl border border-[var(--line)] bg-white/50 p-6"
      >
        <h2 className="display text-2xl">Replicate API token</h2>
        <p className="text-sm text-[var(--muted)]">
          Current:{' '}
          <strong className="text-[var(--ink)]">
            {settings?.replicateApiTokenMasked || 'not set'}
          </strong>{' '}
          ({settings?.replicateTokenSource || 'environment'}). Paste a new token to replace it, or
          leave blank and save to clear the database override.
        </p>
        <label className="block text-sm">
          New token (stored on backend only)
          <input
            type="password"
            autoComplete="off"
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
            value={replicateApiToken}
            onChange={(e) => setReplicateApiToken(e.target.value)}
            placeholder="r8_…"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-[var(--ink)] text-white px-5 py-2.5 font-medium disabled:opacity-60"
        >
          Update token
        </button>
      </form>
    </div>
  );
}
