import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWallet, listChatModels, listPlans } from '../services/platformService';
import { allowancesFor, creditWord, generationRates, purchaseSummary, rupeesPerCredit } from '../utils/creditAllowances';

export default function PricingPage() {
  const [data, setData] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [rates, setRates] = useState({ economy: 1, professional: 1, premium: 1, video: 1 });
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      listPlans(),
      getWallet().catch(() => null),
      listChatModels({ capability: 'image_generation' }).catch(() => ({ models: [] })),
      listChatModels({ capability: 'text_to_video' }).catch(() => ({ models: [] })),
    ])
      .then(([plans, walletData, images, videos]) => {
        setData(plans);
        setWallet(walletData?.wallet || null);
        setRates(generationRates(images.models || [], videos.models || []));
      })
      .catch((err) => setError(err.message));
  }, []);

  const plans = useMemo(() => {
    const planRows = (data?.plans || []).filter((plan) => plan.kind !== 'pack');
    const packNames = new Set(planRows.map((plan) => plan.name));
    const packs = (data?.packages || [])
      .filter((pack) => !packNames.has(pack.name))
      .map((pack) => ({
        id: pack.id,
        name: pack.name,
        priceInr: pack.priceInr,
        credits: pack.credits,
        enabled: pack.enabled,
        kind: 'pack',
        description: 'A one-time credit balance for extra images, videos, and advertisements.',
      }));
    return [...planRows, ...packs];
  }, [data]);

  const currentPlan = wallet?.plan?.name || 'Free';
  const starter = allowancesFor(10, rates);

  return (
    <div className="animate-fade-up space-y-6">
      <p className="page-kicker">Plans</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl">What you are buying</h1>
      <p className="text-sm text-[var(--muted)] max-w-3xl">
        You buy credits. Credits are the balance used to make images, videos, and advertisements.
        Each plan shows the price, the credits included, and what those credits can create.
      </p>
      {wallet ? (
        <p className="text-sm">
          Your current plan is <strong>{currentPlan}</strong>. You have {wallet.available} {creditWord(wallet.available)} left.
        </p>
      ) : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <section className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-2">
        <h2 className="text-lg font-semibold">How a purchase turns into creations</h2>
        <p className="text-sm text-[var(--muted)]">
          A basic image currently uses {rates.economy} {creditWord(rates.economy)}. A higher-quality image uses {rates.professional} {creditWord(rates.professional)} for Professional and {rates.premium} {creditWord(rates.premium)} for Premium. A video uses {rates.video} {creditWord(rates.video)}.
        </p>
        <p className="text-sm text-[var(--muted)]">
          Example: 10 credits can make {starter.economyImages} basic images, or {starter.videos} videos, or a mix of both. The same credits cannot be spent twice.
        </p>
        <p className="text-sm text-[var(--muted)]">
          Credits are held when a creation starts and used only if it succeeds. If it fails, the credits come back.
        </p>
      </section>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {plans.map((plan) => {
          const allowance = allowancesFor(plan.credits, rates);
          const isCurrent = plan.name === currentPlan || (currentPlan === 'Free' && plan.slug === 'free');
          const unitPrice = rupeesPerCredit(plan.priceInr, plan.credits);
          return (
            <article key={plan.id} className="rounded-2xl border border-[var(--borderline)] bg-[var(--surface)] p-5 space-y-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">{plan.name}</h2>
                  <p className="text-sm text-[var(--muted)]">{plan.slug === 'free' ? 'Starter credits included with a new account.' : plan.description || 'A credit balance for images, videos, and advertisements.'}</p>
                </div>
                {isCurrent ? <span className="rounded-full bg-[var(--forest-tint)] px-2.5 py-1 text-xs font-semibold">Your plan</span> : null}
              </div>
              <div>
                <p className="text-3xl font-semibold">{plan.kind === 'enterprise' ? 'Custom price' : plan.priceInr > 0 ? `₹${plan.priceInr}` : 'Free'}</p>
                <p className="text-sm text-[var(--muted)]">
                  {plan.kind === 'enterprise'
                    ? 'Price and credits are agreed with the company.'
                    : `You receive ${plan.credits} ${creditWord(plan.credits)}.`}
                </p>
                {unitPrice ? <p className="text-sm">About ₹{unitPrice.toFixed(2)} per credit</p> : null}
              </div>
              {plan.kind === 'enterprise' ? (
                <p className="text-sm text-[var(--muted)]">Image and video amounts are set for your team.</p>
              ) : (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">What this purchase can create</p>
                  <p className="text-[var(--muted)]">{purchaseSummary(plan.credits, rates)}</p>
                  <p className="text-[var(--muted)]">
                    Higher quality uses the same balance: {allowance.professionalImages} Professional images or {allowance.premiumImages} Premium images.
                  </p>
                </div>
              )}
              <p className="text-xs text-[var(--muted)]">
                {plan.kind === 'enterprise'
                  ? 'Ask the company for a quote. Online purchase is not open yet.'
                  : plan.priceInr <= 0
                    ? 'Already included. No payment is needed.'
                    : 'This is the price and balance you would buy. Online purchase is not open yet.'}
              </p>
              {isCurrent ? (
                <Link to="/" className="btn-primary inline-flex">Start creating</Link>
              ) : (
                <span className="inline-flex rounded-full border border-[var(--borderline)] px-4 py-2 text-sm text-[var(--muted)]">
                  {plan.kind === 'enterprise' ? 'Ask for a custom plan' : 'Available plan'}
                </span>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
