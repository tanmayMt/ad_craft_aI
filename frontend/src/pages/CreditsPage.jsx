import { useEffect, useState } from 'react';
import { getWallet } from '../services/platformService';

export default function CreditsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getWallet()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Wallet</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">My Credits</h1>
      <p className="text-sm text-[var(--muted)] max-w-2xl">Credits are reserved before generation and captured only after a successful result.</p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {data ? (
        <>
          <div className="grid sm:grid-cols-3 gap-3">
            <Stat label="Available" value={data.wallet.available} />
            <Stat label="Reserved" value={data.wallet.reserved} />
            <Stat label="Plan" value={data.wallet.plan?.name || 'Free'} />
          </div>
          <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y divide-[var(--borderline)]">
            {(data.transactions || []).map((t) => (
              <li key={t.id} className="px-4 py-3 text-sm flex justify-between gap-3">
                <span>
                  {t.type} · {t.note || t.referenceType || 'wallet'}
                </span>
                <span className="font-mono-ui">{t.amount}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-[var(--muted)]">Loading wallet…</p>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4">
      <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
