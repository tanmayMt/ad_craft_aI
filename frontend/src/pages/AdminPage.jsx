import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getUsageDashboard,
  syncUsageDashboard,
  updateAdminSettings,
  listAdminUsers,
  updateUserLimits,
} from '../services/adminService';
import ProviderConfigSection from '../components/ProviderConfigSection';

/**
 * AI Usage & Limits admin dashboard.
 * Studio / History UX unchanged. No mock stats — data from backend/DB/Replicate API.
 */
export default function AdminPage() {
  const { user } = useAuth();
  const [dash, setDash] = useState(null);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [d, u] = await Promise.all([getUsageDashboard(), listAdminUsers()]);
    setDash(d);
    setUsers(u);
    setForm({
      dailyImageLimit: d.settings.dailyImageLimit,
      dailyVideoLimit: d.settings.dailyVideoLimit,
      globalDailyImageLimit: d.settings.globalDailyImageLimit,
      globalDailyVideoLimit: d.settings.globalDailyVideoLimit,
      usageTimezone: d.settings.usageTimezone || 'Asia/Kolkata',
      imageGenerationEnabled: d.settings.imageGenerationEnabled,
      videoGenerationEnabled: d.settings.videoGenerationEnabled,
      generationsPaused: d.settings.generationsPaused,
    });
  }, []);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    load().catch((err) => setError(err.message));
  }, [user, load]);

  if (user?.role !== 'admin') return <Navigate to="/" replace />;

  async function saveControls(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await updateAdminSettings({
        dailyImageLimit: Number(form.dailyImageLimit),
        dailyVideoLimit: Number(form.dailyVideoLimit),
        globalDailyImageLimit: Number(form.globalDailyImageLimit),
        globalDailyVideoLimit: Number(form.globalDailyVideoLimit),
        usageTimezone: form.usageTimezone,
        imageGenerationEnabled: form.imageGenerationEnabled,
        videoGenerationEnabled: form.videoGenerationEnabled,
        generationsPaused: form.generationsPaused,
        pauseReason: form.generationsPaused
          ? dash?.settings?.pauseReason || 'Paused by administrator'
          : null,
      });
      if (token.trim()) {
        await updateAdminSettings({ replicateApiToken: token.trim() });
        setToken('');
      }
      await load();
      setMessage('Settings saved. History and usage records preserved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onSync() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = await syncUsageDashboard();
      setDash(data.dashboard);
      setForm((f) => ({
        ...f,
        ...pickForm(data.dashboard.settings),
      }));
      setMessage(
        data.sync?.error
          ? `Sync warning: ${data.sync.error}`
          : `Synced ${data.sync?.upserted || 0} Replicate predictions.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveUserLimit(u, field, value) {
    setBusy(true);
    setError('');
    try {
      const patch = {
        [field]: value === '' || value === null ? null : Number(value),
      };
      await updateUserLimits(u.id, patch);
      await load();
      setMessage(`Updated limits for ${u.email}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const conn = dash?.provider?.connection;
  const jobs = dash?.localStats?.jobs;
  const credits = conn?.credits;
  const creditAlert = dash?.settings?.creditAlert;

  async function acknowledgeAlert() {
    setBusy(true);
    setError('');
    try {
      await updateAdminSettings({ acknowledgeCreditAlert: true });
      await load();
      setMessage(
        'Credit alert acknowledged. Unpause generations after topping up provider billing.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resumeGenerations() {
    setBusy(true);
    setError('');
    try {
      await updateAdminSettings({ generationsPaused: false });
      await load();
      setMessage('Generations resumed after provider access restore.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-fade-up space-y-8 max-w-5xl">
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-[var(--accent)] mb-2">Admin</p>
        <h1 className="display text-5xl mb-2">AI Usage &amp; Limits</h1>
        <p className="text-[var(--muted)] max-w-2xl">
          Live provider monitoring, daily limits (Asia/Kolkata midnight reset), and controls.
          Tokens never leave the backend. Free accounts are never auto-rotated; paid providers are
          never auto-switched.
        </p>
      </div>

      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {message && <p className="text-sm text-[var(--accent)]">{message}</p>}

      {creditAlert?.active && (
        <div className="rounded-3xl border border-red-300 bg-red-50 px-5 py-4 text-sm">
          <p className="font-semibold text-[var(--danger)] mb-1">
            Provider credits insufficient — generations paused
          </p>
          <p className="text-[var(--ink)] mb-2">{creditAlert.message}</p>
          <p className="text-xs text-[var(--muted)] mb-3">
            New generation requests are blocked until provider access is restored. Successful promo
            scenes are preserved. Providers are never auto-switched and paid usage is not enabled
            automatically. Use Provider Configuration below to switch manually after topping up.
            {creditAlert.jobId ? ` Related job: ${creditAlert.jobId}` : ''}
            {creditAlert.at ? ` · ${new Date(creditAlert.at).toLocaleString()}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://replicate.com/account/billing"
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-[var(--ink)] text-white px-4 py-2 text-sm font-medium"
            >
              Open Replicate billing
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={acknowledgeAlert}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
            >
              Acknowledge alert
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resumeGenerations}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
            >
              Resume generations
            </button>
          </div>
        </div>
      )}

      <ProviderConfigSection
        onMessage={(m) => {
          setMessage(m);
          setError('');
        }}
        onError={(m) => {
          setError(m || '');
          if (m) setMessage('');
        }}
      />

      {/* Provider monitoring */}
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="display text-3xl">AI provider monitoring</h2>
          <button
            type="button"
            disabled={busy}
            onClick={onSync}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70 disabled:opacity-60"
          >
            Sync Replicate predictions
          </button>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <Stat label="Active provider" value={dash?.activeProvider || '—'} />
          <Stat
            label="API connection"
            value={
              conn?.connected
                ? `Connected (${conn.account?.username || conn.account?.type || 'ok'})`
                : conn?.status === 'error'
                  ? `Error: ${conn.error}`
                  : 'Checking…'
            }
          />
          <Stat label="Account type" value={conn?.account?.type || '—'} />
          <Stat label="Account name" value={conn?.account?.name || '—'} />
        </div>

        <div className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
          <Stat label="Images (app)" value={jobs?.imageGenerations ?? '—'} />
          <Stat label="Videos (app)" value={jobs?.videoGenerations ?? '—'} />
          <Stat label="Successful" value={jobs?.successful ?? '—'} />
          <Stat label="Pending" value={jobs?.pending ?? '—'} />
          <Stat label="Failed" value={jobs?.failed ?? '—'} />
        </div>

        {dash?.replicateSyncedPredictions && (
          <p className="mt-4 text-xs text-[var(--muted)]">
            Replicate synced predictions: {dash.replicateSyncedPredictions.total} total ·{' '}
            {dash.replicateSyncedPredictions.succeeded} succeeded ·{' '}
            {dash.replicateSyncedPredictions.pending} pending ·{' '}
            {dash.replicateSyncedPredictions.failed} failed
          </p>
        )}
      </section>

      {/* Credits */}
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6">
        <h2 className="display text-3xl mb-2">Provider credits</h2>
        <p className="text-sm text-[var(--muted)] mb-4">
          Remaining credits / free allowance:{' '}
          <strong className="text-[var(--ink)]">{credits?.display || 'Unavailable via API'}</strong>
          {credits?.note ? ` — ${credits.note}` : ''}
        </p>
        <a
          href="https://replicate.com/account/billing"
          target="_blank"
          rel="noreferrer"
          className="inline-flex rounded-full bg-[var(--ink)] text-white px-5 py-2.5 text-sm font-medium"
        >
          Open Replicate billing
        </a>
      </section>

      {/* Estimated costs */}
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6">
        <h2 className="display text-3xl mb-2">Estimated API costs</h2>
        <p className="text-sm text-[var(--muted)] mb-3">
          {dash?.localStats?.estimatedCosts?.note}
        </p>
        <p className="text-2xl font-semibold mb-4">
          ${dash?.localStats?.estimatedCosts?.totalUsd?.toFixed?.(4) ?? '0.0000'}{' '}
          <span className="text-sm font-normal text-[var(--muted)]">estimated (not billing)</span>
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Count</th>
                <th className="py-2">Est. USD</th>
              </tr>
            </thead>
            <tbody>
              {(dash?.localStats?.usageByModel || []).map((row) => (
                <tr key={`${row.model}-${row.type}`} className="border-t border-[var(--line)]">
                  <td className="py-2 pr-3">{row.model}</td>
                  <td className="py-2 pr-3">{row.type}</td>
                  <td className="py-2 pr-3">{row.count}</td>
                  <td className="py-2">${Number(row.estimatedCostUsd || 0).toFixed(4)}</td>
                </tr>
              ))}
              {!dash?.localStats?.usageByModel?.length && (
                <tr>
                  <td colSpan={4} className="py-3 text-[var(--muted)]">
                    No generation jobs yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Controls */}
      {form && (
        <form
          onSubmit={saveControls}
          className="rounded-3xl border border-[var(--line)] bg-white/50 p-6 space-y-4"
        >
          <h2 className="display text-3xl">Admin controls</h2>
          <p className="text-sm text-[var(--muted)]">
            Default per-user daily limits: 20 images / 5 videos. Timezone:{' '}
            <strong>{form.usageTimezone}</strong> (midnight reset).
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <Num
              label="Per-user daily images"
              value={form.dailyImageLimit}
              onChange={(v) => setForm({ ...form, dailyImageLimit: v })}
            />
            <Num
              label="Per-user daily videos"
              value={form.dailyVideoLimit}
              onChange={(v) => setForm({ ...form, dailyVideoLimit: v })}
            />
            <Num
              label="Global daily images"
              value={form.globalDailyImageLimit}
              onChange={(v) => setForm({ ...form, globalDailyImageLimit: v })}
            />
            <Num
              label="Global daily videos"
              value={form.globalDailyVideoLimit}
              onChange={(v) => setForm({ ...form, globalDailyVideoLimit: v })}
            />
          </div>
          <label className="block text-sm">
            Usage timezone
            <input
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={form.usageTimezone}
              onChange={(e) => setForm({ ...form, usageTimezone: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-4 text-sm">
            <Toggle
              label="Image generation enabled"
              checked={form.imageGenerationEnabled}
              onChange={(v) => setForm({ ...form, imageGenerationEnabled: v })}
            />
            <Toggle
              label="Video generation enabled"
              checked={form.videoGenerationEnabled}
              onChange={(v) => setForm({ ...form, videoGenerationEnabled: v })}
            />
            <Toggle
              label="Pause all new generations"
              checked={form.generationsPaused}
              onChange={(v) => setForm({ ...form, generationsPaused: v })}
            />
          </div>
          {dash?.settings?.pauseReason && (
            <p className="text-sm text-[var(--danger)]">Pause reason: {dash.settings.pauseReason}</p>
          )}
          <label className="block text-sm">
            Replace Replicate API token (backend only)
            <input
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={dash?.settings?.replicateApiTokenMasked || 'r8_…'}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-[var(--accent)] text-white px-5 py-2.5 font-medium disabled:opacity-60"
          >
            Save controls
          </button>
        </form>
      )}

      {/* Per-user usage */}
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6">
        <h2 className="display text-3xl mb-4">Usage by user (today)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Images</th>
                <th className="py-2 pr-3">Videos</th>
                <th className="py-2 pr-3">Image limit</th>
                <th className="py-2">Video limit</th>
              </tr>
            </thead>
            <tbody>
              {(dash?.localStats?.usageByUser || []).map((row) => (
                <tr key={row.userId} className="border-t border-[var(--line)]">
                  <td className="py-2 pr-3">{row.email}</td>
                  <td className="py-2 pr-3">
                    {row.images}
                    {row.imageReserved ? ` (+${row.imageReserved} reserved)` : ''}
                  </td>
                  <td className="py-2 pr-3">
                    {row.videos}
                    {row.videoReserved ? ` (+${row.videoReserved} reserved)` : ''}
                  </td>
                  <td className="py-2 pr-3">{row.imageLimit}</td>
                  <td className="py-2">{row.videoLimit}</td>
                </tr>
              ))}
              {!dash?.localStats?.usageByUser?.length && (
                <tr>
                  <td colSpan={5} className="py-3 text-[var(--muted)]">
                    No usage recorded for today yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-[var(--muted)]">
          Global today: {dash?.localStats?.globalToday?.images ?? 0}/
          {dash?.localStats?.globalToday?.imageLimit} images ·{' '}
          {dash?.localStats?.globalToday?.videos ?? 0}/
          {dash?.localStats?.globalToday?.videoLimit} videos (
          {dash?.localStats?.globalToday?.timezone})
        </p>
      </section>

      {/* Per-user limit overrides */}
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6">
        <h2 className="display text-3xl mb-4">Per-user daily limits</h2>
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-end gap-3 border-t border-[var(--line)] pt-3 text-sm"
            >
              <div className="min-w-[180px]">
                <div className="font-medium">{u.email}</div>
                <div className="text-xs text-[var(--muted)]">{u.role} · {u._count.generationJobs} jobs</div>
              </div>
              <label className="text-xs">
                Image override
                <input
                  type="number"
                  min={0}
                  className="mt-1 block w-24 rounded-lg border border-[var(--line)] px-2 py-1.5"
                  defaultValue={u.dailyImageLimitOverride ?? ''}
                  placeholder="default"
                  onBlur={(e) =>
                    saveUserLimit(u, 'dailyImageLimitOverride', e.target.value)
                  }
                />
              </label>
              <label className="text-xs">
                Video override
                <input
                  type="number"
                  min={0}
                  className="mt-1 block w-24 rounded-lg border border-[var(--line)] px-2 py-1.5"
                  defaultValue={u.dailyVideoLimitOverride ?? ''}
                  placeholder="default"
                  onBlur={(e) =>
                    saveUserLimit(u, 'dailyVideoLimitOverride', e.target.value)
                  }
                />
              </label>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function pickForm(s) {
  return {
    dailyImageLimit: s.dailyImageLimit,
    dailyVideoLimit: s.dailyVideoLimit,
    globalDailyImageLimit: s.globalDailyImageLimit,
    globalDailyVideoLimit: s.globalDailyVideoLimit,
    usageTimezone: s.usageTimezone,
    imageGenerationEnabled: s.imageGenerationEnabled,
    videoGenerationEnabled: s.videoGenerationEnabled,
    generationsPaused: s.generationsPaused,
  };
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/40 px-3 py-2">
      <div className="text-[var(--muted)] text-xs uppercase tracking-wide">{label}</div>
      <div className="font-semibold break-words">{value}</div>
    </div>
  );
}

function Num({ label, value, onChange }) {
  return (
    <label className="block text-sm">
      {label}
      <input
        type="number"
        min={0}
        className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2.5"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </label>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
