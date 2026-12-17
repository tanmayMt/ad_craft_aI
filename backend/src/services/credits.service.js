'use strict';

const { prisma } = require('../config/db');
const { AppError } = require('../utils/AppError');
const { DEFAULT_CREDIT_COSTS } = require('../config/capabilities');
const { adminExemptFromUserLimits } = require('./adminAccess.service');

const FREE_SIGNUP_CREDITS = 10;

async function ensureWallet(userId, tx = prisma) {
  const existing = await tx.creditWallet.findUnique({ where: { userId } });
  if (existing) return existing;
  return tx.creditWallet.create({ data: { userId } });
}

async function trialAllowance() {
  const biz = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
  if (biz && biz.freeTrialEnabled === false) return 0;
  return Number(biz?.freeTrialImageAllowance || FREE_SIGNUP_CREDITS);
}

async function getWallet(userId) {
  await ensureSignupGrant(userId);
  const wallet = await ensureWallet(userId);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      planId: true,
      plan: { select: { code: true, name: true, credits: true, kind: true } },
    },
  });
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
  const role = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  const { isAdminRole } = require('./adminAccess.service');
  return {
    adminExempt: isAdminRole(role?.role),
    balance: wallet.balance,
    reserved: wallet.reserved,
    available: wallet.balance,
    lifetimePurchased: wallet.lifetimePurchased,
    lifetimeGranted: wallet.lifetimeGranted,
    lifetimeConsumed: wallet.lifetimeConsumed,
    plan: user.plan
      ? { slug: user.plan.code, name: user.plan.name, credits: user.plan.credits }
      : { slug: 'free', name: 'Free', credits: await trialAllowance() },
  };
}

async function grantCredits({
  userId,
  amount,
  type = 'grant',
  idempotencyKey,
  note,
  paymentId,
  purchased = false,
}) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new AppError('Credit grant amount must be a positive integer', 400, 'VALIDATION_ERROR');
  }
  return prisma.$transaction(async (tx) => {
    if (idempotencyKey) {
      const prior = await tx.creditTransaction.findUnique({ where: { idempotencyKey } });
      if (prior) return prior;
    }
    await ensureWallet(userId, tx);
    const wallet = await tx.creditWallet.update({
      where: { userId },
      data: {
        balance: { increment: amount },
        lifetimeGranted: purchased ? undefined : { increment: amount },
        lifetimePurchased: purchased ? { increment: amount } : undefined,
      },
    });
    return tx.creditTransaction.create({
      data: {
        userId,
        type,
        amount,
        reservedDelta: 0,
        balanceAfter: wallet.balance,
        reservedAfter: wallet.reserved,
        referenceType: paymentId ? 'payment' : 'grant',
        referenceId: paymentId || null,
        idempotencyKey,
        note: note || null,
      },
    });
  });
}

async function ensureSignupGrant(userId) {
  const wallet = await ensureWallet(userId);
  if (wallet.freeTrialGranted) return wallet;
  const amount = await trialAllowance();
  if (amount <= 0) {
    return prisma.creditWallet.update({
      where: { userId },
      data: { freeTrialGranted: true },
    });
  }
  await grantCredits({
    userId,
    amount,
    type: 'promo',
    idempotencyKey: `signup:${userId}`,
    note: `Free plan promotional credits (${amount})`,
  });
  return prisma.creditWallet.update({
    where: { userId },
    data: { freeTrialGranted: true },
  });
}

