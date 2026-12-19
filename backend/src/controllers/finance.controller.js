'use strict';

const { prisma } = require('../config/db');
const { ok } = require('../utils/response');
const { AppError } = require('../utils/AppError');
const {
  getSmartRoutingConfig,
  updateSmartRoutingConfig,
  getProviderHealthStats,
} = require('../services/smartRouting.service');
const { getStorageSummary, cleanupExpiredAssets } = require('../services/r2.service');

const DEFAULT_INFRASTRUCTURE_ASSUMPTIONS = Object.freeze({
  usdToInrRate: 95,
  openrouterBudgetUsd: 20,
  falBudgetUsd: 50,
  runwareBudgetUsd: 30,
  initialFundingInr: 25000,
  monthlyInfrastructureBudgetInr: 7155,
  services: {
    frontend: { provider: 'Vercel', monthlyUsd: 0 },
    backend: { provider: 'Render', monthlyUsd: 25 },
    database: { provider: 'Neon PostgreSQL', monthlyUsd: 19 },
    mediaStorage: { provider: 'Cloudflare R2', monthlyUsd: 5 },
    payments: { provider: 'Razorpay', feePct: 2 },
    email: { provider: 'Resend', monthlyUsd: 0 },
  },
  note: 'Editable planning assumptions, not fixed invoices or actual purchases.',
});

async function getInfrastructureAssumptions() {
  const biz = await prisma.businessSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  const stored =
    biz?.infrastructureAssumptions && typeof biz.infrastructureAssumptions === 'object'
      ? biz.infrastructureAssumptions
      : {};
  const rate = Number(stored.usdToInrRate || (biz?.usdToInrPaise ? biz.usdToInrPaise / 100 : 95));
  const merged = {
    ...DEFAULT_INFRASTRUCTURE_ASSUMPTIONS,
    ...stored,
    usdToInrRate: rate,
    services: {
      ...DEFAULT_INFRASTRUCTURE_ASSUMPTIONS.services,
      ...(stored.services || {}),
    },
  };
  return {
    ...merged,
    computedInr: {
      openrouterBudgetInr: Math.round(merged.openrouterBudgetUsd * rate),
      falBudgetInr: Math.round(merged.falBudgetUsd * rate),
      runwareBudgetInr: Math.round(merged.runwareBudgetUsd * rate),
      totalAiBudgetsInr: Math.round(
        (merged.openrouterBudgetUsd + merged.falBudgetUsd + merged.runwareBudgetUsd) * rate
      ),
    },
  };
}

async function listExpenses(_req, res) {
  const [expenses, paidPayments, failedJobsCount, totalUsers, payingUsers] = await Promise.all([
    prisma.financialExpense.findMany({ orderBy: { incurredAt: 'desc' }, take: 200 }),
    prisma.payment.aggregate({
      where: { status: 'paid' },
      _sum: { amountMinor: true },
      _count: { id: true },
    }),
    prisma.generationJob.count({ where: { status: 'failed' } }),
    prisma.user.count(),
    prisma.payment.groupBy({ by: ['userId'], where: { status: 'paid' } }),
  ]);

  const actualExpenses = expenses.filter((e) => e.isActual);
  const projectedExpenses = expenses.filter((e) => !e.isActual);

  const actualMonthlyInr = actualExpenses
    .filter((e) => e.frequency === 'monthly')
    .reduce((s, e) => s + Number(e.amountInr || 0), 0);
  const actualOneTimeInr = actualExpenses
    .filter((e) => e.frequency === 'one_time')
    .reduce((s, e) => s + Number(e.amountInr || 0), 0);
  const totalActualExpensesInr = actualExpenses.reduce((s, e) => s + Number(e.amountInr || 0), 0);
  const totalProjectedExpensesInr = projectedExpenses.reduce((s, e) => s + Number(e.amountInr || 0), 0);

  const actualRevenueInr = Math.round((paidPayments._sum.amountMinor || 0) / 100);
  const actualOperatingProfitInr = actualRevenueInr - totalActualExpensesInr;

  const byCategory = {};
  for (const e of expenses) {
    if (!byCategory[e.category]) byCategory[e.category] = { actualInr: 0, projectedInr: 0, count: 0 };
    byCategory[e.category].count += 1;
    if (e.isActual) byCategory[e.category].actualInr += Number(e.amountInr || 0);
    else byCategory[e.category].projectedInr += Number(e.amountInr || 0);
  }

  return ok(res, {
    expenses,
    summary: {
      actualRevenueInr,
      verifiedPaymentsCount: paidPayments._count.id || 0,
      totalActualExpensesInr,
      actualMonthlyInr,
      actualOneTimeInr,
      actualOperatingProfitInr,
      totalProjectedExpensesInr,
      failedJobsCount,
      totalUsers,
      payingUsersCount: payingUsers.length,
      conversionRatePct: totalUsers > 0 ? Math.round((payingUsers.length / totalUsers) * 10000) / 100 : 0,
      byCategory,
    },
  });
}

