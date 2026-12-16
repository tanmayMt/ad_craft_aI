'use strict';

const {
  ensureSignupGrant,
  reserveCredits,
  captureCredits,
  releaseCredits,
  creditCostFor,
} = require('./credits.service');

async function reserveJobCredits(userId, jobId, capability) {
  await ensureSignupGrant(userId);
  const amount = await creditCostFor({ capability, model: null });
  try {
    await reserveCredits({
      userId,
      amount,
      jobId,
      idempotencyKey: `reserve:job:${jobId}`,
      note: `${capability} reservation`,
    });
  } catch (err) {
    if (err.code === 'INSUFFICIENT_USER_CREDITS') {
      const { prisma } = require('../config/db');
      await prisma.providerConfigAudit.create({
        data: {
          action: 'credits.insufficient',
          details: { userId, jobId, capability, message: err.message },
        },
      });
    }
    throw err;
  }
  return amount;
}

async function settleJobCredits(job, outcome) {
  if (!job?.id || !job.userId) return;
  const capability = job.type === 'video' ? (job.audioOptions?.enableAudio ? 'video_audio' : 'image_to_video') : 'image_edit';
  const amount = await creditCostFor({ capability, model: null });
  if (outcome === 'succeeded') {
    await captureCredits({
      userId: job.userId,
      amount,
      jobId: job.id,
      idempotencyKey: `capture:job:${job.id}`,
    });
    return;
  }
  await releaseCredits({
    userId: job.userId,
    amount,
    jobId: job.id,
    idempotencyKey: `release:job:${job.id}`,
    type: 'refund',
    note: `Refund after ${outcome}`,
  });
}

module.exports = { reserveJobCredits, settleJobCredits };
