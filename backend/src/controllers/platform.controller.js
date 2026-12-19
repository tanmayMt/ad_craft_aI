'use strict';

const { z } = require('zod');
const { prisma } = require('../config/db');
const { ok } = require('../utils/response');
const { AppError } = require('../utils/AppError');
const payments = require('../services/payments.service');
const { getCapabilityRouting, updateCapabilityRouting } = require('../services/capabilityRouting.service');
const { lowestRevenuePerCredit, estimateMargin } = require('../services/profit.service');
const { GeminiProvider } = require('../providers/gemini.provider');
const { hasCredential, resolveActiveCredential } = require('../config/configResolver');
const { runtime } = require('../config/runtime');

async function listPlans(_req, res) {
  const plans = (await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } })).map(payments.publicPlan);
  const packages = await prisma.creditPackage.findMany({ orderBy: { priceInr: 'asc' } });
  return ok(res, {
    plans,
    packages,
    paymentsConfigured: payments.paymentsConfigured(),
    razorpayKeyId: payments.paymentsConfigured() ? require('../config/env').env.razorpayKeyId : null,
    note: 'Paid plans stay disabled until Admin enables them after margin review. Frontend payment success is never treated as paid.',
  });
}

async function createCheckout(req, res) {
  const body = z.object({ planId: z.string().optional(), packageId: z.string().optional() }).parse(req.body);
  const order = await payments.createOrder({ userId: req.user.id, ...body });
  return ok(res, order, 201);
}

async function verifyCheckout(req, res) {
  const body = z
    .object({
      razorpay_order_id: z.string(),
      razorpay_payment_id: z.string(),
      razorpay_signature: z.string(),
    })
    .parse(req.body);
  const payment = await payments.verifyCheckout({
    userId: req.user.id,
    orderId: body.razorpay_order_id,
    paymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
  });
  return ok(res, { payment });
}

async function cancelBilling(req, res) {
  const subscription = await payments.cancelSubscription(req.user.id);
  return ok(res, { subscription });
}

async function billingHistory(req, res) {
  const paymentsList = await payments.listPayments(req.user.id);
  const subscriptions = await prisma.userSubscription.findMany({
    where: { userId: req.user.id },
    include: { plan: true },
    orderBy: { createdAt: 'desc' },
  });
  return ok(res, { payments: paymentsList, subscriptions });
}

async function webhook(req, res) {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
  const signature = req.get('X-Razorpay-Signature');
  const result = await payments.handleWebhook(raw, signature);
  return ok(res, result);
}

function templateCategory(template) {
  const slug = String(template.slug || '');
  if (slug.includes('restaurant')) return 'restaurants';
  if (slug.includes('fashion')) return 'fashion';
  if (slug.includes('real-estate')) return 'real-estate';
  if (slug.includes('social') || slug.includes('instagram') || slug.includes('youtube')) return 'social';
  if (slug.includes('product') || slug.includes('ecommerce')) return 'product-ads';
  return 'social';
}

async function listTemplates(_req, res) {
  const templates = await prisma.aiTemplate.findMany({
    where: { enabled: true },
    orderBy: { sortOrder: 'asc' },
  });
  return ok(res, {
    templates: templates.map((template) => ({ ...template, category: templateCategory(template) })),
  });
}

async function profile(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      planId: true,
      createdAt: true,
      creditWallet: { select: { balance: true, reserved: true } },
    },
  });
  return ok(res, { user });
}

async function updateProfile(req, res) {
  const body = z.object({ name: z.string().min(1).max(120) }).parse(req.body);
  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { name: body.name },
    select: { id: true, email: true, name: true, role: true },
  });
  return ok(res, { user });
}

