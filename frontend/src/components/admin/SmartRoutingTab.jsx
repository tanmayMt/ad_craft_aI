import { useCallback, useEffect, useState } from 'react';
import { adminPlatform } from '../../services/platformService';
import { Badge, Panel } from './adminUi';

export default function SmartRoutingTab({ onError, onSuccess }) {
  const [config, setConfig] = useState(null);
  const [health, setHealth] = useState({});
  const [decisions, setDecisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminPlatform('/smart-routing');
      setConfig(data.config);
      setHealth(data.health || {});
      setDecisions(data.decisions || []);
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message || 'Failed to load smart routing');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!config) return;
    setBusy(true);
    try {
      await adminPlatform('/smart-routing', { method: 'PATCH', data: config });
      onSuccess?.('Smart routing configuration saved.');
      await load();
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading || !config) {
    return <p className="text-sm text-[var(--text-muted)]">Loading Smart Routing configuration…</p>;
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Smart AI Routing & Automatic Fallback"
        subtitle="Control automatic provider selection, fallback retry limits, and customer price/model safety rules."
        right={
          <button
            type="button"
            disabled={busy}
            onClick={handleSave}
            className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-inverse)] disabled:opacity-50"
          >
            Save Routing Rules
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
          <label className="flex items-center gap-2 text-[var(--text-primary)]">
            <input type="checkbox" checked={config.autoRoutingEnabled} onChange={(e) => setConfig({ ...config, autoRoutingEnabled: e.target.checked })} />
            Enable Automatic Smart Routing
          </label>
          <label className="flex items-center gap-2 text-[var(--text-primary)]">
            <input type="checkbox" checked={config.fallbackEnabled} onChange={(e) => setConfig({ ...config, fallbackEnabled: e.target.checked })} />
            Enable Automatic Provider Fallback
          </label>
          <label className="flex items-center gap-2 text-[var(--text-primary)]">
            <input type="checkbox" checked={config.requireApprovalOnPriceIncrease} onChange={(e) => setConfig({ ...config, requireApprovalOnPriceIncrease: e.target.checked })} />
            Require Approval on Price Increase
          </label>
          <label className="flex items-center gap-2 text-[var(--text-primary)]">
            <input type="checkbox" checked={config.requireApprovalOnManualModelChange} onChange={(e) => setConfig({ ...config, requireApprovalOnManualModelChange: e.target.checked })} />
            Lock Manually Selected Model
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Max Fallback Retries (0–5)
            <input type="number" min="0" max="5" value={config.maxRetries} onChange={(e) => setConfig({ ...config, maxRetries: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Provider Priority (comma-separated)
            <input
              type="text"
              value={(config.providerPriority || []).join(', ')}
              onChange={(e) => setConfig({ ...config, providerPriority: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          {['cost', 'quality', 'speed', 'reliability'].map((w) => (
            <label key={w} className="text-[var(--text-secondary)] capitalize">
              {w} weight
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={config.weights?.[w] ?? 0.25}
                onChange={(e) => setConfig({ ...config, weights: { ...config.weights, [w]: Number(e.target.value) } })}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
              />
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Provider Health (Last 7 Days)" subtitle="Historical success rates used by the Smart Routing engine.">
        {Object.keys(health).length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No recent generation jobs recorded in the last 7 days.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(health).map(([prov, st]) => (
              <div key={prov} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold capitalize text-[var(--text-primary)]">{prov}</span>
                  <Badge tone={st.successRate >= 0.8 ? 'emerald' : st.successRate >= 0.5 ? 'amber' : 'rose'}>
                    {Math.round(st.successRate * 100)}% ok
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {st.succeeded} succeeded · {st.failed} failed · {st.total} total
                </p>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Recent Routing Decisions" subtitle="Audit trail of provider selection, fallback usage, and estimated vs actual API cost.">
        {decisions.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No smart routing decisions logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-2 pr-3">Capability</th>
                  <th className="py-2 pr-3">Mode / Tier</th>
                  <th className="py-2 pr-3">Selected</th>
                  <th className="py-2 pr-3">Fallback</th>
                  <th className="py-2 pr-3 text-right">Est. USD</th>
                  <th className="py-2 text-right">Actual USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {decisions.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{d.capability}</td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{d.selectionMode} / {d.qualityTier}</td>
                    <td className="py-2 pr-3 text-[var(--text-primary)]">{d.selectedProvider}:{d.selectedModelId}</td>
                    <td className="py-2 pr-3"><Badge tone={d.fallbackUsed ? 'amber' : 'emerald'}>{d.fallbackUsed ? `Yes (${d.attemptCount})` : 'No'}</Badge></td>
                    <td className="py-2 pr-3 text-right">{d.estimatedCostUsd != null ? `$${Number(d.estimatedCostUsd).toFixed(4)}` : '—'}</td>
                    <td className="py-2 text-right">{d.actualCostUsd != null ? `$${Number(d.actualCostUsd).toFixed(4)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
