'use strict';

/**
 * Centralized AI Pricing & Profit Protection Engine.
 * Uses integer paise (1 INR = 100 paise) for decimal-safe financial math.
 *
 * Formulas:
 *   Total Estimated Cost = API Cost + Operational Cost + Storage Cost + Allocated Fees + Risk Allowance
 *   Minimum Net Selling Price = Total Estimated Cost / (1 - Target Profit Margin)
 *   Profit = Net Revenue - Total Cost
 *   Profit Margin = (Profit / Net Revenue) * 100
 *
 * Taxes are accounted for separately from company revenue.
 */

function toPaise(inr) {
  return Math.round(Number(inr || 0) * 100);
}

function fromPaise(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

function lowestRevenuePerCredit(plans) {
  const paid = (plans || []).filter(
    (p) => (p.enabled || p.active) && p.credits > 0 && (p.priceInr > 0 || p.priceMinor > 0)
  );
  if (!paid.length) return null;
  return Math.min(
    ...paid.map((p) => (p.priceInr != null ? p.priceInr : p.priceMinor / 100) / p.credits)
  );
}

/**
 * Full decimal-safe generation profitability evaluation.
 */
function evaluateGenerationProfitability({
  apiCostUsd = 0,
  usdInrRate = 95,
  operationalCostInr = 0.5,
  storageCostInr = 0.1,
  allocatedFeeBps = 200,
  riskAllowanceBps = 500,
  taxBps = 1800,
  creditCost = 1,
  revenuePerCreditInr = 1,
  targetMarginBps = 4000,
  minimumMarginBps = 3000,
  allowSubsidized = false,
}) {
  const grossCustomerPaise = toPaise(Number(revenuePerCreditInr) * Number(creditCost));
  // Separate tax from net company revenue: Gross = Net * (1 + taxRate)
  const taxRate = Number(taxBps || 0) / 10000;
  const netRevenuePaise = taxRate > 0 ? Math.round(grossCustomerPaise / (1 + taxRate)) : grossCustomerPaise;
  const taxPaise = grossCustomerPaise - netRevenuePaise;

  const apiCostPaise = toPaise(Number(apiCostUsd || 0) * Number(usdInrRate || 95));
  const operationalPaise = toPaise(operationalCostInr);
  const storagePaise = toPaise(storageCostInr);
  const allocatedFeesPaise = Math.round((grossCustomerPaise * Number(allocatedFeeBps || 0)) / 10000);
  const riskAllowancePaise = Math.round((apiCostPaise * Number(riskAllowanceBps || 0)) / 10000);

  const totalCostPaise =
    apiCostPaise + operationalPaise + storagePaise + allocatedFeesPaise + riskAllowancePaise;

  const targetMargin = Math.min(0.95, Math.max(0, Number(targetMarginBps || 4000) / 10000));
  const minimumNetSellingPaise =
    targetMargin < 1 ? Math.ceil(totalCostPaise / (1 - targetMargin)) : totalCostPaise;

  const profitPaise = netRevenuePaise - totalCostPaise;
  const marginBps = netRevenuePaise > 0 ? Math.round((profitPaise / netRevenuePaise) * 10000) : -10000;
  const meetsMinimumMargin = marginBps >= Number(minimumMarginBps || 3000);
  const allowed = meetsMinimumMargin || Boolean(allowSubsidized);

  return {
    allowed,
    meetsMinimumMargin,
    subsidized: !meetsMinimumMargin && Boolean(allowSubsidized),
    grossCustomerInr: fromPaise(grossCustomerPaise),
    taxInr: fromPaise(taxPaise),
    netRevenueInr: fromPaise(netRevenuePaise),
    breakdown: {
      apiCostInr: fromPaise(apiCostPaise),
      operationalCostInr: fromPaise(operationalPaise),
      storageCostInr: fromPaise(storagePaise),
      allocatedFeesInr: fromPaise(allocatedFeesPaise),
      riskAllowanceInr: fromPaise(riskAllowancePaise),
    },
    totalEstimatedCostInr: fromPaise(totalCostPaise),
    minimumNetSellingPriceInr: fromPaise(minimumNetSellingPaise),
    estimatedProfitInr: fromPaise(profitPaise),
    marginBps,
    marginPct: Math.round(marginBps) / 100,
    minimumMarginBps: Number(minimumMarginBps || 3000),
    reason: allowed
      ? null
      : `Estimated margin (${(marginBps / 100).toFixed(1)}%) is below minimum required (${(
          Number(minimumMarginBps || 3000) / 100
        ).toFixed(1)}%).`,
  };
}

/**
 * Evaluate subscription plan profitability assuming 100% credit consumption.
 */
function evaluateSubscriptionProfitability({
  priceInr = 0,
  credits = 0,
  discountPct = 0,
  taxBps = 1800,
  gatewayFeeBps = 200,
  avgApiCostPerCreditUsd = 0.004,
  usdInrRate = 95,
  operationalCostPerCreditInr = 0.05,
  minimumMarginBps = 3000,
}) {
  const discountedGrossInr = Number(priceInr || 0) * (1 - Number(discountPct || 0) / 100);
  const grossPaise = toPaise(discountedGrossInr);
  const taxRate = Number(taxBps || 0) / 10000;
  const netRevenuePaise = taxRate > 0 ? Math.round(grossPaise / (1 + taxRate)) : grossPaise;
  const taxPaise = grossPaise - netRevenuePaise;
  const gatewayFeePaise = Math.round((grossPaise * Number(gatewayFeeBps || 0)) / 10000);
  const apiCostPaise = toPaise(Number(credits || 0) * Number(avgApiCostPerCreditUsd || 0) * Number(usdInrRate || 95));
  const opsCostPaise = toPaise(Number(credits || 0) * Number(operationalCostPerCreditInr || 0));
  const totalCostPaise = gatewayFeePaise + apiCostPaise + opsCostPaise;
  const profitPaise = netRevenuePaise - totalCostPaise;
  const marginBps = netRevenuePaise > 0 ? Math.round((profitPaise / netRevenuePaise) * 10000) : -10000;
  const effectiveNetRevenuePerCreditInr =
    credits > 0 ? fromPaise(Math.round(netRevenuePaise / credits)) : 0;

  return {
    grossInr: fromPaise(grossPaise),
    taxInr: fromPaise(taxPaise),
    netRevenueInr: fromPaise(netRevenuePaise),
    gatewayFeeInr: fromPaise(gatewayFeePaise),
    fullConsumptionApiCostInr: fromPaise(apiCostPaise),
    operationalCostInr: fromPaise(opsCostPaise),
    totalCostInr: fromPaise(totalCostPaise),
    expectedProfitInr: fromPaise(profitPaise),
    marginPct: marginBps / 100,
    effectiveNetRevenuePerCreditInr,
    healthy: marginBps >= Number(minimumMarginBps || 3000),
  };
}

/**
 * Backward-compatible helper used by existing platform controller.
 */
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
  const providerInr = Number(providerUsd || 0) * Number(usdInrRate || 95);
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

module.exports = {
  toPaise,
  fromPaise,
  lowestRevenuePerCredit,
  evaluateGenerationProfitability,
  evaluateSubscriptionProfitability,
  estimateMargin,
};