async function adminOverview(_req, res) {
  const [users, jobs, paymentsPaid, plans, settings, walletsCompany] = await Promise.all([
    prisma.user.findMany({ select: { id: true, role: true, planId: true, createdAt: true } }),
    prisma.generationJob.findMany({ select: { type: true, status: true, estimatedCostUsd: true, provider: true, model: true } }),
    prisma.payment.findMany({ where: { status: 'paid' } }),
    prisma.plan.findMany(),
    prisma.appSettings.findUnique({ where: { id: 'default' } }),
    prisma.providerWallet.findMany(),
  ]);
  const paidUsers = users.filter((u) => u.planId).length;
  const wallets = await prisma.creditWallet.findMany({ select: { balance: true } });
  const revenue = paymentsPaid.reduce((s, p) => s + Math.round((p.amountMinor || 0) / 100), 0);
  const failed = jobs.filter((j) => j.status === 'failed').length;
  const images = jobs.filter((j) => j.type === 'image').length;
  const videos = jobs.filter((j) => j.type === 'video').length;
  const providerCost = jobs.reduce((s, j) => s + (j.estimatedCostUsd || 0), 0);
  const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const activeUsers = new Set(
    (
      await prisma.generationJob.findMany({
        where: { createdAt: { gte: new Date(monthAgo) } },
        select: { userId: true },
      })
    ).map((j) => j.userId)
  ).size;

  const planById = Object.fromEntries(plans.map((p) => [p.id, p]));
  const revenueByPlan = {};
  for (const payment of paymentsPaid) {
    const key = payment.planId ? planById[payment.planId]?.name || payment.planId : 'Unassigned';
    revenueByPlan[key] = (revenueByPlan[key] || 0) + Math.round((payment.amountMinor || 0) / 100);
  }
  const costByProvider = {};
  const costByModel = {};
  for (const job of jobs) {
    const cost = job.estimatedCostUsd || 0;
    costByProvider[job.provider || 'unknown'] = (costByProvider[job.provider || 'unknown'] || 0) + cost;
    const modelKey = `${job.provider || 'unknown'}/${job.model || 'unknown'}`;
    costByModel[modelKey] = (costByModel[modelKey] || 0) + cost;
  }
  const usdInr = settings?.usdInrRate || 83;
  const fees = revenue * ((settings?.paymentFeeBps || runtime.paymentFeeBps || 200) / 10000);
  const providerCostInr = providerCost * usdInr;
  const providerCreditAlerts = [];
  if (settings?.creditAlertActive) {
    providerCreditAlerts.push({
      provider: 'platform',
      message: settings.creditAlertMessage || 'Provider credit alert is active.',
    });
  }
  for (const wallet of walletsCompany) {
    if (
      wallet.lowBalanceThreshold != null &&
      wallet.verifiedRemaining != null &&
      wallet.verifiedRemaining <= wallet.lowBalanceThreshold
    ) {
      providerCreditAlerts.push({
        provider: wallet.provider,
        message: `Verified remaining ${wallet.verifiedRemaining} is at or below the Admin threshold ${wallet.lowBalanceThreshold}.`,
      });
    }
  }

  const chatCount = await prisma.chatMessage.count({ where: { role: 'assistant', creditsCharged: { gte: 0 } } });
  const totalGenerations = jobs.length + chatCount;
  const hasVerifiedRevenue = paymentsPaid.length > 0;
  const hasProviderBalance = walletsCompany.some((wallet) => wallet.verifiedRemaining != null);
  const sellingPriceInr = ((await prisma.businessSettings.findUnique({ where: { id: 'default' } }))?.fallbackPaisePerCredit || 100) / 100;
  const consumed = await prisma.creditWallet.aggregate({ _sum: { lifetimeConsumed: true } });
  const consumedCredits = consumed._sum.lifetimeConsumed || 0;
  const demoRevenueInr = 2490;
  const demoApiExpenseUsd = 18.4;
  const demoProviderBalanceUsd = 42;
  const revenueInr = hasVerifiedRevenue ? revenue : demoRevenueInr;
  const apiExpensesUsd = providerCost > 0 ? providerCost : demoApiExpenseUsd;
  const apiExpensesInr = apiExpensesUsd * usdInr;
  const estimatedProfitInr = revenueInr - apiExpensesInr - (hasVerifiedRevenue ? fees : 0);
  const profitMargin = revenueInr > 0 ? estimatedProfitInr / revenueInr : 0;

  return ok(res, {
    business: {
      totalUsers: users.length,
      totalGenerations,
      revenueInr,
      revenueSource: hasVerifiedRevenue ? 'verified_payments' : 'demo',
      revenueNote: hasVerifiedRevenue
        ? 'Verified paid payments only.'
        : 'Demo revenue. No verified customer payments are stored yet.',
      apiExpensesUsd,
      apiExpensesSource: providerCost > 0 ? 'job_estimates' : 'demo',
      apiExpensesNote: providerCost > 0
        ? 'Catalog estimates from generation jobs, not provider invoices.'
        : 'Demo API expense. No estimated job costs are stored yet.',
      estimatedProfitInr,
      profitMargin,
      profitSource: hasVerifiedRevenue && providerCost > 0 ? 'estimate' : 'demo',
      consumedCredits,
      sellingPriceInr,
      providerUsage: costByProvider,
      purchasedCredits: walletsCompany.reduce((sum, wallet) => sum + (wallet.purchasedCredits || 0), 0),
      purchasedAmount: walletsCompany.reduce((sum, wallet) => sum + (wallet.purchaseAmount || 0), 0),
      remainingBudgetUsd: hasProviderBalance
        ? walletsCompany.reduce((sum, wallet) => sum + (wallet.verifiedRemaining || 0), 0)
        : null,
      providerBalances: walletsCompany.map((wallet) => ({
        provider: wallet.provider,
        verifiedRemaining: wallet.verifiedRemaining,
        purchasedCredits: wallet.purchasedCredits,
        purchaseAmount: wallet.purchaseAmount,
        consumption: wallet.consumption,
        currency: wallet.currency,
        source: wallet.verifiedRemaining != null ? 'admin_verified' : 'unavailable',
      })),
      demoProviderBalanceUsd: hasProviderBalance ? null : demoProviderBalanceUsd,
      providerBalanceNote: hasProviderBalance
        ? 'Balances are Admin-entered verified remaining amounts.'
        : 'Demo provider balance. No verified provider remaining balance has been entered.',
      spendingLimits: {
        dailyImageLimit: settings?.dailyImageLimit ?? runtime.dailyImageLimit,
        dailyVideoLimit: settings?.dailyVideoLimit ?? runtime.dailyVideoLimit,
        globalDailyImageLimit: settings?.globalDailyImageLimit ?? runtime.globalDailyImageLimit,
        globalDailyVideoLimit: settings?.globalDailyVideoLimit ?? runtime.globalDailyVideoLimit,
      },
    },
    analytics: {
      totalUsers: users.length,
      activeUsers,
      freeUsers: users.length - paidUsers,
      paidUsers,
      subscriptionRevenueInr: revenue,
      mrrInr: revenue,
      arrInr: revenue * 12,
      creditSales: paymentsPaid.filter((p) => !p.planId).length,
      walletCreditsOutstanding: wallets.reduce((s, w) => s + (w.balance || 0), 0),
      totalGenerations: jobs.length,
      imageGenerations: images,
      videoGenerations: videos,
      providerApiExpensesUsdEstimate: providerCost,
      paymentFeesInrEstimate: fees,
      refunds: paymentsPaid.filter((p) => p.status === 'refunded').length,
      estimatedContributionInr: revenue - fees - providerCostInr,
      estimatedContributionNote:
        'Revenue is verified paid payments only. Provider expenses are catalog estimates, not invoices. Estimated contribution is not net profit.',
      failedGenerations: failed,
      conversionRate: users.length ? paidUsers / users.length : 0,
      revenueByPlan,
      costByProvider,
      costByModel,
      providerCreditAlerts,
    },
    plans,
  });
}

