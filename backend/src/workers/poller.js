'use strict';

const { prisma } = require('../config/db');
const { env } = require('../config/env');
const { refreshJobStatus } = require('../services/generation.service');

let timer = null;
let running = false;

/**
 * Background poller for active jobs.
 * Always uses each job's stored provider (sticky), independent of AI_PROVIDER.
 */
async function tick() {
  if (running) return;
  running = true;
  try {
    const active = await prisma.generationJob.findMany({
      where: {
        status: { in: ['queued', 'processing'] },
        externalRequestId: { not: null },
      },
      orderBy: { lastPolledAt: 'asc' },
      take: 20,
    });

    for (const job of active) {
      try {
        await refreshJobStatus(job.id, job.userId);
      } catch (err) {
        console.warn(`[poller] job ${job.id}:`, err.message);
      }
    }
  } catch (err) {
    console.error('[poller] tick failed:', err.message);
  } finally {
    running = false;
  }
}

function startPoller() {
  if (timer) return;
  timer = setInterval(tick, env.poll.intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  console.log(`[poller] started (every ${env.poll.intervalMs}ms)`);
}

function stopPoller() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { startPoller, stopPoller, tick };
