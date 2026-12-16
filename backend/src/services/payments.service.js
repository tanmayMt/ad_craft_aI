'use strict';

const crypto = require('crypto');
const Razorpay = require('razorpay');
const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/AppError');
const { grantCredits } = require('./credits.service');

function razorpayClient() {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw new AppError(
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode).',
      503,
      'PAYMENTS_NOT_CONFIGURED'
    );
  }
  return new Razorpay({
    key_id: env.razorpayKeyId,
    key_secret: env.razorpayKeySecret,
  });
}

function paymentsConfigured() {
  return Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

function publicPlan(plan) {
  return {
    id: plan.id,
    slug: plan.code,
    name: plan.name,
    kind: plan.kind,
    priceInr: Math.round(plan.priceMinor / 100),
    priceMinor: plan.priceMinor,
    credits: plan.credits,
    interval: plan.billingCycle === 'yearly' ? 'year' : plan.billingCycle === 'monthly' ? 'month' : 'one_time',
    enabled: plan.active,
    proposed: false,
    features: plan.features,
    description: plan.description,
  };
}

async function createOrder({ userId, planId, packageId }) {
  let amountMinor = 0;
  let credits = 0;
  let snapshot = {};
  if (planId) {
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.active) throw new AppError('Plan is not available', 400, 'PLAN_DISABLED');
    if (plan.kind === 'enterprise') {
      throw new AppError('Enterprise plans require a custom quote from Admin.', 400, 'CUSTOM_PLAN');
    }
    amountMinor = plan.priceMinor;
    credits = plan.credits;
    snapshot = publicPlan(plan);
  } else if (packageId) {
    const pack = await prisma.creditPackage.findUnique({ where: { id: packageId } });
    if (pack?.enabled) {
      amountMinor = pack.priceInr * 100;
      credits = pack.credits;
      snapshot = { packageId: pack.id, name: pack.name, credits: pack.credits, priceInr: pack.priceInr };
    } else {
      const plan = await prisma.plan.findUnique({ where: { id: packageId } });
      if (!plan || !plan.active || plan.kind !== 'pack') {
        throw new AppError('Credit package is not available', 400, 'PACKAGE_DISABLED');
      }
      amountMinor = plan.priceMinor;
      credits = plan.credits;
      snapshot = publicPlan(plan);
      planId = plan.id;
      packageId = null;
    }
  } else {
    throw new AppError('planId or packageId is required', 400, 'VALIDATION_ERROR');
  }
  if (amountMinor <= 0) {
    throw new AppError('This plan has no payable amount', 400, 'VALIDATION_ERROR');
  }

  const client = razorpayClient();
  const order = await client.orders.create({
    amount: amountMinor,
    currency: 'INR',
    receipt: `ac_${Date.now()}`,
    notes: { userId, planId: planId || '', packageId: packageId || '', credits: String(credits) },
  });

  const payment = await prisma.payment.create({
    data: {
      userId,
      planId: planId || null,
      provider: 'razorpay',
      providerOrderId: order.id,
      amountMinor,
      credits,
      status: 'created',
      creditsApplied: false,
      receipt: order.receipt || null,
      planSnapshot: snapshot,
    },
  });

  return {
    paymentId: payment.id,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: env.razorpayKeyId,
    credits,
  };
}

function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  const expected = crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return expected === signature;
}

