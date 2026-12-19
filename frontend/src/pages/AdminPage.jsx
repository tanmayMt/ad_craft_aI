import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../utils/adminRole';
import {
  getUsageDashboard,
  syncUsageDashboard,
  updateAdminSettings,
  listAdminUsers,
  getProviderConfig,
} from '../services/adminService';
import OverviewTab from '../components/admin/OverviewTab';
import ProvidersTab from '../components/admin/ProvidersTab';
import ModelsTab from '../components/admin/ModelsTab';
import ApiKeysTab from '../components/admin/ApiKeysTab';
import UsageLimitsTab from '../components/admin/UsageLimitsTab';
import ActivityLogsTab from '../components/admin/ActivityLogsTab';
import FinanceAnalyticsTab from '../components/admin/FinanceAnalyticsTab';
import SmartRoutingTab from '../components/admin/SmartRoutingTab';
import {
  BusinessOverviewTab,
  UsersAdminTab,
  PlansAdminTab,
  PackagesAdminTab,
  CreditsAdminTab,
  PaymentsAdminTab,
  RoutingAdminTab,
  WalletsAdminTab,
  ProfitAdminTab,
  TemplatesAdminTab,
  PricingAdminTab,
  PromotionsAdminTab,
} from '../components/admin/PlatformTabs';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'business', label: 'Business Overview' },
  { id: 'finance', label: 'Finance & Business Analytics' },
  { id: 'smart-routing', label: 'Smart Routing' },
  { id: 'users', label: 'Users' },
  { id: 'plans', label: 'Plans' },
  { id: 'packages', label: 'Credit Packages' },
  { id: 'credits', label: 'Credit Transactions' },
  { id: 'payments', label: 'Payments' },
  { id: 'providers', label: 'AI Providers' },
  { id: 'models', label: 'AI Models' },
  { id: 'keys', label: 'API Keys' },
  { id: 'wallets', label: 'Provider Wallets' },
  { id: 'pricing', label: 'Model Pricing' },
  { id: 'profit', label: 'Profit Analytics' },
  { id: 'routing', label: 'Provider Routing' },
  { id: 'templates', label: 'Templates' },
  { id: 'promos', label: 'Promotions' },
  { id: 'usage', label: 'Usage & Limits' },
  { id: 'activity', label: 'Activity Logs' },
];

/**
 * AI Management Dashboard — tabbed admin console.
 * Studio / History UX unchanged. No mock stats.
 */
