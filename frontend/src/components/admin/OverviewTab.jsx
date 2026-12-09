import {
  SectionCard,
  StatCard,
  PrimaryButton,
  SecondaryButton,
  providerLabel,
  formatUsd,
} from './adminUi';

export default function OverviewTab({
  dash,
  providers,
  busy,
  onSync,
  onAcknowledgeAlert,
  onResume,
  onGoTab,
}) {
  const jobs = dash?.localStats?.jobs;
  const costs = dash?.localStats?.estimatedCosts;
  const today = dash?.localStats?.globalToday;
  const routing = dash?.routing || providers?.routing;
  const creditAlert = dash?.settings?.creditAlert || providers?.creditAlert;
  const replicateConn = providers?.connections?.replicate || dash?.provider?.connection;
  const falConfigured = providers?.connections?.fal?.configured;
  const freeCredits = providers?.freeCredits;
  const replicateCredits = freeCredits?.replicate || replicateConn?.credits;
  const falCredits = freeCredits?.fal;
  const spend = dash?.localStats?.providerSpend;

  return (
    <div className="space-y-6">
      {creditAlert?.active && (
        <div className="rounded-3xl border border-red-300 bg-red-50 px-5 py-4 text-sm">
          <p className="font-semibold text-[var(--danger)] mb-1">
            Provider credits insufficient — generations paused
          </p>
          <p className="mb-2">{creditAlert.message}</p>
          <p className="text-xs text-[var(--muted)] mb-3">
            New jobs are blocked until billing is restored. Successful promo scenes stay preserved.
            Providers never auto-switch.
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
            <a
              href="https://fal.ai/dashboard/billing"
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
            >
              Open fal.ai billing
            </a>
            <SecondaryButton disabled={busy} onClick={onAcknowledgeAlert}>
              Acknowledge alert
            </SecondaryButton>
            <SecondaryButton disabled={busy} onClick={onResume}>
              Resume generations
            </SecondaryButton>
          </div>
        </div>
      )}

      <SectionCard
        title="Usage snapshot"
        description={`${today?.dateRangeLabel || 'Live application totals'} · App quota is separate from provider billing credits.`}
        actions={
          <SecondaryButton disabled={busy} onClick={onSync}>
            Sync Replicate predictions
          </SecondaryButton>
        }
      >
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard label="Images generated" value={jobs?.imageGenerations ?? '—'} />
          <StatCard label="Video jobs" value={jobs?.videoGenerations ?? '—'} />
          <StatCard label="Successful" value={jobs?.successful ?? '—'} tone="ok" />
          <StatCard label="Pending" value={jobs?.pending ?? '—'} />
          <StatCard label="Failed" value={jobs?.failed ?? '—'} tone="danger" />
          <StatCard
            label="Est. API cost"
            value={formatUsd(costs?.totalUsd)}
            hint="Estimate only — not an invoice"
          />
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
          <StatCard
            label="Today's images (app)"
            value={`${today?.images ?? 0} / ${today?.imageLimit ?? '—'}`}
            hint={`${today?.imagesRemaining ?? 0} remaining · ${today?.timezone || ''}`}
          />
          <StatCard
            label="Today's videos (app)"
            value={`${today?.videos ?? 0} / ${today?.videoLimit ?? '—'}`}
            hint={`${today?.videosRemaining ?? 0} remaining`}
          />
          <StatCard
            label="Final videos completed"
            value={spend?.finalVideosSucceeded ?? jobs?.finalVideosSucceeded ?? '—'}
            hint="Counts toward user video limits"
          />
          <StatCard
            label="Provider API requests"
            value={spend?.providerRequestsTotal ?? jobs?.providerRequestsTotal ?? '—'}
            hint="Scene / clip calls (separate from final videos)"
          />
        </div>
      </SectionCard>

      <SectionCard title="Active configuration" description="What new generation jobs use right now.">
        <div className="grid sm:grid-cols-2 gap-3">
          <StatCard
            label="Image provider / model"
            value={`${providerLabel(routing?.imageProvider)} · ${routing?.imageModelId || '—'}`}
          />
          <StatCard
            label="Video provider / model"
            value={`${providerLabel(routing?.videoProvider)} · ${routing?.videoModelId || '—'}`}
          />
          <StatCard
            label="Replicate connection"
            value={
              replicateConn?.connected
                ? `Connected${replicateConn.account?.username ? ` (@${replicateConn.account.username})` : ''}`
                : replicateConn?.error || replicateConn?.status === 'error'
                  ? `Error: ${replicateConn.error || 'unavailable'}`
                  : 'Not checked'
            }
            tone={replicateConn?.connected ? 'ok' : undefined}
          />
          <StatCard
            label="fal.ai connection"
            value={falConfigured ? 'API key configured' : 'No API key configured'}
            hint="Use API Keys tab to test"
          />
          <StatCard
            label="Replicate free / credit status"
            value={replicateCredits?.display || 'Unavailable via API'}
            hint={replicateCredits?.note || 'Never invent balances — check Replicate billing'}
          />
          <StatCard
            label="fal.ai free / credit status"
            value={falCredits?.display || 'Unavailable via API'}
            hint={
              falCredits?.prepaidBalanceUsd != null
                ? `Prepaid ${falCredits.currency || 'USD'} ${Number(falCredits.prepaidBalanceUsd).toFixed(2)} is not free trial`
                : falCredits?.note || 'Never invent balances — check fal.ai billing'
            }
          />
          <StatCard
            label="Estimated vs billing"
            value="Estimates ≠ invoices"
            hint={costs?.note}
          />
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          <PrimaryButton onClick={() => onGoTab('providers')}>Change providers</PrimaryButton>
          <SecondaryButton onClick={() => onGoTab('models')}>Manage models</SecondaryButton>
          <a
            href="https://replicate.com/account/billing"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
          >
            Replicate billing
          </a>
          <a
            href="https://fal.ai/dashboard/billing"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm hover:bg-white/70"
          >
            fal.ai billing
          </a>
        </div>
      </SectionCard>

      <SectionCard
        title="Estimated cost by model"
        description="Catalog list-price estimates only. Open provider billing for actual charges."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Jobs</th>
                <th className="py-2 pr-3">Provider requests</th>
                <th className="py-2">Est. USD</th>
              </tr>
            </thead>
            <tbody>
              {(dash?.localStats?.usageByModel || []).map((row) => (
                <tr key={`${row.model}-${row.type}`} className="border-t border-[var(--line)]">
                  <td className="py-2 pr-3">{row.model}</td>
                  <td className="py-2 pr-3">{row.type}</td>
                  <td className="py-2 pr-3">{row.count}</td>
                  <td className="py-2 pr-3">{row.providerRequests ?? '—'}</td>
                  <td className="py-2">{formatUsd(row.estimatedCostUsd)}</td>
                </tr>
              ))}
              {!dash?.localStats?.usageByModel?.length && (
                <tr>
                  <td colSpan={5} className="py-3 text-[var(--muted)]">
                    No generation jobs yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