async function fulfillPaidOrder({ orderId, paymentId, source }) {
  const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
  if (!payment) throw new AppError('Unknown payment order', 404, 'NOT_FOUND');
  if (payment.status === 'paid' && payment.creditsApplied) return payment;

  if (payment.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: payment.planId } });
    await prisma.user.update({
      where: { id: payment.userId },
      data: { planId: payment.planId },
    });
    if (plan?.kind === 'subscription') {
      await prisma.userSubscription.create({
        data: {
          userId: payment.userId,
          planId: payment.planId,
          status: 'active',
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    }
  }

  const updated = await prisma.payment.update({
    where: { id: payment.id },
    data: {
      status: 'paid',
      providerPaymentId: paymentId,
      paidAt: new Date(),
      creditsApplied: true,
      planSnapshot: { ...(payment.planSnapshot || {}), source, paymentId },
    },
  });

  if (payment.credits > 0) {
    await grantCredits({
      userId: payment.userId,
      amount: payment.credits,
      type: payment.planId ? 'subscription' : 'purchase',
      paymentId: payment.id,
      purchased: true,
      idempotencyKey: `pay:${payment.providerOrderId}`,
      note: 'Credits from verified payment',
    });
  }
  return updated;
}

async function verifyCheckout({ userId, orderId, paymentId, signature }) {
  if (!verifyCheckoutSignature({ orderId, paymentId, signature })) {
    throw new AppError('Payment signature verification failed', 400, 'PAYMENT_SIGNATURE_INVALID');
  }
  const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
  if (!payment || payment.userId !== userId) {
    throw new AppError('Payment does not belong to this user', 403, 'FORBIDDEN');
  }
  return fulfillPaidOrder({ orderId, paymentId, source: 'checkout' });
}

function verifyWebhookSignature(rawBody, signature) {
  if (!env.razorpayWebhookSecret) {
    throw new AppError('RAZORPAY_WEBHOOK_SECRET is not configured', 503, 'WEBHOOK_NOT_CONFIGURED');
  }
  const expected = crypto
    .createHmac('sha256', env.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  return expected === signature;
}

async function handleWebhook(rawBody, signature) {
  if (!verifyWebhookSignature(rawBody, signature)) {
    throw new AppError('Invalid webhook signature', 400, 'WEBHOOK_SIGNATURE_INVALID');
  }
  const event = JSON.parse(rawBody);
  const eventId = event.id || `${event.event}:${event.created_at || Date.now()}`;
  const existing = await prisma.paymentEvent.findUnique({ where: { eventId } });
  if (existing?.processedAt) return { received: true, duplicate: true };

  const record = existing
    ? existing
    : await prisma.paymentEvent.create({
        data: {
          provider: 'razorpay',
          eventId,
          eventType: event.event || 'unknown',
          payload: event,
        },
      });

  try {
    const entity = event?.payload?.payment?.entity;
    if (event.event === 'payment.captured' && entity?.order_id && entity?.id) {
      await fulfillPaidOrder({
        orderId: entity.order_id,
        paymentId: entity.id,
        source: 'webhook',
      });
    }
    if (event.event === 'payment.failed' && entity?.order_id) {
      await prisma.payment.updateMany({
        where: { providerOrderId: entity.order_id, status: 'created' },
        data: { status: 'failed', failureReason: entity.error_description || 'payment.failed' },
      });
    }
    if (event.event === 'refund.processed' && entity?.order_id) {
      await prisma.payment.updateMany({
        where: { providerOrderId: entity.order_id },
        data: { status: 'refunded' },
      });
    }
    await prisma.paymentEvent.update({
      where: { id: record.id },
      data: { processedAt: new Date(), error: null },
    });
  } catch (err) {
    await prisma.paymentEvent.update({
      where: { id: record.id },
      data: { error: String(err.message || err).slice(0, 400) },
    });
    throw err;
  }
  return { received: true };
}

async function cancelSubscription(userId) {
  const sub = await prisma.userSubscription.findFirst({
    where: { userId, status: 'active' },
    orderBy: { createdAt: 'desc' },
  });
  if (!sub) throw new AppError('No active subscription to cancel', 404, 'NOT_FOUND');
  return prisma.userSubscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: true, status: 'canceled' },
  });
}

async function listPayments(userId) {
  return prisma.payment.findMany({
    where: userId ? { userId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

module.exports = {
  paymentsConfigured,
  createOrder,
  verifyCheckout,
  handleWebhook,
  verifyWebhookSignature,
  verifyCheckoutSignature,
  listPayments,
  fulfillPaidOrder,
  cancelSubscription,
  publicPlan,
};
