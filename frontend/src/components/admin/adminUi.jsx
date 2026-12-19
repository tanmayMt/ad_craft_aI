export function SectionCard({ title, description, children, actions }) {
  return (
    <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 sm:p-6 space-y-4 shadow-sm">
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? (
              <h2 className="font-[family-name:var(--font-display)] text-3xl text-[var(--ink)]">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="text-sm text-[var(--muted)] mt-1 max-w-2xl">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}

export function Panel({ title, subtitle, right, children }) {
  return (
    <SectionCard title={title} description={subtitle} actions={right}>
      {children}
    </SectionCard>
  );
}

export function StatCard({ label, value, hint, tone }) {
  const toneClass =
    tone === 'danger'
      ? 'border-[color-mix(in_srgb,var(--danger)_40%,var(--borderline))] bg-[color-mix(in_srgb,var(--danger)_12%,var(--surface))]'
      : tone === 'ok'
        ? 'border-[var(--borderline)] bg-[var(--surface)]'
        : 'border-[var(--line)] bg-[var(--recessed)]';
  return (
    <div className={`rounded-2xl border px-3.5 py-3 ${toneClass}`}>
      <div className="text-[var(--muted)] text-[11px] uppercase tracking-wide">{label}</div>
      <div className="font-semibold break-words text-[15px] mt-1">{value ?? '—'}</div>
      {hint ? <div className="text-xs text-[var(--muted)] mt-1">{hint}</div> : null}
    </div>
  );
}

export function NumField({ label, value, onChange, hint, min = 0 }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {hint ? <span className="block text-xs text-[var(--muted)] mt-0.5">{hint}</span> : null}
      <input
        type="number"
        min={min}
        className="mt-1.5 w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </label>
  );
}

export function ToggleField({ label, description, checked, onChange }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer rounded-2xl border border-[var(--line)] bg-[var(--recessed)] px-3 py-3">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description ? (
          <span className="block text-xs text-[var(--muted)] mt-0.5">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

export function Badge({ children, tone = 'neutral' }) {
  const tones = {
    neutral: 'bg-[var(--recessed)] text-[var(--muted)]',
    ok: 'bg-[var(--forest-tint)] text-[var(--success)]',
    warn: 'bg-[var(--amber-bg)] text-[var(--amber-ink)]',
    danger: 'bg-[var(--recessed)] text-[var(--danger)]',
    accent: 'bg-[var(--forest-tint)] text-[var(--ink)]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tones[tone] || tones.neutral}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({ children }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--line)] px-4 py-8 text-center text-sm text-[var(--muted)]">
      {children}
    </div>
  );
}

export function PrimaryButton({ children, disabled, onClick, type = 'button' }) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="rounded-full bg-[var(--accent)] text-white px-5 py-2.5 text-sm font-medium disabled:opacity-60"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, disabled, onClick, type = 'button', danger }) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full border px-4 py-2 text-sm hover:bg-[var(--recessed)] disabled:opacity-60 ${
        danger ? 'border-[color-mix(in_srgb,var(--danger)_45%,var(--borderline))] text-[var(--danger)]' : 'border-[var(--line)]'
      }`}
    >
      {children}
    </button>
  );
}

export function providerLabel(p) {
  if (p === 'fal') return 'fal.ai';
  if (p === 'replicate') return 'Replicate';
  if (p === 'gemini') return 'Google Gemini';
  if (p === 'runware') return 'Runware';
  return p || '—';
}

export function formatUsd(n) {
  const v = Number(n || 0);
  return `$${v.toFixed(4)}`;
}

export function capabilitySummary(m) {
  const caps = m?.capabilities || {};
  const duration =
    caps.minDurationSec != null || caps.maxDurationSec != null
      ? `${caps.minDurationSec ?? '—'}–${caps.maxDurationSec ?? '—'}s`
      : 'n/a';
  const audio = caps.audio || caps.nativeAudio ? 'Yes' : 'No';
  return { duration, audio, caps };
}

export function pricingLabel(pricing) {
  if (!pricing) return 'Estimate unavailable';
  if (pricing.estimatedUsdPerRun != null) {
    return `~$${Number(pricing.estimatedUsdPerRun).toFixed(2)} / run (estimate)`;
  }
  if (pricing.usdPerSecondByResolution) {
    return 'Per-second estimate (see details)';
  }
  return pricing.note || 'Estimate unavailable';
}
