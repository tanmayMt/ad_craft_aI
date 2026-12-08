import { useCallback, useEffect, useState } from 'react';
import {
  getProviderConfig,
  updateProviderRouting,
  testProviderConnection,
  upsertAdminModel,
  setAdminModelEnabled,
  deleteAdminModel,
} from '../services/adminService';

/**
 * AI Provider & Model Configuration (Admin only).
 * Changes apply immediately to new jobs — no env edit / restart.
 */
export default function ProviderConfigSection({ onMessage, onError }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [imageProvider, setImageProvider] = useState('replicate');
  const [videoProvider, setVideoProvider] = useState('replicate');
  const [imageModelId, setImageModelId] = useState('');
  const [videoModelId, setVideoModelId] = useState('');
  const [replicatePaid, setReplicatePaid] = useState(false);
  const [falPaid, setFalPaid] = useState(false);
  const [repToken, setRepToken] = useState('');
  const [falKey, setFalKey] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [custom, setCustom] = useState({
    provider: 'replicate',
    modelId: '',
    displayName: '',
    kind: 'video',
    notes: '',
  });

  const load = useCallback(async () => {
    const d = await getProviderConfig();
    setData(d);
    setImageProvider(d.routing.imageProvider);
    setVideoProvider(d.routing.videoProvider);
    setImageModelId(d.routing.imageModelId);
    setVideoModelId(d.routing.videoModelId);
    setReplicatePaid(Boolean(d.paid.replicateAuthorized));
    setFalPaid(Boolean(d.paid.falAuthorized));
  }, []);

  useEffect(() => {
    load().catch((err) => onError?.(err.message));
  }, [load, onError]);

  const imageModels = (data?.models || []).filter(
    (m) => m.provider === imageProvider && m.kind === 'image' && m.enabled
  );
  const videoModels = (data?.models || []).filter(
    (m) => m.provider === videoProvider && m.kind === 'video' && m.enabled
  );

  async function saveRouting(e) {
    e.preventDefault();
    setBusy(true);
    onError?.('');
    try {
      const patch = {
        imageProvider,
        videoProvider,
        activeImageModelId: imageModelId,
        activeVideoModelId: videoModelId,
        replicatePaidAuthorized: replicatePaid,
        falPaidAuthorized: falPaid,
      };
      if (repToken.trim()) patch.replicateApiToken = repToken.trim();
      if (falKey.trim()) patch.falApiKey = falKey.trim();
      const next = await updateProviderRouting(patch);
      setData(next);
      setRepToken('');
      setFalKey('');
      onMessage?.('Provider routing saved. New generations use the updated providers/models immediately.');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onTest(provider) {
    setBusy(true);
    onError?.('');
    try {
      const result = await testProviderConnection(provider);
      setTestResult(result);
      onMessage?.(
        result.ok
          ? `${provider} connection OK`
          : `${provider} connection failed: ${result.error || 'unknown'}`
      );
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onToggleModel(m) {
    setBusy(true);
    try {
      await setAdminModelEnabled(m.id, !m.enabled);
      await load();
      onMessage?.(`${m.displayName} ${m.enabled ? 'disabled' : 'enabled'}`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveModel(m) {
    if (!window.confirm(`Remove custom model ${m.modelId}?`)) return;
    setBusy(true);
    try {
      await deleteAdminModel(m.id);
      await load();
      onMessage?.('Model removed');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onAddModel(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await upsertAdminModel(custom);
      setCustom({ provider: 'replicate', modelId: '', displayName: '', kind: 'video', notes: '' });
      await load();
      onMessage?.('Model saved to catalog');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6 text-sm text-[var(--muted)]">
        Loading provider configuration…
      </section>
    );
  }

  const activeVideo = data.activeModels?.video;
  const caps = activeVideo?.capabilities || {};

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-white/50 p-6 space-y-6">
      <div>
        <h2 className="display text-3xl mb-1">AI Provider &amp; Model Configuration</h2>
        <p className="text-sm text-[var(--muted)]">
          Switch Replicate / fal.ai and models without editing env files or restarting. Existing jobs
          keep their original provider and model. Paid usage never auto-enables; free accounts are
          never rotated.
        </p>
      </div>

      {data.creditAlert?.active && (
        <div className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm">
          <p className="font-semibold text-[var(--danger)]">Insufficient provider credits</p>
          <p className="mt-1">{data.creditAlert.message}</p>
          <p className="text-xs text-[var(--muted)] mt-2">
            Generations are paused. Top up billing, then manually switch provider/model below if
            needed — nothing switches automatically.
          </p>
        </div>
      )}

      <form onSubmit={saveRouting} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-sm">
            Image provider
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={imageProvider}
              onChange={(e) => setImageProvider(e.target.value)}
            >
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
            </select>
          </label>
          <label className="block text-sm">
            Video provider
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={videoProvider}
              onChange={(e) => setVideoProvider(e.target.value)}
            >
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
            </select>
          </label>
          <label className="block text-sm">
            Image model
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={imageModelId}
              onChange={(e) => setImageModelId(e.target.value)}
            >
              {imageModels.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.displayName} ({m.modelId})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Video model
            <select
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={videoModelId}
              onChange={(e) => setVideoModelId(e.target.value)}
            >
              {videoModels.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.displayName} ({m.modelId})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={replicatePaid}
              onChange={(e) => setReplicatePaid(e.target.checked)}
            />
            Enable paid Replicate usage
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={falPaid} onChange={(e) => setFalPaid(e.target.checked)} />
            Enable paid fal.ai usage
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-sm">
            Replicate API token ({data.secrets.replicateTokenSource})
            <input
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={repToken}
              onChange={(e) => setRepToken(e.target.value)}
              placeholder={data.secrets.replicateApiTokenMasked || 'r8_…'}
            />
          </label>
          <label className="block text-sm">
            fal API key ({data.secrets.falKeySource})
            <input
              type="password"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2"
              value={falKey}
              onChange={(e) => setFalKey(e.target.value)}
              placeholder={data.secrets.falApiKeyMasked || 'fal key…'}
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-[var(--accent)] text-white px-5 py-2.5 text-sm font-medium disabled:opacity-60"
          >
            Save provider routing
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTest('replicate')}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
          >
            Test Replicate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTest('fal')}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
          >
            Test fal.ai
          </button>
        </div>
      </form>

      {testResult && (
        <div className="rounded-2xl border border-[var(--line)] bg-white/60 px-3 py-2 text-xs text-[var(--muted)]">
          <strong className="text-[var(--ink)]">{testResult.provider}</strong> —{' '}
          {testResult.ok ? 'connected' : 'failed'}
          {testResult.error ? `: ${testResult.error}` : ''}
          {testResult.credits?.display ? ` · credits: ${testResult.credits.display}` : ''}
          {testResult.account?.username ? ` · @${testResult.account.username}` : ''}
        </div>
      )}

      {/* Active model capabilities */}
      <div className="rounded-2xl border border-[var(--line)] bg-white/40 p-4 text-sm space-y-2">
        <p className="font-medium">Active video model capabilities</p>
        <p className="text-[var(--muted)] text-xs">
          {activeVideo?.displayName} · {activeVideo?.modelId}
          {activeVideo?.docsUrl ? (
            <>
              {' '}
              ·{' '}
              <a href={activeVideo.docsUrl} target="_blank" rel="noreferrer" className="text-[var(--accent)]">
                docs
              </a>
            </>
          ) : null}
        </p>
        <ul className="text-xs text-[var(--muted)] grid sm:grid-cols-2 gap-1">
          <li>Engine: {caps.engine || '—'}</li>
          <li>Audio: {caps.audio || caps.nativeAudio ? 'yes' : 'no'}</li>
          <li>
            Duration: {caps.minDurationSec ?? '—'}–{caps.maxDurationSec ?? '—'}s
          </li>
          <li>Resolutions: {(caps.resolutions || []).join(', ') || 'n/a'}</li>
          <li>Inputs: {(caps.inputTypes || []).join(', ') || '—'}</li>
          <li>Single request: {caps.singleRequest && !caps.multiScenePromo ? 'yes' : 'no'}</li>
          <li>
            Pricing:{' '}
            {activeVideo?.pricing?.estimatedUsdPerRun != null
              ? `~$${activeVideo.pricing.estimatedUsdPerRun}/run`
              : activeVideo?.pricing?.usdPerSecondByResolution
                ? 'per-second (see catalog)'
                : activeVideo?.pricing?.note || '—'}
          </li>
          <li>Paid: {activeVideo?.pricing?.paid === false ? 'no' : 'yes'}</li>
        </ul>
      </div>

      {/* Model catalog */}
      <div>
        <h3 className="font-medium mb-2">Model catalog</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-2">Model</th>
                <th className="py-2 pr-2">Provider</th>
                <th className="py-2 pr-2">Kind</th>
                <th className="py-2 pr-2">Caps</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data.models || []).map((m) => (
                <tr key={m.id || m.modelId} className="border-t border-[var(--line)] align-top">
                  <td className="py-2 pr-2">
                    <div className="font-medium">{m.displayName}</div>
                    <div className="text-xs text-[var(--muted)]">{m.modelId}</div>
                    {m.verified ? (
                      <span className="text-[10px] uppercase tracking-wide text-emerald-700">
                        verified
                      </span>
                    ) : (
                      <span className="text-[10px] uppercase tracking-wide text-amber-700">
                        custom
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-2">{m.provider}</td>
                  <td className="py-2 pr-2">{m.kind}</td>
                  <td className="py-2 pr-2 text-xs text-[var(--muted)]">
                    audio:{m.capabilities?.audio ? 'y' : 'n'} · max
                    {m.capabilities?.maxDurationSec ?? '—'}s ·{' '}
                    {(m.capabilities?.resolutions || []).join('/') || 'n/a'}
                  </td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={busy || !m.id}
                        onClick={() => onToggleModel(m)}
                        className="rounded-full border border-[var(--line)] px-2 py-1 text-xs"
                      >
                        {m.enabled ? 'Disable' : 'Enable'}
                      </button>
                      {!m.verified && m.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRemoveModel(m)}
                          className="rounded-full border border-[var(--line)] px-2 py-1 text-xs text-[var(--danger)]"
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={onAddModel} className="rounded-2xl border border-[var(--line)] p-4 space-y-3">
        <p className="text-sm font-medium">Add / update custom model</p>
        <p className="text-xs text-[var(--muted)]">
          Model IDs are validated against provider format. Capabilities are not assumed (no free /
          29s / audio unless you document them). Prefer selecting verified catalog models above.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <select
            className="rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2 text-sm"
            value={custom.provider}
            onChange={(e) => setCustom({ ...custom, provider: e.target.value })}
          >
            <option value="replicate">replicate</option>
            <option value="fal">fal</option>
          </select>
          <select
            className="rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2 text-sm"
            value={custom.kind}
            onChange={(e) => setCustom({ ...custom, kind: e.target.value })}
          >
            <option value="image">image</option>
            <option value="video">video</option>
          </select>
          <input
            className="rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2 text-sm sm:col-span-2"
            placeholder="Official model id (e.g. owner/name)"
            value={custom.modelId}
            onChange={(e) => setCustom({ ...custom, modelId: e.target.value })}
            required
          />
          <input
            className="rounded-xl border border-[var(--line)] bg-white/80 px-3 py-2 text-sm sm:col-span-2"
            placeholder="Display name"
            value={custom.displayName}
            onChange={(e) => setCustom({ ...custom, displayName: e.target.value })}
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
        >
          Save model
        </button>
      </form>

      {/* Audit */}
      <div>
        <h3 className="font-medium mb-2">Configuration audit</h3>
        <ul className="text-xs text-[var(--muted)] space-y-1 max-h-40 overflow-y-auto">
          {(data.audit || []).map((a) => (
            <li key={a.id}>
              {new Date(a.createdAt).toLocaleString()} — {a.action}
            </li>
          ))}
          {!data.audit?.length && <li>No changes yet.</li>}
        </ul>
      </div>
    </section>
  );
}
