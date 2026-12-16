import { useEffect, useState } from 'react';
import { billingHistory, cancelBilling } from '../services/platformService';

export default function BillingPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    setData(await billingHistory());
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function onCancel() {
    try {
      await cancelBilling();
      setMessage('Subscription cancellation recorded.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Billing</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Billing History</h1>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      <button type="button" onClick={onCancel} className="rounded-full border border-[var(--borderline)] px-4 py-2 text-sm">
        Cancel active subscription
      </button>
      {(data?.subscriptions || []).length ? (
        <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y">
          {(data.subscriptions || []).map((s) => (
            <li key={s.id} className="px-4 py-3 text-sm">
              {s.plan?.name || 'Plan'} · {s.status}
              {s.cancelAtPeriodEnd ? ' · cancels at period end' : ''}
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y">
        {(data?.payments || []).map((p) => (
          <li key={p.id} className="px-4 py-3 text-sm flex justify-between gap-3">
            <span>
              Invoice {p.receipt || p.id} · {p.status} · ₹{Math.round((p.amountMinor || 0) / 100)} · {p.credits} credits
            </span>
            <span className="font-mono-ui text-xs">{p.providerOrderId}</span>
          </li>
        ))}
      </ul>
      {!data?.payments?.length ? <p className="text-sm text-[var(--muted)]">No payments yet.</p> : null}
    </div>
  );
}