async function adminUsers(_req, res) {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      planId: true,
      creditWallet: { select: { balance: true, reserved: true } },
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  return ok(res, { users });
}

async function adminPlans(_req, res) {
  return ok(res, {
    plans: (await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } })).map(payments.publicPlan),
    packages: await prisma.creditPackage.findMany({ orderBy: { priceInr: 'asc' } }),
  });
}

async function adminUpsertPlan(req, res) {
  const body = z
    .object({
      id: z.string().optional(),
      slug: z.string().min(1),
      name: z.string().min(1),
      priceInr: z.coerce.number().int().min(0),
      credits: z.coerce.number().int().min(0),
      interval: z.enum(['month', 'year', 'one_time']).optional(),
      enabled: z.boolean().optional(),
      marginApproved: z.boolean().optional(),
    })
    .parse(req.body);

  if (body.enabled && !body.marginApproved) {
    throw new AppError(
      'Enable a paid plan only after marginApproved is true. Review provider cost, fees, tax, and margin first.',
      400,
      'MARGIN_APPROVAL_REQUIRED'
    );
  }

  const data = {
    code: body.slug,
    name: body.name,
    kind: body.priceInr > 0 && body.interval !== 'one_time' ? 'subscription' : body.priceInr > 0 ? 'pack' : 'subscription',
    priceMinor: body.priceInr * 100,
    credits: body.credits,
    billingCycle: body.interval === 'year' ? 'yearly' : body.interval === 'one_time' ? 'none' : 'monthly',
    active: Boolean(body.enabled),
    lastValidation: { marginApproved: Boolean(body.marginApproved) },
    lastValidatedAt: body.marginApproved ? new Date() : null,
  };
  const plan = body.id
    ? await prisma.plan.update({ where: { id: body.id }, data })
    : await prisma.plan.create({ data });
  return ok(res, { plan: payments.publicPlan(plan) });
}