async function createExpense(req, res) {
  const { category, title, amountInr, amountUsd, currency, frequency, provider, notes, incurredAt, isActual } =
    req.body || {};
  if (!category || !title) {
    throw new AppError('category and title are required', 400, 'VALIDATION_ERROR');
  }
  const infra = await getInfrastructureAssumptions();
  let finalInr = Number(amountInr || 0);
  let finalUsd = amountUsd != null && amountUsd !== '' ? Number(amountUsd) : null;
  if ((!finalInr || finalInr <= 0) && finalUsd && finalUsd > 0) {
    finalInr = Math.round(finalUsd * infra.usdToInrRate * 100) / 100;
  }
  if (finalInr < 0) throw new AppError('amountInr must be non-negative', 400, 'VALIDATION_ERROR');

  const row = await prisma.financialExpense.create({
    data: {
      category: String(category).trim(),
      title: String(title).trim(),
      amountInr: finalInr,
      amountUsd: finalUsd,
      currency: currency === 'USD' ? 'USD' : 'INR',
      frequency: ['one_time', 'monthly', 'annual'].includes(frequency) ? frequency : 'monthly',
      provider: provider ? String(provider).trim() : null,
      notes: notes ? String(notes).trim() : null,
      incurredAt: incurredAt ? new Date(incurredAt) : new Date(),
      isActual: isActual !== undefined ? Boolean(isActual) : true,
      createdByUserId: req.user?.id || null,
    },
  });
  return ok(res, { expense: row }, 201);
}

async function updateExpense(req, res) {
  const { id } = req.params;
  const existing = await prisma.financialExpense.findUnique({ where: { id } });
  if (!existing) throw new AppError('Expense not found', 404, 'NOT_FOUND');

  const patch = req.body || {};
  const row = await prisma.financialExpense.update({
    where: { id },
    data: {
      category: patch.category !== undefined ? String(patch.category).trim() : existing.category,
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      amountInr: patch.amountInr !== undefined ? Number(patch.amountInr) : existing.amountInr,
      amountUsd: patch.amountUsd !== undefined ? (patch.amountUsd === null ? null : Number(patch.amountUsd)) : existing.amountUsd,
      frequency: ['one_time', 'monthly', 'annual'].includes(patch.frequency) ? patch.frequency : existing.frequency,
      provider: patch.provider !== undefined ? (patch.provider ? String(patch.provider).trim() : null) : existing.provider,
      notes: patch.notes !== undefined ? (patch.notes ? String(patch.notes).trim() : null) : existing.notes,
      isActual: patch.isActual !== undefined ? Boolean(patch.isActual) : existing.isActual,
    },
  });
  return ok(res, { expense: row });
}

async function deleteExpense(req, res) {
  const { id } = req.params;
  await prisma.financialExpense.delete({ where: { id } }).catch(() => {
    throw new AppError('Expense not found', 404, 'NOT_FOUND');
  });
  return ok(res, { deleted: true });
}

async function getInfrastructure(_req, res) {
  const assumptions = await getInfrastructureAssumptions();
  return ok(res, { infrastructure: assumptions });
}

async function patchInfrastructure(req, res) {
  const current = await getInfrastructureAssumptions();
  const patch = req.body || {};
  const nextRate = patch.usdToInrRate !== undefined ? Math.max(1, Number(patch.usdToInrRate)) : current.usdToInrRate;
  const next = {
    usdToInrRate: nextRate,
    openrouterBudgetUsd:
      patch.openrouterBudgetUsd !== undefined ? Math.max(0, Number(patch.openrouterBudgetUsd)) : current.openrouterBudgetUsd,
    falBudgetUsd: patch.falBudgetUsd !== undefined ? Math.max(0, Number(patch.falBudgetUsd)) : current.falBudgetUsd,
    runwareBudgetUsd:
      patch.runwareBudgetUsd !== undefined ? Math.max(0, Number(patch.runwareBudgetUsd)) : current.runwareBudgetUsd,
    initialFundingInr:
      patch.initialFundingInr !== undefined ? Math.max(0, Number(patch.initialFundingInr)) : current.initialFundingInr,
    monthlyInfrastructureBudgetInr:
      patch.monthlyInfrastructureBudgetInr !== undefined
        ? Math.max(0, Number(patch.monthlyInfrastructureBudgetInr))
        : current.monthlyInfrastructureBudgetInr,
    services: patch.services ? { ...current.services, ...patch.services } : current.services,
    note: current.note,
  };

  await prisma.businessSettings.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      usdToInrPaise: Math.round(nextRate * 100),
      infrastructureAssumptions: next,
      updatedByUserId: req.user?.id || null,
    },
    update: {
      usdToInrPaise: Math.round(nextRate * 100),
      infrastructureAssumptions: next,
      updatedByUserId: req.user?.id || null,
    },
  });

  await prisma.appSettings
    .update({
      where: { id: 'default' },
      data: { usdInrRate: nextRate, updatedByUserId: req.user?.id || null },
    })
    .catch(() => null);

  return ok(res, { infrastructure: await getInfrastructureAssumptions() });
}

async function getSmartRouting(_req, res) {
  const [config, health, decisions] = await Promise.all([
    getSmartRoutingConfig(),
    getProviderHealthStats(),
    prisma.routingDecision.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }).catch(() => []),
  ]);
  return ok(res, { config, health, decisions });
}

async function patchSmartRouting(req, res) {
  const config = await updateSmartRoutingConfig(req.body || {}, req.user?.id);
  return ok(res, { config });
}

async function getPricingHistory(_req, res) {
  const history = await prisma.pricingHistory
    .findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
    .catch(() => []);
  return ok(res, { history });
}

async function getMediaSummary(_req, res) {
  const summary = await getStorageSummary();
  return ok(res, { media: summary });
}

async function runMediaCleanup(_req, res) {
  const result = await cleanupExpiredAssets();
  return ok(res, result);
}

module.exports = {
  DEFAULT_INFRASTRUCTURE_ASSUMPTIONS,
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getInfrastructure,
  patchInfrastructure,
  getSmartRouting,
  patchSmartRouting,
  getPricingHistory,
  getMediaSummary,
  runMediaCleanup,
};
