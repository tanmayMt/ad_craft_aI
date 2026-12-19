import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWallet, listChatModels } from '../services/platformService';
import { listGenerations } from '../services/generationService';
import { allowancesFor, creditWord, generationRates, purchaseSummary } from '../utils/creditAllowances';

const TYPE_LABEL = {
  promo: 'Free starter credits added',
  reserve: 'Credits held for a generation',
  capture: 'Credits used after a successful result',
  refund: 'Credits returned after a failed generation',
  expire: 'Unused starter credits expired',
  purchase: 'Credits added from a purchase',
};

export default function CreditsPage() {
  const [data, setData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [rates, setRates] = useState({ economy: 1, professional: 1, premium: 1, video: 1 });
  const [error, setError] = useState('');

  useEffect(() => {
    getWallet().then(setData).catch((err) => setError(err.message));
    listGenerations({ limit: 8 }).then(setJobs).catch(() => {});
    Promise.all([
      listChatModels({ capability: 'image_generation' }),
      listChatModels({ capability: 'text_to_video' }),
    ])
      .then(([images, videos]) => setRates(generationRates(images.models || [], videos.models || [])))
      .catch(() => {});
  }, []);

  const wallet = data?.wallet;
  const available = wallet?.available ?? 0;
  const used = wallet?.lifetimeConsumed ?? 0;
  const granted = wallet?.lifetimeGranted ?? 0;
  const allowance = allowancesFor(available, rates);
  const usageTotal = Math.max(available + used, 1);
  const usedPct = Math.min(100, Math.round((used / usageTotal) * 100));

  return (
    <div className="animate-fade-up space-y-5">
      <p className="page-kicker">Account</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">Your credits</h1>
      <p className="text-sm text-[var(--muted)] max-w-2xl">
        Your plan gave you a credit balance. That balance is what you spend to make images, videos, and advertisements.
        The cost is shown before each creation.
      </p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {data ? (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Current plan" value={wallet.plan?.name || 'Free'} />
            <Stat label="Credits left" value={available} />
            <Stat label="Credits used" value={used} />
            <Stat label="Economy images left" value={allowance.economyImages} />
          </div>
          <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span>Credit usage</span>
              <span className="text-[var(--muted)]">{used} used of {available + used}</span>
            </div>
            <div className="h-2 rounded-full bg-[var(--recessed)] overflow-hidden" aria-hidden>
              <div className="h-full bg-[var(--forest)]" style={{ width: `${usedPct}%` }} />
            </div>
            <p className="text-xs text-[var(--muted)]">You received {granted} starter credits. Unused credits stay available for the next creation.</p>
          </section>
          <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4 space-y-2">
            <h2 className="text-sm font-semibold">What you can still create with the credits you have</h2>
            <p className="text-sm text-[var(--muted)]">{purchaseSummary(available, rates)}</p>
            <ul className="text-sm space-y-1">
              <li className="flex justify-between gap-3"><span>Economy images · {rates.economy} {creditWord(rates.economy)} each</span><span>{allowance.economyImages}</span></li>
              <li className="flex justify-between gap-3"><span>Professional images · {rates.professional} {creditWord(rates.professional)} each</span><span>{allowance.professionalImages}</span></li>
              <li className="flex justify-between gap-3"><span>Premium images · {rates.premium} {creditWord(rates.premium)} each</span><span>{allowance.premiumImages}</span></li>
              <li className="flex justify-between gap-3"><span>Videos · {rates.video} {creditWord(rates.video)} each</span><span>{allowance.videos}</span></li>
            </ul>
            <p className="text-xs text-[var(--muted)]">
              Example: 10 credits can make {allowancesFor(10, rates).economyImages} Economy images because each one costs {rates.economy} {creditWord(rates.economy)}.
            </p>
          </section>
          {available < rates.economy ? (
            <section className="upgrade-banner">
              <div>
                <p className="text-sm font-semibold">You need more credits to create</p>
                <p className="mt-1 text-xs text-[var(--muted)]">Review the available plans and choose a higher credit balance.</p>
              </div>
              <Link to="/pricing" className="btn-primary">See what you can buy</Link>
            </section>
          ) : null}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Recent generations</h2>
            <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y divide-[var(--borderline)]">
              {jobs.length ? jobs.map((job) => (
                <li key={job.id} className="px-4 py-3 text-sm flex justify-between gap-3">
                  <span>{job.type === 'video' ? 'Video' : 'Image'} · {statusLabel(job.status)}</span>
                  <span className="text-[var(--muted)]">{job.creditsCharged != null ? `${job.creditsCharged} ${creditWord(job.creditsCharged)}` : 'Credits shown after completion'}</span>
                </li>
              )) : <li className="px-4 py-3 text-sm text-[var(--muted)]">No generations yet.</li>}
            </ul>
            <Link to="/history" className="text-sm text-[var(--forest)]">Open full generation history</Link>
          </section>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Where your credits went</h2>
            <ul className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] divide-y divide-[var(--borderline)]">
              {visibleActivity(data.transactions).map((t) => (
                <li key={t.id} className="px-4 py-3 text-sm flex justify-between gap-3">
                  <span>{activityLabel(t)}</span>
                  <span>{t.amount > 0 ? `+${t.amount}` : t.amount}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <p className="text-sm text-[var(--muted)]">Loading credits…</p>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-4">
      <div className="text-xs text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function statusLabel(status) {
  if (status === 'succeeded') return 'Completed';
  if (status === 'failed') return 'Failed, credits returned';
  if (status === 'canceled') return 'Canceled';
  return 'In progress';
}

function visibleActivity(transactions) {
  return (transactions || []).filter((transaction) => !(transaction.type === 'capture' && Number(transaction.amount) === 0));
}

function activityLabel(transaction) {
  if (transaction.type === 'reserve') return 'Credits used for a creation';
  if (transaction.type === 'promo') return 'Free starter credits added';
  if (transaction.type === 'refund') return 'Credits returned because a creation failed';
  if (transaction.type === 'purchase') return 'Credits added from a purchase';
  return TYPE_LABEL[transaction.type] || 'Credit update';
}
