import { useEffect, useState } from 'react';
import { adminPlatform } from '../../services/platformService';
import { SectionCard, PrimaryButton } from './adminUi';

function money(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function BusinessOverviewTab({ models }) {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const [plans, setPlans] = useState([]);
  const [planForm, setPlanForm] = useState({ slug: '', name: '', priceInr: 0, credits: 10, enabled: false, marginApproved: true });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [calc, setCalc] = useState({
    apiPurchaseCost: 18.4,
    sellingPrice: 1,
    units: 100,
    extraExpenses: 200,
    usdInrRate: 85,
  });

  async function load() {
    const [overview, business, planData] = await Promise.all([
      adminPlatform('/overview'),
      adminPlatform('/business'),
      adminPlatform('/plans'),
    ]);
    setData(overview);
    setSettings(business.settings);
    setPlans(planData.plans || []);
    setCalc((current) => ({
      ...current,
      sellingPrice: business.settings?.sellingPriceInr ?? current.sellingPrice,
      usdInrRate: business.settings?.usdInrRate ?? current.usdInrRate,
    }));
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  const b = data?.business;
  const revenue = Number(calc.sellingPrice) * Number(calc.units);
  const apiInr = Number(calc.apiPurchaseCost) * Number(calc.usdInrRate);
  const expenses = apiInr + Number(calc.extraExpenses);
  const profit = revenue - expenses;
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
  const expenseInr = Number(b?.apiExpensesUsd || 0) * Number(settings?.usdInrRate || 85);
  const chartMax = Math.max(Number(b?.revenueInr || 0), expenseInr, Math.abs(Number(b?.estimatedProfitInr || 0)), 1);

  async function saveSettings(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const saved = await adminPlatform('/business', { method: 'patch', data: settings });
      setSettings(saved.settings);
      setMessage('Selling price and spending limits saved.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function savePlan(e) {
    e.preventDefault();
    setError('');
    try {
      await adminPlatform('/plans', { method: 'post', data: planForm });
      setMessage('Plan saved. Customers can see the price and credits. Online purchase is still closed.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveModel(model, creditCost) {
    setError('');
    try {
      await adminPlatform('/models/pricing', {
        method: 'patch',
        data: {
          id: model.id,
          creditCost,
          marginApproved: true,
          qualityTier: document.getElementById(`biz-tier-${model.id}`)?.value,
          estimatedUsd: Number(document.getElementById(`biz-usd-${model.id}`)?.value || 0),
        },
      });
      setMessage(`${model.displayName} cost saved.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <SectionCard title="How the company earns" description="Customers pay for credits. The company pays AI services to create images and videos. Earnings are what remains after those costs.">
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        {message ? <p className="text-sm text-[var(--success)]">{message}</p> : null}
        {b ? (
          <>
            <ol className="text-sm space-y-1 list-decimal pl-5 text-[var(--muted)]">
              <li>A customer buys a plan or credit pack.</li>
              <li>The company receives that price. This is revenue.</li>
              <li>Each image or video uses a paid AI service. This is the company cost.</li>
              <li>Estimated profit is revenue minus AI cost and other expenses.</li>
            </ol>
            <p className="text-sm">
              At the current selling price, one customer credit is worth {money(b.sellingPriceInr)} to the company.
              Customers have already used {b.consumedCredits} credits.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <Metric label="Customers" value={b.totalUsers} hint="People who can buy and create" />
              <Metric label="Creations made" value={b.totalGenerations} hint="Images, videos, and other results" />
              <Metric label="Money received" value={money(b.revenueInr)} note={b.revenueSource === 'demo' ? 'Demo data' : 'Recorded payments'} hint="What customers have paid" />
              <Metric label="AI service cost" value={`${money(expenseInr)} · $${Number(b.apiExpensesUsd || 0).toFixed(2)}`} note={b.apiExpensesSource === 'demo' ? 'Demo data' : 'Estimated from creations'} hint="What the company pays to create" />
              <Metric label="Estimated earnings" value={money(b.estimatedProfitInr)} note={b.profitSource === 'demo' ? 'Demo data' : 'Estimate'} hint="Money received minus costs" />
              <Metric label="Share kept" value={`${(Number(b.profitMargin || 0) * 100).toFixed(1)}%`} note={b.profitSource === 'demo' ? 'Demo data' : 'Estimate'} hint="Earnings as a share of money received" />
              <Metric label="Credits customers used" value={b.consumedCredits} hint="Credits already spent on creations" />
              <Metric label="Selling price" value={`${money(b.sellingPriceInr)} per credit`} hint="What one credit is worth to the company" />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Money in, money out, and what is left</p>
              <Bar label="Received" value={Number(b.revenueInr || 0)} max={chartMax} text={money(b.revenueInr)} />
              <Bar label="AI cost" value={expenseInr} max={chartMax} text={money(expenseInr)} />
              <Bar label="Earnings" value={Math.max(0, Number(b.estimatedProfitInr || 0))} max={chartMax} text={money(b.estimatedProfitInr)} />
            </div>
            {b.revenueSource === 'demo' ? (
              <p className="text-xs text-[var(--muted)]">Demo data: no customer payment is recorded yet, so money received is an example figure for this business demo.</p>
            ) : (
              <p className="text-xs text-[var(--muted)]">Money received uses recorded paid purchases only.</p>
            )}
            <p className="text-xs text-[var(--muted)]">
              {b.apiExpensesSource === 'demo'
                ? 'Demo data: AI service cost is an example because no creation cost is stored yet.'
                : 'AI service cost is estimated from completed creations. It is not a final supplier invoice.'}
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--muted)]">Loading earnings…</p>
        )}
      </SectionCard>

      <SectionCard title="Money left for AI services" description="This is the company budget for creating images and videos. Missing confirmed balances are labeled as demo data.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <Metric label="AI credits bought" value={b?.purchasedCredits || 'Not recorded'} hint="Credits purchased from AI services, when recorded" />
          <Metric label="Amount paid for AI services" value={b?.purchasedAmount ? `${b.providerBalances?.[0]?.currency || 'USD'} ${b.purchasedAmount}` : 'Not recorded'} hint="What the company paid AI services" />
          <Metric label="Customer credits used" value={b?.consumedCredits ?? '—'} hint="Credits customers have already spent" />
          <Metric
            label="AI budget left"
            value={b?.remainingBudgetUsd != null ? `$${Number(b.remainingBudgetUsd).toFixed(2)}` : `$${b?.demoProviderBalanceUsd ?? 0}`}
            note={b?.remainingBudgetUsd != null ? 'Confirmed balance' : 'Demo data'}
            hint="Money still available to pay for creations"
          />
        </div>
        {b?.remainingBudgetUsd == null ? (
          <p className="text-xs text-[var(--muted)]">Demo data: no confirmed AI service balance has been entered, so the remaining budget is an example figure.</p>
        ) : (
          <p className="text-xs text-[var(--muted)]">Remaining budget uses the balance entered by the company.</p>
        )}
        {(b?.providerBalances || []).map((wallet) => (
          <p key={`${wallet.provider}-${wallet.purchaseAmount}`} className="text-sm">
            {wallet.provider}: bought {wallet.purchasedCredits ?? 'an unrecorded number of'} credits for {wallet.currency} {wallet.purchaseAmount}. Left: {wallet.verifiedRemaining ?? 'not entered'}.
          </p>
        ))}
        {b?.providerUsage ? (
          <ul className="text-sm space-y-1">
            {Object.entries(b.providerUsage).map(([provider, cost]) => (
              <li key={provider}>{provider} creations have cost about ${Number(cost || 0).toFixed(2)} so far.</li>
            ))}
          </ul>
        ) : null}
      </SectionCard>

      <SectionCard title="Earnings calculator" description="Change the numbers to see what the company would receive, spend, and keep.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <CalcField label="AI service cost in dollars" hint="What the company pays to create" value={calc.apiPurchaseCost} onChange={(apiPurchaseCost) => setCalc({ ...calc, apiPurchaseCost })} />
          <CalcField label="Price charged per credit" hint="What one customer credit sells for" value={calc.sellingPrice} onChange={(sellingPrice) => setCalc({ ...calc, sellingPrice })} />
          <CalcField label="Credits expected to sell" value={calc.units} onChange={(units) => setCalc({ ...calc, units })} />
          <CalcField label="Other company costs" hint="Hosting, support, and similar costs" value={calc.extraExpenses} onChange={(extraExpenses) => setCalc({ ...calc, extraExpenses })} />
          <CalcField label="Rupees per dollar" value={calc.usdInrRate} onChange={(usdInrRate) => setCalc({ ...calc, usdInrRate })} />
        </div>
        <p className="text-sm">
          If customers buy {calc.units} credits at {money(calc.sellingPrice)} each, the company receives {money(revenue)}.
          After AI cost of {money(apiInr)} and other costs of {money(calc.extraExpenses)}, estimated earnings are {money(profit)}.
          That is {margin.toFixed(1)}% of the money received.
        </p>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <Metric label="Money received" value={money(revenue)} hint="Credits sold times price per credit" />
          <Metric label="Total costs" value={money(expenses)} hint="AI cost in rupees plus other costs" />
          <Metric label="Estimated earnings" value={`${money(profit)} · ${margin.toFixed(1)}%`} hint="Money received minus costs" />
        </div>
      </SectionCard>

      {settings ? (
        <SectionCard title="What customers pay, and daily limits" description="Set the price of one credit, the free starter credits, and how many creations are allowed each day.">
          <form onSubmit={saveSettings} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <CalcField label="Selling price per credit (INR)" value={settings.sellingPriceInr} onChange={(sellingPriceInr) => setSettings({ ...settings, sellingPriceInr })} />
            <CalcField label="Free starter credits" value={settings.freeTrialImageAllowance} onChange={(freeTrialImageAllowance) => setSettings({ ...settings, freeTrialImageAllowance })} />
            <CalcField label="Highest cost allowed per creation (USD)" value={settings.maxRequestCostUsd} onChange={(maxRequestCostUsd) => setSettings({ ...settings, maxRequestCostUsd })} />
            <CalcField label="Images per customer per day" value={settings.dailyImageLimit} onChange={(dailyImageLimit) => setSettings({ ...settings, dailyImageLimit })} />
            <CalcField label="Videos per customer per day" value={settings.dailyVideoLimit} onChange={(dailyVideoLimit) => setSettings({ ...settings, dailyVideoLimit })} />
            <CalcField label="Company image limit per day" value={settings.globalDailyImageLimit} onChange={(globalDailyImageLimit) => setSettings({ ...settings, globalDailyImageLimit })} />
            <CalcField label="Company video limit per day" value={settings.globalDailyVideoLimit} onChange={(globalDailyVideoLimit) => setSettings({ ...settings, globalDailyVideoLimit })} />
            <PrimaryButton type="submit">Save prices and limits</PrimaryButton>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard title="What customers can buy" description="Edit the plan name, price, and credits included. Customers see these prices and credit balances on the plans page.">
        <ul className="text-sm space-y-2">
          {plans.map((plan) => (
            <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{plan.name} · {plan.priceInr > 0 ? `₹${plan.priceInr}` : 'Free'} · {plan.credits} credits · {plan.enabled ? 'Visible' : 'Hidden'}</span>
              <button type="button" className="rounded-full border px-3 py-1" onClick={() => setPlanForm({ id: plan.id, slug: plan.slug, name: plan.name, priceInr: plan.priceInr, credits: plan.credits, enabled: plan.enabled, marginApproved: true })}>Edit</button>
            </li>
          ))}
        </ul>
        <form onSubmit={savePlan} className="grid sm:grid-cols-2 gap-2">
          <CalcField label="Plan name" value={planForm.name} onChange={(name) => setPlanForm({ ...planForm, name })} text />
          <CalcField label="Short plan name" hint="Used to identify the plan" value={planForm.slug} onChange={(slug) => setPlanForm({ ...planForm, slug })} text />
          <CalcField label="Price (INR)" value={planForm.priceInr} onChange={(priceInr) => setPlanForm({ ...planForm, priceInr })} />
          <CalcField label="Credits included" value={planForm.credits} onChange={(credits) => setPlanForm({ ...planForm, credits })} />
          <label className="text-sm"><input type="checkbox" checked={planForm.enabled} onChange={(e) => setPlanForm({ ...planForm, enabled: e.target.checked })} /> Show this plan</label>
          <PrimaryButton type="submit">Save plan</PrimaryButton>
        </form>
      </SectionCard>

      <SectionCard title="Creation costs" description="For each creation option, set the customer credits used, the estimated company cost, and the quality level.">
        <ul className="space-y-2">
          {(models || []).map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-48">{m.displayName}</span>
              <label className="text-xs text-[var(--muted)]">Customer credits
                <input className="ml-1 w-20 rounded-xl border px-2 py-1" type="number" defaultValue={m.creditCost ?? 1} id={`biz-cost-${m.id}`} />
              </label>
              <label className="text-xs text-[var(--muted)]">Company cost in dollars
                <input className="ml-1 w-24 rounded-xl border px-2 py-1" type="number" step="0.001" defaultValue={m.pricing?.estimatedUsdPerRun ?? 0} id={`biz-usd-${m.id}`} />
              </label>
              <select className="rounded-xl border px-2 py-1" defaultValue={m.qualityTier || 'professional'} id={`biz-tier-${m.id}`}>
                <option value="economy">Economy</option>
                <option value="professional">Professional</option>
                <option value="premium">Premium</option>
              </select>
              <button type="button" className="rounded-full border px-3 py-1" onClick={() => saveModel(m, Number(document.getElementById(`biz-cost-${m.id}`).value))}>Save</button>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}

function Metric({ label, value, note, hint }) {
  return (
    <div className="rounded-xl border border-[var(--line)] p-3" title={hint || note || label}>
      <div className="text-xs text-[var(--muted)]">{label}</div>
      <div className="font-medium">{value}</div>
      {note ? <div className="text-[11px] text-[var(--muted)]">{note}</div> : null}
      {hint ? <div className="text-[11px] text-[var(--muted)]">{hint}</div> : null}
    </div>
  );
}

function Bar({ label, value, max, text }) {
  const width = Math.max(4, Math.round((Number(value) / max) * 100));
  return (
    <div className="grid grid-cols-[7rem_1fr_auto] items-center gap-2 text-sm">
      <span className="text-[var(--muted)]">{label}</span>
      <div className="h-2 rounded-full bg-[var(--recessed)] overflow-hidden">
        <div className="h-full bg-[var(--forest)]" style={{ width: `${width}%` }} />
      </div>
      <span>{text}</span>
    </div>
  );
}

function CalcField({ label, value, onChange, hint, text = false }) {
  return (
    <label className="text-xs text-[var(--muted)]" title={hint || label}>
      {label}
      {hint ? <span className="block">{hint}</span> : null}
      <input
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-[var(--ink)]"
        type={text ? 'text' : 'number'}
        value={value}
        onChange={(e) => onChange(text ? e.target.value : Number(e.target.value))}
      />
    </label>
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
    <SectionCard title="Pricing plans" description="Set the customer price and included credits. Paid checkout stays closed for now.">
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
      <p className="text-sm">Target profit margin: {data?.minMarginBps != null ? `${(data.minMarginBps / 100).toFixed(0)}%` : '—'} · customer price per credit ₹{data?.revenuePerCreditInr ?? 'not set'}</p>
      <ul className="text-sm space-y-2">
        {(data?.rows || []).map((r) => (
          <li key={`${r.provider}:${r.modelId}`}>{r.modelId} · {r.creditCost} customer credits · {r.estimate?.ok ? `${(r.estimate.marginBps / 100).toFixed(1)}% estimated margin` : 'Margin cannot be calculated yet'}</li>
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
      await adminPlatform('/models/pricing', {
        method: 'patch',
        data: {
          id: model.id,
          creditCost,
          marginApproved,
          qualityTier: document.getElementById(`tier-${model.id}`)?.value,
          estimatedUsd: Number(document.getElementById(`usd-${model.id}`)?.value || 0),
        },
      });
      setMessage(`${model.displayName} pricing saved.`);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <SectionCard title="Model costs and selling credits" description="Set customer credits, estimated provider cost, and quality. A low profit warning asks for an extra confirmation.">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      <ul className="space-y-2">
        {(models || []).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-48">{m.displayName}</span>
            <input className="w-24 rounded-xl border px-2 py-1" type="number" defaultValue={m.creditCost ?? 1} id={`cost-${m.id}`} aria-label={`${m.displayName} credit cost`} />
            <input className="w-28 rounded-xl border px-2 py-1" type="number" step="0.001" defaultValue={m.pricing?.estimatedUsdPerRun ?? 0} id={`usd-${m.id}`} aria-label={`${m.displayName} API cost USD`} />
            <select className="rounded-xl border px-2 py-1" defaultValue={m.qualityTier || 'professional'} id={`tier-${m.id}`} aria-label={`${m.displayName} quality`}>
              <option value="economy">Economy</option>
              <option value="professional">Professional</option>
              <option value="premium">Premium</option>
            </select>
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