async function adminPackages(req, res) {
  if (req.method === 'GET') {
    return ok(res, { packages: await prisma.creditPackage.findMany() });
  }
  const body = z
    .object({
      id: z.string().optional(),
      name: z.string(),
      credits: z.coerce.number().int().positive(),
      priceInr: z.coerce.number().int().positive(),
      enabled: z.boolean().optional(),
    })
    .parse(req.body);
  const pack = body.id
    ? await prisma.creditPackage.update({
        where: { id: body.id },
        data: { name: body.name, credits: body.credits, priceInr: body.priceInr, enabled: Boolean(body.enabled), proposed: false },
      })
    : await prisma.creditPackage.create({
        data: { name: body.name, credits: body.credits, priceInr: body.priceInr, enabled: Boolean(body.enabled), proposed: false },
      });
  return ok(res, { package: pack });
}

async function adminCreditTxns(_req, res) {
  const transactions = await prisma.creditTransaction.findMany({
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { user: { select: { email: true } } },
  });
  return ok(res, { transactions });
}

async function adminPayments(_req, res) {
  return ok(res, { payments: await payments.listPayments() });
}

async function adminRouting(req, res) {
  if (req.method === 'GET') {
    return ok(res, { routing: await getCapabilityRouting() });
  }
  const routing = await updateCapabilityRouting(req.body?.routing || req.body, req.user.id);
  return ok(res, { routing });
}

