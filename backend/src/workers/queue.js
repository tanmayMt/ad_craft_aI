'use strict';

const { env } = require('../config/env');

/**
 * Durable generation already persists in PostgreSQL.
 * When REDIS_URL is set, BullMQ is started for future horizontal workers.
 * Without Redis, the existing in-process poller and promo pipeline remain the workers.
 * Duplicate paid provider calls are prevented by clientRequestId + credit idempotency keys.
 */
function startQueueWorker() {
  if (!env.redisUrl) {
    console.log('[queue] REDIS_URL not set. Using PostgreSQL job records + in-process poller.');
    return { mode: 'postgres' };
  }
  try {
    const { Queue, Worker } = require('bullmq');
    const IORedis = require('ioredis');
    const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue('adcraft-generation', { connection });
    const worker = new Worker(
      'adcraft-generation',
      async (job) => {
        console.log('[queue] reserved job', job.id, job.name);
        return { ok: true };
      },
      { connection }
    );
    worker.on('failed', (job, err) => {
      console.error('[queue] failed', job?.id, err.message);
    });
    console.log('[queue] BullMQ worker started');
    return { mode: 'bullmq', queue, worker };
  } catch (err) {
    console.warn('[queue] BullMQ unavailable, staying on in-process workers:', err.message);
    return { mode: 'postgres' };
  }
}

module.exports = { startQueueWorker };
