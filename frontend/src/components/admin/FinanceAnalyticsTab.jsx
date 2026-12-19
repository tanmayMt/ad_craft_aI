import { useCallback, useEffect, useState } from 'react';
import { adminPlatform } from '../../services/platformService';
import { Badge, Panel, StatCard } from './adminUi';

const EXPENSE_CATEGORIES = [
  'initial_investment',
  'infrastructure',
  'ai_provider',
  'salaries',
  'marketing',
  'database_storage',
  'domain_hosting',
  'payment_fees',
  'refunds_failed',
  'other',
];

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function FinanceAnalyticsTab({ onError, onSuccess }) {
  const [expensesData, setExpensesData] = useState(null);
  const [infra, setInfra] = useState(null);
  const [media, setMedia] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [newExp, setNewExp] = useState({
    category: 'infrastructure',
    title: '',
    amountInr: '',
    frequency: 'monthly',
    provider: '',
    isActual: true,
    notes: '',
  });

  // 1. Initial Investment Calculator
  const [initCalc, setInitCalc] = useState({
    domainInr: 1200,
    hostingInr: 2500,
    openrouterUsd: 20,
    falUsd: 50,
    runwareUsd: 30,
    dbStorageInr: 2000,
    setupInr: 3000,
    contingencyInr: 6800,
  });

  // 2. Generation Profit Calculator
  const [genCalc, setGenCalc] = useState({
    apiCostUsd: 0.005,
    operationalInr: 0.5,
    storageInr: 0.1,
    feePct: 2,
    riskPct: 5,
    taxPct: 18,
    targetMarginPct: 40,
    sellingPriceInr: 5,
    credits: 5,
  });

  // 3. Monthly Business Profit Simulator
  const [sim, setSim] = useState({
    totalUsers: 500,
    conversionPct: 8,
    avgSubPriceInr: 499,
    apiCostPerPayingInr: 120,
    apiCostPerFreeInr: 8,
    infraInr: 7155,
    salariesInr: 0,
    marketingInr: 5000,
    storageDbInr: 1800,
    gatewayFeePct: 2,
    taxPct: 18,
    otherOpsInr: 1000,
  });

  // 4. Break-Even Calculator
  const [be, setBe] = useState({
    fixedMonthlyInr: 14955,
    avgRevenuePerPayingInr: 499,
    variableCostPerPayingInr: 195,
  });

  // 5. Media Storage Cost Calculator
  const [storageCalc, setStorageCalc] = useState({
    storedGb: 50,
    freeGb: 10,
    usdPerGb: 0.015,
    classAOpsMillions: 0.5,
    classBOpsMillions: 2,
    retentionDays: 30,
  });

  // 6. Subscription Profitability Calculator
  const [subCalc, setSubCalc] = useState({
    planPriceInr: 999,
    credits: 1300,
    discountPct: 0,
    taxPct: 18,
    gatewayFeePct: 2,
    avgApiCostPerCreditUsd: 0.004,
    opsPerCreditInr: 0.05,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [expRes, infraRes, mediaRes] = await Promise.all([
        adminPlatform('/expenses'),
        adminPlatform('/infrastructure'),
        adminPlatform('/media'),
      ]);
      setExpensesData(expRes);
      setInfra(infraRes.infrastructure);
      setMedia(mediaRes.media);
      if (infraRes.infrastructure) {
        const inf = infraRes.infrastructure;
        setInitCalc((prev) => ({
          ...prev,
          openrouterUsd: inf.openrouterBudgetUsd ?? prev.openrouterUsd,
          falUsd: inf.falBudgetUsd ?? prev.falUsd,
          runwareUsd: inf.runwareBudgetUsd ?? prev.runwareUsd,
        }));
        setSim((prev) => ({
          ...prev,
          infraInr: inf.monthlyInfrastructureBudgetInr ?? prev.infraInr,
        }));
      }
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message || 'Failed to load finance data');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    load();
  }, [load]);

  const usdRate = Number(infra?.usdToInrRate || 95);

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!newExp.title.trim() || !newExp.amountInr) return;
    setBusy(true);
    try {
      await adminPlatform('/expenses', {
        method: 'POST',
        data: { ...newExp, amountInr: Number(newExp.amountInr) },
      });
      setNewExp({ category: 'infrastructure', title: '', amountInr: '', frequency: 'monthly', provider: '', isActual: true, notes: '' });
      onSuccess?.('Expense recorded.');
      await load();
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (id) => {
    setBusy(true);
    try {
      await adminPlatform(`/expenses/${id}`, { method: 'DELETE' });
      onSuccess?.('Expense deleted.');
      await load();
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInfra = async () => {
    if (!infra) return;
    setBusy(true);
    try {
      await adminPlatform('/infrastructure', {
        method: 'PATCH',
        data: {
          usdToInrRate: Number(infra.usdToInrRate),
          openrouterBudgetUsd: Number(infra.openrouterBudgetUsd),
          falBudgetUsd: Number(infra.falBudgetUsd),
          runwareBudgetUsd: Number(infra.runwareBudgetUsd),
          initialFundingInr: Number(infra.initialFundingInr),
          monthlyInfrastructureBudgetInr: Number(infra.monthlyInfrastructureBudgetInr),
        },
      });
      onSuccess?.('Infrastructure assumptions saved. INR figures updated from exchange rate.');
      await load();
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleMediaCleanup = async () => {
    setBusy(true);
    try {
      const res = await adminPlatform('/media/cleanup', { method: 'POST' });
      onSuccess?.(`Cleaned up ${res.cleaned} expired media asset(s).`);
      await load();
    } catch (err) {
      onError?.(err?.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  // --- Computed calculator outputs ---
  // 1. Initial Investment
  const initProviderInr = (initCalc.openrouterUsd + initCalc.falUsd + initCalc.runwareUsd) * usdRate;
  const initTotalInr =
    initCalc.domainInr +
    initCalc.hostingInr +
    initProviderInr +
    initCalc.dbStorageInr +
    initCalc.setupInr +
    initCalc.contingencyInr;

  // 2. Generation Profit
  const genApiInr = genCalc.apiCostUsd * usdRate;
  const genFeeInr = genCalc.sellingPriceInr * (genCalc.feePct / 100);
  const genRiskInr = genApiInr * (genCalc.riskPct / 100);
  const genTotalCostInr = genApiInr + genCalc.operationalInr + genCalc.storageInr + genFeeInr + genRiskInr;
  const genNetRevInr = genCalc.sellingPriceInr / (1 + genCalc.taxPct / 100);
  const genMinNetPriceInr = genTotalCostInr / Math.max(0.05, 1 - genCalc.targetMarginPct / 100);
  const genProfitInr = genNetRevInr - genTotalCostInr;
  const genMarginPct = genNetRevInr > 0 ? (genProfitInr / genNetRevInr) * 100 : -100;

  // 3. Monthly Business Profit Simulator
  const simPaying = Math.round(sim.totalUsers * (sim.conversionPct / 100));
  const simFree = Math.max(0, sim.totalUsers - simPaying);
  const simGrossRev = simPaying * sim.avgSubPriceInr;
  const simNetRev = simGrossRev / (1 + sim.taxPct / 100);
  const simGatewayFees = simGrossRev * (sim.gatewayFeePct / 100);
  const simApiCost = simPaying * sim.apiCostPerPayingInr + simFree * sim.apiCostPerFreeInr;
  const simTotalExp =
    simApiCost + sim.infraInr + sim.salariesInr + sim.marketingInr + sim.storageDbInr + simGatewayFees + sim.otherOpsInr;
  const simProfit = simNetRev - simTotalExp;
  const simMarginPct = simNetRev > 0 ? (simProfit / simNetRev) * 100 : -100;

  // 4. Break-Even
  const beContribution = be.avgRevenuePerPayingInr - be.variableCostPerPayingInr;
  const beAchievable = beContribution > 0;
  const beCustomers = beAchievable ? Math.ceil(be.fixedMonthlyInr / beContribution) : null;

  // 5. Media Storage
  const billableGb = Math.max(0, storageCalc.storedGb - storageCalc.freeGb);
  const storageUsd =
    billableGb * storageCalc.usdPerGb +
    storageCalc.classAOpsMillions * 4.5 +
    storageCalc.classBOpsMillions * 0.36;
  const storageInr = storageUsd * usdRate;

  // 6. Subscription Profitability (100% credit consumption)
  const subDiscountedGross = subCalc.planPriceInr * (1 - subCalc.discountPct / 100);
  const subNetRev = subDiscountedGross / (1 + subCalc.taxPct / 100);
  const subGatewayFee = subDiscountedGross * (subCalc.gatewayFeePct / 100);
  const subApiCost = subCalc.credits * subCalc.avgApiCostPerCreditUsd * usdRate;
  const subOpsCost = subCalc.credits * subCalc.opsPerCreditInr;
  const subTotalCost = subGatewayFee + subApiCost + subOpsCost;
  const subProfit = subNetRev - subTotalCost;
  const subMarginPct = subNetRev > 0 ? (subProfit / subNetRev) * 100 : -100;

  if (loading) {
    return <p className="text-sm text-[var(--text-muted)]">Loading Finance &amp; Business Analytics…</p>;
  }

  const summary = expensesData?.summary || {};
  const expenses = expensesData?.expenses || [];

  return (
    <div className="space-y-6">
      {/* Actual Recorded vs Projected Financial Summary */}
      <Panel
        title="Actual recorded finances"
        subtitle="Verified payments and recorded actual expenses are kept separate from hypothetical calculators below."
        right={
          <button
            type="button"
            onClick={() =>
              downloadCsv('adcraft-expenses.csv', [
                ['Title', 'Category', 'Frequency', 'Type', 'Amount INR', 'Provider', 'Date'],
                ...expenses.map((e) => [
                  e.title,
                  e.category,
                  e.frequency,
                  e.isActual ? 'Actual' : 'Projected',
                  e.amountInr,
                  e.provider || '',
                  e.incurredAt,
                ]),
              ])
            }
            className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Export Expenses CSV
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Verified Revenue (Actual)" value={`₹${(summary.actualRevenueInr || 0).toLocaleString()}`} sub={`${summary.verifiedPaymentsCount || 0} paid orders`} tone="emerald" />
          <StatCard label="Recorded Expenses (Actual)" value={`₹${(summary.totalActualExpensesInr || 0).toLocaleString()}`} sub={`Monthly: ₹${(summary.actualMonthlyInr || 0).toLocaleString()}`} tone="amber" />
          <StatCard
            label="Actual Operating Profit / Loss"
            value={`₹${(summary.actualOperatingProfitInr || 0).toLocaleString()}`}
            sub={summary.actualOperatingProfitInr >= 0 ? 'Positive operating result' : 'Operating loss'}
            tone={summary.actualOperatingProfitInr >= 0 ? 'emerald' : 'rose'}
          />
          <StatCard label="Customer Conversion" value={`${summary.conversionRatePct || 0}%`} sub={`${summary.payingUsersCount || 0} paying / ${summary.totalUsers || 0} total`} tone="sky" />
        </div>
      </Panel>

      {/* Infrastructure & Exchange Rate Assumptions */}
      {infra && (
        <Panel
          title="Infrastructure & exchange rate assumptions"
          subtitle="Editable planning assumptions (not fixed invoices). All INR amounts update automatically from the USD-to-INR rate."
          right={
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveInfra}
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-inverse)] disabled:opacity-50"
            >
              Save Assumptions
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-xs text-[var(--text-secondary)]">
              USD → INR Rate (₹)
              <input type="number" step="0.5" value={infra.usdToInrRate} onChange={(e) => setInfra({ ...infra, usdToInrRate: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              OpenRouter ($ / ₹{Math.round(infra.openrouterBudgetUsd * usdRate)})
              <input type="number" value={infra.openrouterBudgetUsd} onChange={(e) => setInfra({ ...infra, openrouterBudgetUsd: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              fal.ai ($ / ₹{Math.round(infra.falBudgetUsd * usdRate)})
              <input type="number" value={infra.falBudgetUsd} onChange={(e) => setInfra({ ...infra, falBudgetUsd: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Runware ($ / ₹{Math.round(infra.runwareBudgetUsd * usdRate)})
              <input type="number" value={infra.runwareBudgetUsd} onChange={(e) => setInfra({ ...infra, runwareBudgetUsd: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Initial Funding (₹)
              <input type="number" value={infra.initialFundingInr} onChange={(e) => setInfra({ ...infra, initialFundingInr: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Monthly Infra Budget (₹)
              <input type="number" value={infra.monthlyInfrastructureBudgetInr} onChange={(e) => setInfra({ ...infra, monthlyInfrastructureBudgetInr: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]" />
            </label>
          </div>
        </Panel>
      )}

      {/* Expense Ledger */}
      <Panel title="Expense tracker" subtitle="Record actual or projected expenses across infrastructure, AI providers, salaries, marketing, and operations.">
        <form onSubmit={handleAddExpense} className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-6">
          <input placeholder="Expense title" value={newExp.title} onChange={(e) => setNewExp({ ...newExp, title: e.target.value })} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-sm text-[var(--text-primary)] sm:col-span-2" required />
          <select value={newExp.category} onChange={(e) => setNewExp({ ...newExp, category: e.target.value })} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]">
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
          </select>
          <input type="number" step="0.01" placeholder="Amount (₹)" value={newExp.amountInr} onChange={(e) => setNewExp({ ...newExp, amountInr: e.target.value })} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-sm text-[var(--text-primary)]" required />
          <select value={newExp.frequency} onChange={(e) => setNewExp({ ...newExp, frequency: e.target.value })} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]">
            <option value="monthly">Monthly</option>
            <option value="one_time">One-time</option>
            <option value="annual">Annual</option>
          </select>
          <button type="submit" disabled={busy} className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-inverse)] disabled:opacity-50">
            Add Expense
          </button>
        </form>

        {expenses.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No expenses recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Frequency</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{e.title}</td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{e.category.replace(/_/g, ' ')}</td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{e.frequency}</td>
                    <td className="py-2 pr-3"><Badge tone={e.isActual ? 'emerald' : 'amber'}>{e.isActual ? 'Actual' : 'Projected'}</Badge></td>
                    <td className="py-2 pr-3 text-right font-semibold text-[var(--text-primary)]">₹{Number(e.amountInr).toLocaleString()}</td>
                    <td className="py-2 text-right">
                      <button type="button" onClick={() => handleDeleteExpense(e.id)} className="text-rose-500 hover:underline">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* 6 Interactive Financial Calculators */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Initial Investment Calculator */}
        <Panel title="1. Initial Investment Calculator" subtitle="Model startup capital using current USD-to-INR exchange rate.">
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['Domain (₹)', 'domainInr'],
              ['Hosting (₹)', 'hostingInr'],
              ['OpenRouter ($)', 'openrouterUsd'],
              ['fal.ai ($)', 'falUsd'],
              ['Runware ($)', 'runwareUsd'],
              ['DB & Storage (₹)', 'dbStorageInr'],
              ['Setup (₹)', 'setupInr'],
              ['Contingency (₹)', 'contingencyInr'],
            ].map(([lbl, key]) => (
              <label key={key} className="text-[var(--text-secondary)]">
                {lbl}
                <input type="number" value={initCalc[key]} onChange={(e) => setInitCalc({ ...initCalc, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" />
              </label>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs">
            <div className="flex justify-between"><span>AI Provider Budgets ({`$${initCalc.openrouterUsd + initCalc.falUsd + initCalc.runwareUsd}`} @ ₹{usdRate}):</span><strong>₹{Math.round(initProviderInr).toLocaleString()}</strong></div>
            <div className="mt-1 flex justify-between text-sm font-semibold text-[var(--text-primary)]"><span>Total Initial Capital Needed:</span><span>₹{Math.round(initTotalInr).toLocaleString()}</span></div>
          </div>
        </Panel>

        {/* 2. Generation Profit Calculator */}
        <Panel title="2. Generation Profit Calculator" subtitle="Per-generation unit economics with tax separated from net revenue.">
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              ['API Cost ($)', 'apiCostUsd', 0.001],
              ['Ops Cost (₹)', 'operationalInr', 0.1],
              ['Storage (₹)', 'storageInr', 0.05],
              ['Gateway Fee %', 'feePct', 0.5],
              ['Risk Allow %', 'riskPct', 1],
              ['Tax %', 'taxPct', 1],
              ['Target Margin %', 'targetMarginPct', 1],
              ['Selling Price (₹)', 'sellingPriceInr', 0.5],
              ['Credits', 'credits', 1],
            ].map(([lbl, key, step]) => (
              <label key={key} className="text-[var(--text-secondary)]">
                {lbl}
                <input type="number" step={step} value={genCalc[key]} onChange={(e) => setGenCalc({ ...genCalc, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" />
              </label>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs space-y-1">
            <div className="flex justify-between"><span>Total Estimated Cost:</span><strong>₹{genTotalCostInr.toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>Net Revenue (excl. tax):</span><strong>₹{genNetRevInr.toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>Minimum Net Selling Price ({genCalc.targetMarginPct}% target):</span><strong>₹{genMinNetPriceInr.toFixed(2)}</strong></div>
            <div className="flex justify-between text-sm font-semibold"><span>Estimated Profit / Margin:</span><span className={genProfitInr >= 0 ? 'text-emerald-600' : 'text-rose-600'}>₹{genProfitInr.toFixed(2)} ({genMarginPct.toFixed(1)}%)</span></div>
          </div>
        </Panel>

        {/* 3. Monthly Business Profit Simulator */}
        <Panel title="3. Monthly Business Profit Simulator" subtitle="Hypothetical projection — separate from actual recorded revenue.">
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              ['Total Users', 'totalUsers'],
              ['Conversion %', 'conversionPct'],
              ['Avg Sub (₹)', 'avgSubPriceInr'],
              ['API/Paying (₹)', 'apiCostPerPayingInr'],
              ['API/Free (₹)', 'apiCostPerFreeInr'],
              ['Infra (₹)', 'infraInr'],
              ['Salaries (₹)', 'salariesInr'],
              ['Marketing (₹)', 'marketingInr'],
              ['Storage/DB (₹)', 'storageDbInr'],
            ].map(([lbl, key]) => (
              <label key={key} className="text-[var(--text-secondary)]">
                {lbl}
                <input type="number" value={sim[key]} onChange={(e) => setSim({ ...sim, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" />
              </label>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs space-y-1">
            <div className="flex justify-between"><span>Paying / Free Users:</span><strong>{simPaying} / {simFree}</strong></div>
            <div className="flex justify-between"><span>Net Monthly Revenue / Expenses:</span><strong>₹{Math.round(simNetRev).toLocaleString()} / ₹{Math.round(simTotalExp).toLocaleString()}</strong></div>
            <div className="flex justify-between text-sm font-semibold"><span>Monthly Operating Profit:</span><span className={simProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>₹{Math.round(simProfit).toLocaleString()} ({simMarginPct.toFixed(1)}%)</span></div>
            <div className="flex justify-between"><span>Annualized Projection:</span><strong>₹{Math.round(simProfit * 12).toLocaleString()} / yr</strong></div>
          </div>
        </Panel>

        {/* 4. Break-Even Calculator */}
        <Panel title="4. Break-Even Calculator" subtitle="Minimum paying customers needed to cover fixed monthly expenses.">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
            <label className="text-[var(--text-secondary)]">Fixed Monthly (₹)<input type="number" value={be.fixedMonthlyInr} onChange={(e) => setBe({ ...be, fixedMonthlyInr: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" /></label>
            <label className="text-[var(--text-secondary)]">Avg Rev / Paying (₹)<input type="number" value={be.avgRevenuePerPayingInr} onChange={(e) => setBe({ ...be, avgRevenuePerPayingInr: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" /></label>
            <label className="text-[var(--text-secondary)]">Var Cost / Paying (₹)<input type="number" value={be.variableCostPerPayingInr} onChange={(e) => setBe({ ...be, variableCostPerPayingInr: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" /></label>
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs">
            <div className="flex justify-between"><span>Contribution per Paying Customer:</span><strong>₹{beContribution.toFixed(2)}</strong></div>
            {beAchievable ? (
              <div className="mt-1 text-sm font-semibold text-emerald-600">Break-even requires {beCustomers.toLocaleString()} paying customers / month.</div>
            ) : (
              <div className="mt-1 text-sm font-semibold text-rose-600">Break-even is NOT achievable under current assumptions (contribution is zero or negative).</div>
            )}
          </div>
        </Panel>

        {/* 5. Media Storage Cost Calculator */}
        <Panel
          title="5. Media Storage Cost Calculator"
          subtitle={`Cloudflare R2 configured: ${media?.r2Configured ? 'Yes' : 'No (using Cloudinary fallback)'} · Tracked files: ${media?.totalFiles || 0}`}
          right={
            <button type="button" disabled={busy} onClick={handleMediaCleanup} className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
              Cleanup Expired ({media?.expiredFiles || 0})
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              ['Stored GB', 'storedGb', 1],
              ['Free GB', 'freeGb', 1],
              ['USD / GB', 'usdPerGb', 0.005],
              ['Class A (M)', 'classAOpsMillions', 0.1],
              ['Class B (M)', 'classBOpsMillions', 0.5],
              ['Retention Days', 'retentionDays', 1],
            ].map(([lbl, key, step]) => (
              <label key={key} className="text-[var(--text-secondary)]">
                {lbl}
                <input type="number" step={step} value={storageCalc[key]} onChange={(e) => setStorageCalc({ ...storageCalc, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" />
              </label>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs">
            <div className="flex justify-between"><span>Billable Storage:</span><strong>{billableGb} GB</strong></div>
            <div className="mt-1 flex justify-between text-sm font-semibold text-[var(--text-primary)]"><span>Estimated Monthly Storage Cost:</span><span>${storageUsd.toFixed(2)} (₹{Math.round(storageInr).toLocaleString()})</span></div>
          </div>
        </Panel>

        {/* 6. Subscription Profitability Calculator */}
        <Panel title="6. Subscription Profitability Calculator" subtitle="Worst-case profitability assuming 100% of plan credits are consumed.">
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              ['Plan Price (₹)', 'planPriceInr', 10],
              ['Credits', 'credits', 10],
              ['Discount %', 'discountPct', 1],
              ['Tax %', 'taxPct', 1],
              ['Gateway %', 'gatewayFeePct', 0.5],
              ['API $/Credit', 'avgApiCostPerCreditUsd', 0.001],
            ].map(([lbl, key, step]) => (
              <label key={key} className="text-[var(--text-secondary)]">
                {lbl}
                <input type="number" step={step} value={subCalc[key]} onChange={(e) => setSubCalc({ ...subCalc, [key]: Number(e.target.value) })} className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-sm text-[var(--text-primary)]" />
              </label>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[var(--bg-primary)] p-3 text-xs space-y-1">
            <div className="flex justify-between"><span>Net Revenue / Total Full-Use Cost:</span><strong>₹{subNetRev.toFixed(2)} / ₹{subTotalCost.toFixed(2)}</strong></div>
            <div className="flex justify-between text-sm font-semibold"><span>Expected Profit at 100% Usage:</span><span className={subProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>₹{subProfit.toFixed(2)} ({subMarginPct.toFixed(1)}%)</span></div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