async function adminDiscoverModels(_req, res) {
  if (!hasCredential('gemini')) {
    throw new AppError('Gemini key is not configured. Discovery requires a live models.list call.', 503, 'PROVIDER_NOT_CONFIGURED');
  }
  const gemini = new GeminiProvider(resolveActiveCredential('gemini').token);
  const models = await gemini.listModels();
  const seen = new Set();
  for (const model of models) {
    const modelId = model.id;
    if (!modelId) continue;
    seen.add(modelId);
    const kind = /image/i.test(modelId)
      ? 'image'
      : /tts|lyria|audio/i.test(modelId)
        ? 'audio'
        : /omni|veo|video/i.test(modelId)
          ? 'video'
          : /embed/i.test(modelId)
            ? 'embedding'
            : 'text';
    await prisma.geminiModel.upsert({
      where: { modelId },
      create: {
        modelId,
        displayName: model.displayName || modelId,
        description: model.description || null,
        kind,
        supportedActions: model.supportedGenerationMethods || [],
        inputTokenLimit: model.inputTokenLimit,
        outputTokenLimit: model.outputTokenLimit,
        availableInApi: true,
        lastSeenAt: new Date(),
      },
      update: {
        displayName: model.displayName || modelId,
        description: model.description || null,
        availableInApi: true,
        lastSeenAt: new Date(),
        deprecated: false,
      },
    });
  }
  await prisma.geminiModel.updateMany({
    where: { modelId: { notIn: [...seen] } },
    data: { availableInApi: false },
  });
  await prisma.businessSettings.update({
    where: { id: 'default' },
    data: { geminiLastDiscoveryAt: new Date(), geminiLastDiscoveryError: null },
  });
  return ok(res, { provider: 'gemini', models, verifiedAt: new Date().toISOString() });
}

async function adminVerifyModel(req, res) {
  const body = z.object({ provider: z.string(), modelId: z.string() }).parse(req.body);
  if (body.provider !== 'gemini') {
    const row = await prisma.aiModelConfig.findUnique({
      where: { provider_modelId: { provider: body.provider, modelId: body.modelId } },
    });
    return ok(res, {
      available: Boolean(row),
      note: 'Live discovery is implemented for Gemini via models.list. Other providers are verified against the local catalog and Admin model records.',
      model: row,
    });
  }
  const gemini = new GeminiProvider(resolveActiveCredential('gemini').token);
  const result = await gemini.verifyModel(body.modelId);
  if (result.available) {
    await prisma.aiModelConfig.updateMany({
      where: { provider: 'gemini', modelId: body.modelId },
      data: { lastVerifiedAt: new Date(), lastVerificationStatus: 'available' },
    });
  }
  return ok(res, result);
}

async function adminWallets(req, res) {
  if (req.method === 'GET') {
    return ok(res, { wallets: await prisma.providerWallet.findMany({ orderBy: { purchasedAt: 'desc' } }) });
  }
  const body = z
    .object({
      provider: z.string(),
      purchaseAmount: z.coerce.number(),
      currency: z.string().optional(),
      purchasedCredits: z.coerce.number().optional(),
      discount: z.coerce.number().optional(),
      purchasedAt: z.string(),
      expiresAt: z.string().optional(),
      estimatedRemaining: z.coerce.number().optional(),
      verifiedRemaining: z.coerce.number().optional(),
      lowBalanceThreshold: z.coerce.number().optional(),
      notes: z.string().optional(),
    })
    .parse(req.body);
  const wallet = await prisma.providerWallet.create({
    data: {
      provider: body.provider,
      purchaseAmount: body.purchaseAmount,
      currency: body.currency || 'USD',
      purchasedCredits: body.purchasedCredits ?? null,
      discount: body.discount || 0,
      purchasedAt: new Date(body.purchasedAt),
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      estimatedRemaining: body.estimatedRemaining ?? null,
      verifiedRemaining: body.verifiedRemaining ?? null,
      verifiedRemainingNote:
        body.verifiedRemaining == null
          ? 'Verified remaining balance was not supplied and is not invented.'
          : null,
      lowBalanceThreshold: body.lowBalanceThreshold ?? null,
      notes: body.notes || null,
    },
  });
  return ok(res, { wallet }, 201);
}