async function reserveCredits({ userId, amount, jobId, idempotencyKey, note }) {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new AppError('Credit reservation must be a non-negative integer', 400, 'VALIDATION_ERROR');
  }
  if (amount === 0) return { reserved: 0 };
  if (await adminExemptFromUserLimits(userId)) {
    await ensureWallet(userId);
    return { reserved: 0, exempt: true, amount };
  }
  await ensureSignupGrant(userId);
  return prisma.$transaction(async (tx) => {
    const prior = await tx.creditReservation.findUnique({ where: { idempotencyKey } });
    if (prior) return prior;
    const wallet = await ensureWallet(userId, tx);
    if (wallet.balance < amount) {
      throw new AppError(
        `Insufficient credits. Need ${amount}, available ${wallet.balance}. Purchase credits or a plan to continue.`,
        402,
        'INSUFFICIENT_USER_CREDITS'
      );
    }
    const updated = await tx.creditWallet.update({
      where: { userId },
      data: {
        balance: { decrement: amount },
        reserved: { increment: amount },
      },
    });
    if (updated.balance < 0) {
      throw new AppError('Insufficient credits', 402, 'INSUFFICIENT_USER_CREDITS');
    }
    const reservation = await tx.creditReservation.create({
      data: {
        userId,
        amount,
        status: 'reserved',
        referenceType: jobId ? 'job' : 'request',
        referenceId: jobId || null,
        idempotencyKey,
        pricingSnapshot: { amount },
      },
    });
    await tx.creditTransaction.create({
      data: {
        userId,
        type: 'reserve',
        amount: -amount,
        reservedDelta: amount,
        balanceAfter: updated.balance,
        reservedAfter: updated.reserved,
        referenceType: jobId ? 'job' : 'request',
        referenceId: jobId || reservation.id,
        idempotencyKey: `txn:${idempotencyKey}`,
        note: note || null,
      },
    });
    return reservation;
  });
}

async function captureCredits({ userId, amount, jobId, idempotencyKey, note }) {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new AppError('Credit capture must be a non-negative integer', 400, 'VALIDATION_ERROR');
  }
  if (amount === 0) return { captured: 0 };
  if (await adminExemptFromUserLimits(userId)) {
    const captureTxnKey = `txn:${idempotencyKey}`;
    const prior = await prisma.creditTransaction.findUnique({ where: { idempotencyKey: captureTxnKey } });
    if (prior) return prior;
    const wallet = await ensureWallet(userId);
    return prisma.creditTransaction.create({
      data: {
        userId,
        type: 'capture',
        amount: 0,
        reservedDelta: 0,
        balanceAfter: wallet.balance,
        reservedAfter: wallet.reserved,
        referenceType: jobId ? 'job' : 'request',
        referenceId: jobId || null,
        idempotencyKey: captureTxnKey,
        note: note || 'Admin generation recorded without charging the user credit wallet',
      },
    });
  }
  return prisma.$transaction(async (tx) => {
    const reserveKey = idempotencyKey.replace(/^capture:/, 'reserve:');
    const reservation =
      (await tx.creditReservation.findUnique({ where: { idempotencyKey: reserveKey } })) ||
      (jobId
        ? await tx.creditReservation.findFirst({
            where: { userId, referenceId: jobId, status: 'reserved' },
          })
        : null);
    if (reservation?.status === 'captured') return reservation;
    const captureTxnKey = `txn:${idempotencyKey}`;
    const prior = await tx.creditTransaction.findUnique({ where: { idempotencyKey: captureTxnKey } });
    if (prior) return prior;

    const wallet = await tx.creditWallet.findUnique({ where: { userId } });
    if (!wallet) throw new AppError('Wallet not found', 404, 'NOT_FOUND');
    const captureAmount = reservation?.amount || amount;
    if (wallet.reserved < captureAmount) {
      throw new AppError('Credit reservation missing for capture', 409, 'CREDIT_RESERVATION_MISSING');
    }
    const updated = await tx.creditWallet.update({
      where: { userId },
      data: {
        reserved: { decrement: captureAmount },
        lifetimeConsumed: { increment: captureAmount },
      },
    });
    if (reservation) {
      await tx.creditReservation.update({
        where: { id: reservation.id },
        data: { status: 'captured', settledAt: new Date() },
      });
    }
    return tx.creditTransaction.create({
      data: {
        userId,
        type: 'capture',
        amount: 0,
        reservedDelta: -captureAmount,
        balanceAfter: updated.balance,
        reservedAfter: updated.reserved,
        referenceType: jobId ? 'job' : 'request',
        referenceId: jobId || reservation?.id || null,
        idempotencyKey: captureTxnKey,
        note: note || `Captured ${captureAmount} reserved credits`,
      },
    });
  });
}

