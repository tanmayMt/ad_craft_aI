import { useEffect, useState } from 'react';
import { createCheckout, listPlans, verifyCheckout } from '../services/platformService';

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Razorpay checkout script failed to load'));
    document.body.appendChild(script);
  });
}

export default function PricingPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listPlans().then(setData).catch((err) => setError(err.message));
  }, []);

  async function buy(body) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!data?.paymentsConfigured) {
        throw new Error('Razorpay test keys are not configured. Purchases stay disabled until Admin sets RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
      }
      const order = await createCheckout(body);
      await loadRazorpay();
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: 'AdCraft AI',
        handler: async (response) => {
          try {
            await verifyCheckout(response);
            setMessage('Payment verified on the server. Credits were granted only after signature verification.');
          } catch (err) {
            setError(err.message);
          }
        },
      });
      rzp.open();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Billing</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Pricing & Plans</h1>
      <p className="text-sm text-[var(--muted)] max-w-3xl">
        Plans shown here come from the database. Paid checkout uses Razorpay test mode when keys are configured. Frontend success is never treated as paid.
      </p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      {(data?.packages || []).length ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Credit packages</h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(data.packages || []).map((pack) => (
              <article key={pack.id} className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-3">
                <h3 className="text-lg font-semibold">{pack.name}</h3>
                <p className="text-sm text-[var(--muted)]">{pack.credits} credits</p>
                <p className="text-2xl">₹{pack.priceInr}</p>
                <button
                  type="button"
                  disabled={busy || !pack.enabled}
                  onClick={() => buy({ packageId: pack.id })}
                  className="rounded-full bg-[var(--forest)] text-white px-4 py-2 text-sm disabled:opacity-50"
                >
                  Buy
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(data?.plans || []).map((plan) => (
          <article key={plan.id} className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="text-xl font-semibold">{plan.name}</h2>
            <p className="text-sm text-[var(--muted)]">{plan.credits} credits · {plan.kind}</p>
            <p className="text-2xl">₹{plan.priceInr}</p>
            <p className="text-xs text-[var(--muted)]">{plan.enabled ? 'Available' : 'Disabled until Admin enables it'}</p>
            <button
              type="button"
              disabled={busy || !plan.enabled || plan.priceInr <= 0}
              onClick={() => buy(plan.kind === 'pack' ? { packageId: plan.id } : { planId: plan.id })}
              className="rounded-full bg-[var(--forest)] text-white px-4 py-2 text-sm disabled:opacity-50"
            >
              {plan.kind === 'enterprise' ? 'Contact Admin' : 'Buy'}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