async function adminProfit(req, res) {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  const plans = await prisma.plan.findMany();
  const models = await prisma.aiModelConfig.findMany();
  const revenuePerCredit = lowestRevenuePerCredit(plans);
  const rows = models.map((m) => ({
    modelId: m.modelId,
    provider: m.provider,
    creditCost: m.creditCost,
    estimate: estimateMargin({
      providerUsd: m.pricing?.estimatedUsdPerRun || 0,
      creditCost: m.creditCost || 1,
      revenuePerCreditInr: revenuePerCredit,
      usdInrRate: settings?.usdInrRate || 83,
      paymentFeeBps: settings?.paymentFeeBps || 200,
      taxBps: settings?.taxBps || 1800,
    }),
  }));
  return ok(res, {
    minMarginBps: settings?.minMarginBps || 2000,
    revenuePerCreditInr: revenuePerCredit,
    rows,
  });
}

async function adminTemplates(req, res) {
  if (req.method === 'GET') {
    return ok(res, { templates: await prisma.aiTemplate.findMany({ orderBy: { sortOrder: 'asc' } }) });
  }
  const body = z
    .object({
      id: z.string().optional(),
      slug: z.string(),
      title: z.string(),
      capability: z.string(),
      prompt: z.string(),
      enabled: z.boolean().optional(),
    })
    .parse(req.body);
  const template = body.id
    ? await prisma.aiTemplate.update({ where: { id: body.id }, data: body })
    : await prisma.aiTemplate.create({ data: { ...body, enabled: body.enabled !== false } });
  return ok(res, { template });
}

async function adminModelPricing(req, res) {
  const body = z
    .object({
      id: z.string(),
      creditCost: z.coerce.number().int().min(0),
      qualityTier: z.enum(['economy', 'professional', 'premium']).optional(),
      estimatedUsd: z.coerce.number().min(0).optional(),
      marginApproved: z.boolean().optional(),
    })
    .parse(req.body);
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  const plans = await prisma.plan.findMany();
  const model = await prisma.aiModelConfig.findUnique({ where: { id: body.id } });
  if (!model) throw new AppError('Model not found', 404, 'NOT_FOUND');
  const providerUsd = body.estimatedUsd != null ? body.estimatedUsd : model.pricing?.estimatedUsdPerRun || 0;
  const estimate = estimateMargin({
    providerUsd,
    creditCost: body.creditCost,
    revenuePerCreditInr: lowestRevenuePerCredit(plans),
    usdInrRate: settings?.usdInrRate || 83,
    paymentFeeBps: settings?.paymentFeeBps || 200,
    taxBps: settings?.taxBps || 1800,
  });
  if (estimate.ok && estimate.marginBps < (settings?.minMarginBps || 2000) && !body.marginApproved) {
    throw new AppError(
      `Estimated margin ${estimate.marginBps} bps is below the configured minimum. Re-submit with marginApproved=true after reviewing the warning. This is an estimate, not verified profit.`,
      409,
      'MARGIN_WARNING'
    );
  }
  const updated = await prisma.aiModelConfig.update({
    where: { id: body.id },
    data: {
      creditCost: body.creditCost,
      qualityTier: body.qualityTier || model.qualityTier,
      pricing: {
        ...(model.pricing && typeof model.pricing === 'object' ? model.pricing : {}),
        paid: model.pricing?.paid !== false,
        estimatedUsdPerRun: providerUsd,
      },
    },
  });
  return ok(res, { model: updated, estimate });
}