async function releaseCredits({ userId, amount, jobId, idempotencyKey, note, type = 'release' }) {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new AppError('Credit release must be a non-negative integer', 400, 'VALIDATION_ERROR');
  }
  if (amount === 0) return { released: 0 };
  if (await adminExemptFromUserLimits(userId)) {
    return { released: 0, exempt: true };
  }
  return prisma.$transaction(async (tx) => {
    const reserveKey = idempotencyKey.replace(/^(release|refund):/, 'reserve:');
    const reservation = await tx.creditReservation.findUnique({ where: { idempotencyKey: reserveKey } });
    if (reservation?.status === 'released' || reservation?.status === 'captured') return reservation;
    const txnKey = `txn:${idempotencyKey}`;
    const prior = await tx.creditTransaction.findUnique({ where: { idempotencyKey: txnKey } });
    if (prior) return prior;

    const wallet = await tx.creditWallet.findUnique({ where: { userId } });
    if (!wallet) throw new AppError('Wallet not found', 404, 'NOT_FOUND');
    const releasable = Math.min(reservation?.amount || amount, wallet.reserved);
    const updated = await tx.creditWallet.update({
      where: { userId },
      data: {
        reserved: { decrement: releasable },
        balance: { increment: releasable },
      },
    });
    if (reservation) {
      await tx.creditReservation.update({
        where: { id: reservation.id },
        data: { status: 'released', releasedAt: new Date() },
      });
    }
    return tx.creditTransaction.create({
      data: {
        userId,
        type,
        amount: releasable,
        reservedDelta: -releasable,
        balanceAfter: updated.balance,
        reservedAfter: updated.reserved,
        referenceType: jobId ? 'job' : 'request',
        referenceId: jobId || reservation?.id || null,
        idempotencyKey: txnKey,
        note: note || null,
      },
    });
  });
}

async function listTransactions(userId, { limit = 50 } = {}) {
  return prisma.creditTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Number(limit) || 50, 200),
  });
}

async function creditCostFor({ capability, model }) {
  if (model?.creditCost != null) return Number(model.creditCost) || 0;
  return DEFAULT_CREDIT_COSTS[capability] ?? 1;
}

async function expirePromotionalCredits({ days = 365 } = {}) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const grants = await prisma.creditTransaction.findMany({
    where: { type: 'promo', createdAt: { lt: cutoff }, amount: { gt: 0 } },
    take: 200,
  });
  let expired = 0;
  for (const grant of grants) {
    const key = `expire:${grant.id}`;
    const prior = await prisma.creditTransaction.findUnique({ where: { idempotencyKey: key } });
    if (prior) continue;
    const wallet = await prisma.creditWallet.findUnique({ where: { userId: grant.userId } });
    if (!wallet || wallet.balance <= 0) continue;
    const amount = Math.min(wallet.balance, grant.amount);
    if (amount <= 0) continue;
    await prisma.$transaction(async (tx) => {
      const updated = await tx.creditWallet.update({
        where: { userId: grant.userId },
        data: { balance: { decrement: amount } },
      });
      await tx.creditTransaction.create({
        data: {
          userId: grant.userId,
          type: 'expire',
          amount: -amount,
          reservedDelta: 0,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          referenceType: 'grant',
          referenceId: grant.id,
          idempotencyKey: key,
          note: `Expired unused promotional credits after ${days} days`,
        },
      });
    });
    expired += 1;
  }
  return { expired };
}

module.exports = {
  FREE_SIGNUP_CREDITS,
  getWallet,
  grantCredits,
  ensureSignupGrant,
  ensureWallet,
  reserveCredits,
  captureCredits,
  releaseCredits,
  listTransactions,
  creditCostFor,
  expirePromotionalCredits,
};
