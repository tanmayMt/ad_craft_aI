import { useEffect, useState } from 'react';
import { adminPlatform } from '../../services/platformService';
import { SectionCard, PrimaryButton } from './adminUi';

export function BusinessOverviewTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminPlatform('/overview').then(setData).catch((err) => setError(err.message));
  }, []);
  const a = data?.analytics;
  return (
    <SectionCard title="Business Overview" description="Figures come from users, jobs, and verified payments. Estimated contribution is not net profit.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {a ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          {Object.entries(a).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-[var(--line)] p-3">
              <div className="text-xs text-[var(--muted)]">{k}</div>
              <div className="font-medium break-words whitespace-pre-wrap">
                {v && typeof v === 'object' ? JSON.stringify(v) : String(v)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Loading analytics…</p>
      )}
    </SectionCard>
  );
}

export function UsersAdminTab() {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    adminPlatform('/users').then((d) => setUsers(d.users || [])).catch((err) => setError(err.message));
  }, []);
  return (
    <SectionCard title="User Management" description="Wallet balances are read from CreditWallet. No balances are invented.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <ul className="divide-y text-sm">
        {users.map((u) => (
          <li key={u.id} className="py-2 flex justify-between gap-3">
            <span>{u.email} · {u.role}</span>
            <span className="font-mono-ui">{u.creditWallet?.balance ?? 0} credits</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function PlansAdminTab() {
  const [data, setData] = useState({ plans: [], packages: [] });
  const [error, setError] = useState('');
  const [form, setForm] = useState({ slug: '', name: '', priceInr: 0, credits: 0, enabled: false, marginApproved: false });

  async function load() {
    setData(await adminPlatform('/plans'));
  }
  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    try {
      await adminPlatform('/plans', { method: 'post', data: form });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <SectionCard title="Subscription Plans" description="Paid plans stay disabled until marginApproved is true.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <ul className="text-sm space-y-2">
        {(data.plans || []).map((p) => (
          <li key={p.id}>{p.name} · ₹{p.priceInr} · {p.credits} credits · {p.enabled ? 'enabled' : 'disabled'}</li>
        ))}
      </ul>
      <form onSubmit={save} className="grid sm:grid-cols-2 gap-2">
        <input className="rounded-xl border px-3 py-2 text-sm" placeholder="code" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
        <input className="rounded-xl border px-3 py-2 text-sm" placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="rounded-xl border px-3 py-2 text-sm" type="number" placeholder="price INR" value={form.priceInr} onChange={(e) => setForm({ ...form, priceInr: Number(e.target.value) })} />
        <input className="rounded-xl border px-3 py-2 text-sm" type="number" placeholder="credits" value={form.credits} onChange={(e) => setForm({ ...form, credits: Number(e.target.value) })} />
        <label className="text-sm"><input type="checkbox" checked={form.marginApproved} onChange={(e) => setForm({ ...form, marginApproved: e.target.checked })} /> Margin reviewed</label>
        <label className="text-sm"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Enable</label>
        <PrimaryButton type="submit">Save plan</PrimaryButton>
      </form>
    </SectionCard>
  );
}

export function PackagesAdminTab() {
  const [packages, setPackages] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    adminPlatform('/packages').then((d) => setPackages(d.packages || [])).catch((err) => setError(err.message));
  }, []);
  return (
    <SectionCard title="Credit Packages">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <ul className="text-sm space-y-2">
        {packages.map((p) => (
          <li key={p.id}>{p.name} · {p.credits} credits · ₹{p.priceInr} · {p.enabled ? 'enabled' : 'disabled'}</li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function CreditsAdminTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    adminPlatform('/credits').then((d) => setRows(d.transactions || [])).catch(() => {});
  }, []);
  return (
    <SectionCard title="Credit Transactions">
      <ul className="text-sm space-y-2">
        {rows.map((t) => (
          <li key={t.id}>{t.user?.email} · {t.type} · {t.amount} · {t.note || ''}</li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function PaymentsAdminTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    adminPlatform('/payments').then((d) => setRows(d.payments || [])).catch(() => {});
  }, []);
  return (
    <SectionCard title="Payments & Invoices" description="Only backend-verified payments appear as paid.">
      <ul className="text-sm space-y-2">
        {rows.map((p) => (
          <li key={p.id}>{p.status} · ₹{Math.round((p.amountMinor || 0) / 100)} · {p.providerOrderId}</li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function RoutingAdminTab() {
  const [routing, setRouting] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    adminPlatform('/routing').then((d) => setRouting(d.routing)).catch((err) => setError(err.message));
  }, []);

  async function save() {
    try {
      const data = await adminPlatform('/routing', { method: 'patch', data: { routing } });
      setRouting(data.routing);
      setMessage('Capability routing saved. No provider was switched automatically.');
    } catch (err) {
      setError(err.message);
    }
  }

  if (!routing) return <p className="text-sm text-[var(--muted)]">Loading routing…</p>;
  return (
    <SectionCard title="Provider Routing" description="Each capability keeps its own provider and model. Failures do not fall back to another vendor.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      <div className="space-y-2">
        {Object.entries(routing).map(([cap, target]) => (
          <div key={cap} className="grid sm:grid-cols-3 gap-2 text-sm">
            <div className="py-2">{cap}</div>
            <select className="rounded-xl border px-3 py-2" value={target.provider} onChange={(e) => setRouting({ ...routing, [cap]: { ...target, provider: e.target.value } })}>
              <option value="gemini">Gemini</option>
              <option value="replicate">Replicate</option>
              <option value="fal">fal.ai</option>
              <option value="runware">Runware</option>
            </select>
            <input className="rounded-xl border px-3 py-2" value={target.modelId || ''} onChange={(e) => setRouting({ ...routing, [cap]: { ...target, modelId: e.target.value } })} />
          </div>
        ))}
      </div>
      <PrimaryButton onClick={save}>Save routing</PrimaryButton>
    </SectionCard>
  );
}

export function WalletsAdminTab() {
  const [wallets, setWallets] = useState([]);
  const [form, setForm] = useState({ provider: 'gemini', purchaseAmount: 0, purchasedAt: new Date().toISOString().slice(0, 10), notes: '' });
  const [error, setError] = useState('');
  async function load() {
    const data = await adminPlatform('/wallets');
    setWallets(data.wallets || []);
  }
  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);
  async function save(e) {
    e.preventDefault();
    try {
      await adminPlatform('/wallets', { method: 'post', data: form });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <SectionCard title="Provider Wallets" description="Record company purchases. Remaining balances are stored only when Admin enters them. The app never invents provider balances or auto-recharges.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <ul className="text-sm space-y-2">
        {wallets.map((w) => (
          <li key={w.id}>{w.provider} · {w.currency} {w.purchaseAmount} · verified remaining: {w.verifiedRemaining ?? 'not supplied'}</li>
        ))}
      </ul>
      <form onSubmit={save} className="grid sm:grid-cols-2 gap-2">
        <input className="rounded-xl border px-3 py-2 text-sm" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} />
        <input className="rounded-xl border px-3 py-2 text-sm" type="number" value={form.purchaseAmount} onChange={(e) => setForm({ ...form, purchaseAmount: Number(e.target.value) })} />
        <input className="rounded-xl border px-3 py-2 text-sm" type="date" value={form.purchasedAt} onChange={(e) => setForm({ ...form, purchasedAt: e.target.value })} />
        <input className="rounded-xl border px-3 py-2 text-sm" placeholder="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <PrimaryButton type="submit">Record purchase</PrimaryButton>
      </form>
    </SectionCard>
  );
}

export function ProfitAdminTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminPlatform('/profit').then(setData).catch((err) => setError(err.message));
  }, []);
  return (
    <SectionCard title="Profit Analytics" description="Margins use the lowest enabled plan revenue per credit. Provider costs are estimates.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <p className="text-sm">Minimum margin: {data?.minMarginBps} bps · revenue/credit ₹{data?.revenuePerCreditInr ?? 'n/a'}</p>
      <ul className="text-sm space-y-2">
        {(data?.rows || []).map((r) => (
          <li key={`${r.provider}:${r.modelId}`}>{r.provider}/{r.modelId} · credits {r.creditCost} · {r.estimate?.ok ? `${r.estimate.marginBps} bps` : r.estimate?.reason}</li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function TemplatesAdminTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    adminPlatform('/templates').then((d) => setRows(d.templates || [])).catch(() => {});
  }, []);
  return (
    <SectionCard title="Templates">
      <ul className="text-sm space-y-2">
        {rows.map((t) => (
          <li key={t.id}>{t.title} · {t.capability} · {t.enabled ? 'enabled' : 'disabled'}</li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function PricingAdminTab({ models }) {
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function save(model, creditCost, marginApproved) {
    try {
      await adminPlatform('/models/pricing', { method: 'patch', data: { id: model.id, creditCost, marginApproved } });
      setMessage(`${model.displayName} pricing saved.`);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <SectionCard title="Model Pricing" description="A margin below the configured minimum requires an explicit approval.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      <ul className="space-y-2">
        {(models || []).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-48">{m.displayName}</span>
            <input className="w-24 rounded-xl border px-2 py-1" type="number" defaultValue={m.creditCost ?? 1} id={`cost-${m.id}`} />
            <button type="button" className="rounded-full border px-3 py-1" onClick={() => save(m, Number(document.getElementById(`cost-${m.id}`).value), false)}>Save</button>
            <button type="button" className="rounded-full border px-3 py-1" onClick={() => save(m, Number(document.getElementById(`cost-${m.id}`).value), true)}>Save with approval</button>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function PromotionsAdminTab() {
  return (
    <SectionCard title="Promotions & Referrals" description="Signup promotional credits are granted from Business Settings free-trial allowance. Referral codes are not enabled, so no referral rewards are shown.">
      <p className="text-sm text-[var(--muted)]">Admin can still grant plan credits only through verified payments. Promotional signup credits expire after 365 days if unused.</p>
    </SectionCard>
  );
}