async function adminBusiness(req, res) {
  const [biz, settings] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { id: 'default' } }),
    prisma.appSettings.findUnique({ where: { id: 'default' } }),
  ]);
  if (req.method === 'GET') {
    return ok(res, {
      settings: {
        sellingPriceInr: (biz?.fallbackPaisePerCredit || 100) / 100,
        freeTrialImageAllowance: biz?.freeTrialImageAllowance ?? 10,
        maxRequestCostUsd: (biz?.maxRequestCostMicroUsd || 5000000) / 1e6,
        usdInrRate: settings?.usdInrRate || 85,
        dailyImageLimit: settings?.dailyImageLimit ?? runtime.dailyImageLimit,
        dailyVideoLimit: settings?.dailyVideoLimit ?? runtime.dailyVideoLimit,
        globalDailyImageLimit: settings?.globalDailyImageLimit ?? runtime.globalDailyImageLimit,
        globalDailyVideoLimit: settings?.globalDailyVideoLimit ?? runtime.globalDailyVideoLimit,
      },
    });
  }
  const body = z
    .object({
      sellingPriceInr: z.coerce.number().min(0).optional(),
      freeTrialImageAllowance: z.coerce.number().int().min(0).optional(),
      maxRequestCostUsd: z.coerce.number().min(0).optional(),
      usdInrRate: z.coerce.number().min(1).optional(),
      dailyImageLimit: z.coerce.number().int().min(0).optional(),
      dailyVideoLimit: z.coerce.number().int().min(0).optional(),
      globalDailyImageLimit: z.coerce.number().int().min(0).optional(),
      globalDailyVideoLimit: z.coerce.number().int().min(0).optional(),
    })
    .parse(req.body);
  if (
    body.sellingPriceInr != null ||
    body.freeTrialImageAllowance != null ||
    body.maxRequestCostUsd != null
  ) {
    await prisma.businessSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {
        ...(body.sellingPriceInr != null ? { fallbackPaisePerCredit: Math.round(body.sellingPriceInr * 100) } : {}),
        ...(body.freeTrialImageAllowance != null ? { freeTrialImageAllowance: body.freeTrialImageAllowance } : {}),
        ...(body.maxRequestCostUsd != null ? { maxRequestCostMicroUsd: Math.round(body.maxRequestCostUsd * 1e6) } : {}),
        updatedByUserId: req.user.id,
      },
    });
  }
  const settingsPatch = {};
  for (const key of ['usdInrRate', 'dailyImageLimit', 'dailyVideoLimit', 'globalDailyImageLimit', 'globalDailyVideoLimit']) {
    if (body[key] != null) settingsPatch[key] = body[key];
  }
  if (Object.keys(settingsPatch).length) {
    const updated = await prisma.appSettings.update({
      where: { id: 'default' },
      data: { ...settingsPatch, updatedByUserId: req.user.id },
    });
    const { applySettingsRow } = require('../config/runtime');
    applySettingsRow(updated);
  }
  return adminBusiness({ ...req, method: 'GET' }, res);
}

async function jobEvents(req, res) {
  const jobId = req.params.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = async () => {
    const job = await prisma.generationJob.findFirst({
      where: { id: jobId, userId: req.user.id },
    });
    if (!job) {
      res.write(`event: error\ndata: ${JSON.stringify({ message: 'Job not found' })}\n\n`);
      res.end();
      return false;
    }
    res.write(`data: ${JSON.stringify({ id: job.id, status: job.status, progress: job.progress, error: job.error })}\n\n`);
    return !['succeeded', 'failed', 'canceled'].includes(job.status);
  };

  let alive = await send();
  const timer = setInterval(async () => {
    try {
      alive = await send();
      if (!alive) {
        clearInterval(timer);
        res.end();
      }
    } catch {
      clearInterval(timer);
      res.end();
    }
  }, 2000);
  req.on('close', () => clearInterval(timer));
}

module.exports = {
  listPlans,
  createCheckout,
  verifyCheckout,
  billingHistory,
  cancelBilling,
  webhook,
  listTemplates,
  profile,
  updateProfile,
  adminOverview,
  adminUsers,
  adminPlans,
  adminUpsertPlan,
  adminPackages,
  adminCreditTxns,
  adminPayments,
  adminRouting,
  adminDiscoverModels,
  adminVerifyModel,
  adminWallets,
  adminProfit,
  adminTemplates,
  adminModelPricing,
  adminBusiness,
  jobEvents,
};
