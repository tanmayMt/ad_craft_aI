import { SectionCard, Badge, EmptyState, providerLabel } from './adminUi';

export default function ActivityLogsTab({ data }) {
  const rows = data?.audit || [];

  if (!data) {
    return <p className="text-sm text-[var(--muted)]">Loading activity…</p>;
  }

  return (
    <SectionCard
      title="Activity Logs"
      description="Configuration changes made by administrators. Messages are written for people, not engineers."
    >
      {!rows.length ? (
        <EmptyState>No configuration changes recorded yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Administrator</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Provider</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-[var(--line)] align-top">
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {new Date(a.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">{a.adminEmail || a.adminName || 'System'}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium">{a.label || humanize(a.action)}</div>
                    {a.details?.applied?.activeImageModelId || a.details?.applied?.activeVideoModelId ? (
                      <div className="text-xs text-[var(--muted)] mt-0.5">
                        {a.details.applied.activeImageModelId
                          ? `Image model → ${a.details.applied.activeImageModelId}`
                          : null}
                        {a.details.applied.activeImageModelId &&
                        a.details.applied.activeVideoModelId
                          ? ' · '
                          : null}
                        {a.details.applied.activeVideoModelId
                          ? `Video model → ${a.details.applied.activeVideoModelId}`
                          : null}
                      </div>
                    ) : null}
                    {a.action === 'admin.generation' ? (
                      <div className="text-xs text-[var(--muted)] mt-0.5">
                        {[a.details?.capability, a.details?.provider, a.details?.model, a.details?.outcome]
                          .filter(Boolean)
                          .join(' · ')}
                        {a.details?.estimatedCostUsd != null
                          ? ` · est. $${Number(a.details.estimatedCostUsd).toFixed(4)}`
                          : ''}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-3">
                    {a.provider ? providerLabel(a.provider) : '—'}
                  </td>
                  <td className="py-2.5">
                    {a.status === 'failed' ? (
                      <Badge tone="danger">Failed</Badge>
                    ) : (
                      <Badge tone="ok">Success</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

function humanize(action) {
  if (!action) return 'Configuration change';
  return String(action)
    .replace(/\./g, ' · ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
