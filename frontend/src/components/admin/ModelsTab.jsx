import { useMemo, useState } from 'react';
import { setAdminModelEnabled, deleteAdminModel } from '../../services/adminService';
import { adminPlatform } from '../../services/platformService';
import AddModelModal from './AddModelModal';
import {
  SectionCard,
  Badge,
  EmptyState,
  PrimaryButton,
  SecondaryButton,
  capabilitySummary,
  pricingLabel,
  providerLabel,
} from './adminUi';

export default function ModelsTab({ data, busy, setBusy, onMessage, onError, onReload }) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState({});
  const [addOpen, setAddOpen] = useState(false);

  const models = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.models || []).filter((m) => {
      if (!q) return true;
      return (
        m.displayName?.toLowerCase().includes(q) ||
        m.modelId?.toLowerCase().includes(q) ||
        m.provider?.toLowerCase().includes(q) ||
        m.kind?.toLowerCase().includes(q)
      );
    });
  }, [data, query]);

  async function toggle(m) {
    const next = !m.enabled;
    if (
      !window.confirm(
        next ? `Enable ${m.displayName}?` : `Disable ${m.displayName}? Disabled models cannot be selected for new jobs.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await setAdminModelEnabled(m.id, next);
      await onReload?.();
      onMessage?.(`${m.displayName} ${next ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(m) {
    if (!window.confirm(`Remove custom model ${m.displayName}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await deleteAdminModel(m.id);
      await onReload?.();
      onMessage?.('Custom model removed.');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <p className="text-sm text-[var(--muted)]">Loading models…</p>;
  }

  return (
    <div className="space-y-5">
      <SectionCard
        title="AI Models"
        description="Searchable catalog. Technical IDs and advanced capabilities stay inside Details."
        actions={
          <>
            <SecondaryButton
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const data = await adminPlatform('/models/discover', { method: 'post', data: {} });
                  onMessage?.(`Discovered ${data.models?.length || 0} Gemini models from the live API.`);
                  await onReload?.();
                } catch (err) {
                  onError?.(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Discover Gemini models
            </SecondaryButton>
            <PrimaryButton onClick={() => setAddOpen(true)}>+ Add New Model</PrimaryButton>
          </>
        }
      >
        <input
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5 text-sm"
          placeholder="Search by name, provider, or type…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {!models.length ? (
          <EmptyState>No models match your search.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {models.map((m) => {
              const { duration, audio, caps } = capabilitySummary(m);
              const open = Boolean(expanded[m.id || m.modelId]);
              return (
                <li
                  key={m.id || m.modelId}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-base">{m.displayName}</p>
                        {m.verified ? <Badge tone="ok">Verified</Badge> : <Badge tone="warn">Custom</Badge>}
                        {m.enabled ? <Badge tone="accent">Enabled</Badge> : <Badge>Disabled</Badge>}
                      </div>
                      <p className="text-sm text-[var(--muted)]">
                        {providerLabel(m.provider)} · {m.kind || 'model'} · {m.qualityTier || 'professional'} · {m.creditCost ?? 1} credits
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        Duration {duration} · Audio {audio} · {pricingLabel(m.pricing)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SecondaryButton
                        onClick={() =>
                          setExpanded((s) => ({
                            ...s,
                            [m.id || m.modelId]: !open,
                          }))
                        }
                      >
                        {open ? 'Hide Details' : 'View Details'}
                      </SecondaryButton>
                      <SecondaryButton
                        disabled={busy || !m.modelId}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const result = await adminPlatform('/models/verify', {
                              method: 'post',
                              data: { provider: m.provider, modelId: m.modelId },
                            });
                            onMessage?.(
                              result.available
                                ? `${m.displayName} is available.`
                                : `${m.displayName} was not found on the live provider list.`
                            );
                            await onReload?.();
                          } catch (err) {
                            onError?.(err.message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Test
                      </SecondaryButton>
                      <SecondaryButton disabled={busy || !m.id} onClick={() => toggle(m)}>
                        {m.enabled ? 'Disable' : 'Enable'}
                      </SecondaryButton>
                      {!m.verified && m.id ? (
                        <SecondaryButton disabled={busy} danger onClick={() => remove(m)}>
                          Remove
                        </SecondaryButton>
                      ) : null}
                    </div>
                  </div>

                  {open && (
                    <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--recessed)] p-3 text-xs space-y-2">
                      <p>
                        <span className="text-[var(--muted)]">Official model ID:</span>{' '}
                        <code className="font-mono">{m.modelId}</code>
                      </p>
                      {m.docsUrl ? (
                        <p>
                          <a
                            href={m.docsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--accent)]"
                          >
                            Official documentation
                          </a>
                        </p>
                      ) : null}
                      <ul className="grid sm:grid-cols-2 gap-1 text-[var(--muted)]">
                        <li>Engine: {caps.engine || '—'}</li>
                        <li>Inputs: {(caps.inputTypes || []).join(', ') || '—'}</li>
                        <li>
                          Native single-request:{' '}
                          {caps.singleRequest ? 'yes' : 'no'}
                          {caps.multiScenePromo
                            ? ' (longer promos may stitch multiple clips)'
                            : caps.singleRequest
                              ? ' (duration limited to model native range)'
                              : ''}
                        </li>
                        <li>Resolutions: {(caps.resolutions || []).join(', ') || 'n/a'}</li>
                        <li>Paid model: {m.pricing?.paid === false ? 'no' : 'yes / assumed'}</li>
                        <li>Paid eligible: {m.paidEligible === false ? 'no' : 'yes'}</li>
                        <li>Free eligible: {m.freeEligible ? 'yes' : 'no'}</li>
                        <li>Last verification: {m.lastVerificationStatus || 'not checked'}</li>
                        <li>Notes: {m.notes || m.pricing?.note || '—'}</li>
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <AddModelModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        verifiedCatalog={data.verifiedCatalog}
        busy={busy}
        setBusy={setBusy}
        onMessage={onMessage}
        onError={onError}
        onSaved={onReload}
      />
    </div>
  );
}
