'use strict';

function lowestRevenuePerCredit(plans) {
  const paid = (plans || []).filter((p) => (p.enabled || p.active) && p.credits > 0 && (p.priceInr > 0 || p.priceMinor > 0));
  if (!paid.length) return null;
  return Math.min(
    ...paid.map((p) => (p.priceInr != null ? p.priceInr : p.priceMinor / 100) / p.credits)
  );
}

function estimateMargin({
  providerUsd,
  creditCost,
  revenuePerCreditInr,
  usdInrRate,
  paymentFeeBps,
  taxBps,
}) {
  if (revenuePerCreditInr == null) {
    return {
      ok: false,
      reason: 'No enabled paid plan with credits. Cannot compute contribution margin.',
    };
  }
  const grossInr = revenuePerCreditInr * creditCost;
  const fee = grossInr * (paymentFeeBps / 10000);
  const tax = grossInr * (taxBps / 10000);
  const providerInr = Number(providerUsd || 0) * Number(usdInrRate || 83);
  const contribution = grossInr - fee - tax - providerInr;
  const marginBps = grossInr > 0 ? Math.round((contribution / grossInr) * 10000) : 0;
  return {
    ok: true,
    grossInr,
    feeInr: fee,
    taxInr: tax,
    providerInr,
    contributionInr: contribution,
    marginBps,
    note: 'Estimated contribution margin using lowest enabled plan revenue per credit. Provider amounts are estimates, not verified invoices. This is not net profit.',
  };
}

module.exports = { lowestRevenuePerCredit, estimateMargin };