export default function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('business');
  const [dash, setDash] = useState(null);
  const [providers, setProviders] = useState(null);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [d, u, p] = await Promise.all([
      getUsageDashboard(),
      listAdminUsers(),
      getProviderConfig(),
    ]);
    setDash(d);
    setUsers(u);
    setProviders(p);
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
    if (!isAdminRole(user?.role)) return;
    setLoading(true);
    load()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [user, load]);

  if (!isAdminRole(user?.role)) return <Navigate to="/" replace />;

  function flashOk(m) {
    setMessage(m);
    setError('');
  }
  function flashErr(m) {
    setError(m || '');
    if (m) setMessage('');
  }

  async function onSync() {
    setBusy(true);
    flashErr('');
    try {
      const data = await syncUsageDashboard();
      setDash(data.dashboard);
      setForm((f) => (f ? { ...f, ...pickForm(data.dashboard.settings) } : f));
      flashOk(
        data.sync?.error
          ? `Sync warning: ${data.sync.error}`
          : `Synced ${data.sync?.upserted || 0} Replicate predictions.`
      );
    } catch (err) {
      flashErr(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function acknowledgeAlert() {
    setBusy(true);
    try {
      await updateAdminSettings({ acknowledgeCreditAlert: true });
      await load();
      flashOk('Credit alert acknowledged. Unpause after topping up provider billing.');
    } catch (err) {
      flashErr(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resumeGenerations() {
    if (!window.confirm('Resume all new generations?')) return;
    setBusy(true);
    try {
      await updateAdminSettings({ generationsPaused: false });
      await load();
      setForm((f) => (f ? { ...f, generationsPaused: false } : f));
      flashOk('Generations resumed.');
    } catch (err) {
      flashErr(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-fade-up space-y-5 sm:space-y-6 w-full min-w-0">
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono-ui text-xs font-semibold uppercase tracking-widest text-[var(--forest)]">
            Admin
          </span>
          <span className="text-[var(--borderline)]">•</span>
          <span className="font-mono-ui text-xs text-[var(--muted)]">Company dashboard</span>
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl lg:text-5xl text-[var(--ink)] leading-tight tracking-tight">
          Business dashboard
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
          See how the company earns: customers buy credits, the company pays for AI creations, and the difference is estimated profit.
        </p>
        <Link
          to="/admin/studio"
          className="inline-flex w-fit items-center rounded-full border border-[var(--borderline)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--recessed)]"
        >
          Open Admin AI Studio
        </Link>
      </section>

      {error && (
        <p className="alert-banner" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--success)]">
          {message}
        </p>
      )}

      <div className="overflow-x-auto -mx-1 px-1">
        <div
          role="tablist"
          aria-label="AI Management sections"
          className="inline-flex min-w-full sm:min-w-0 gap-1 rounded-full border border-[var(--borderline)] bg-[var(--surface)] p-1"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'admin-tab-active shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--recessed)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-[var(--muted)] animate-pulse-soft">Loading dashboard…</p>
      ) : (
        <>
          {tab === 'overview' && (
            <OverviewTab
              dash={dash}
              providers={providers}
              busy={busy}
              onSync={onSync}
              onAcknowledgeAlert={acknowledgeAlert}
              onResume={resumeGenerations}
              onGoTab={setTab}
            />
          )}
          {tab === 'providers' && (
            <ProvidersTab
              data={providers}
              busy={busy}
              setBusy={setBusy}
              onMessage={flashOk}
              onError={flashErr}
              onReload={load}
            />
          )}
          {tab === 'models' && (
            <ModelsTab
              data={providers}
              busy={busy}
              setBusy={setBusy}
              onMessage={flashOk}
              onError={flashErr}
              onReload={load}
            />
          )}
          {tab === 'keys' && (
            <ApiKeysTab
              data={providers}
              busy={busy}
              setBusy={setBusy}
              onMessage={flashOk}
              onError={flashErr}
              onReload={load}
            />
          )}
          {tab === 'usage' && (
            <UsageLimitsTab
              dash={dash}
              providers={providers}
              users={users}
              form={form}
              setForm={setForm}
              busy={busy}
              setBusy={setBusy}
              onMessage={flashOk}
              onError={flashErr}
              onReload={load}
            />
          )}
          {tab === 'activity' && <ActivityLogsTab data={providers} />}
          {tab === 'business' && <BusinessOverviewTab models={providers?.models} />}
          {tab === 'finance' && <FinanceAnalyticsTab onError={flashErr} onSuccess={flashOk} />}
          {tab === 'smart-routing' && <SmartRoutingTab onError={flashErr} onSuccess={flashOk} />}
          {tab === 'users' && <UsersAdminTab />}
          {tab === 'plans' && <PlansAdminTab />}
          {tab === 'packages' && <PackagesAdminTab />}
          {tab === 'credits' && <CreditsAdminTab />}
          {tab === 'payments' && <PaymentsAdminTab />}
          {tab === 'wallets' && <WalletsAdminTab />}
          {tab === 'pricing' && <PricingAdminTab models={providers?.models} />}
          {tab === 'profit' && <ProfitAdminTab />}
          {tab === 'routing' && <RoutingAdminTab />}
          {tab === 'templates' && <TemplatesAdminTab />}
          {tab === 'promos' && <PromotionsAdminTab />}
        </>
      )}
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
