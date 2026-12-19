import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { billingHistory } from '../services/platformService';

export default function BillingPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    billingHistory().then(setData).catch((err) => setError(err.message));
  }, []);

  const payments = data?.payments || [];
  const subscriptions = data?.subscriptions || [];

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Account</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Purchases</h1>
      <p className="text-sm text-[var(--muted)] max-w-2xl">
        This page lists what you have paid for and the credits that came with each purchase.
        Online payment is not open yet, so a new account starts with free starter credits.
      </p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {subscriptions.length ? (
        <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y divide-[var(--borderline)]">
          {subscriptions.map((item) => (
            <li key={item.id} className="px-4 py-3 text-sm">
              {item.plan?.name || 'Plan'} · {item.status === 'active' ? 'Active' : item.status}
            </li>
          ))}
        </ul>
      ) : null}
      {payments.length ? (
        <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y divide-[var(--borderline)]">
          {payments.map((payment) => (
            <li key={payment.id} className="px-4 py-3 text-sm flex justify-between gap-3">
              <span>
                ₹{Math.round((payment.amountMinor || 0) / 100)} for {payment.credits} credits · {payment.status === 'paid' ? 'Paid' : payment.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-3">
          <p className="text-sm">You have not purchased a plan yet.</p>
          <p className="text-sm text-[var(--muted)]">Review the plans to see the price, credits, and what those credits can create.</p>
          <Link to="/pricing" className="btn-primary inline-flex">See plans and prices</Link>
        </section>
      )}
    </div>
  );
}
