'use strict';

const { runtime, estimateCostUsd } = require('../config/runtime');
const { prisma } = require('../config/db');
const { AppError } = require('../utils/AppError');
const { pauseForInsufficientCredits } = require('./settings.service');

const ACCOUNT_URL = 'https://api.replicate.com/v1/account';
const PREDICTIONS_URL = 'https://api.replicate.com/v1/predictions';

function authHeaders() {
  const token = runtime.replicateApiToken;
  if (!token) {
    throw new AppError('Replicate API token is not configured on the backend.', 503, 'PROVIDER_AUTH');
  }
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Official Account API — verifies token. Does NOT return credit balances.
 * Credits: always report Unavailable via API (no official credit endpoint).
 */
async function verifyReplicateAccount() {
  try {
    const res = await fetch(ACCOUNT_URL, { headers: authHeaders() });
    const text = await res.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }

    if (!res.ok) {
      const msg = body?.detail || body?.error || text || `HTTP ${res.status}`;
      if (res.status === 402 || /insufficient|credit|billing/i.test(String(msg))) {
        await pauseForInsufficientCredits(String(msg));
      }
      return {
        connected: false,
        status: 'error',
        httpStatus: res.status,
        error: String(msg),
        account: null,
        credits: {
          remaining: null,
          freeAllowance: null,
          display: 'Unavailable via API',
          billingUrl: 'https://replicate.com/account/billing',
        },
      };
    }

    return {
      connected: true,
      status: 'connected',
      httpStatus: res.status,
      error: null,
      account: {
        type: body.type || null,
        username: body.username || null,
        name: body.name || null,
        githubUrl: body.github_url || null,
        // Never include tokens
      },
      credits: {
        remaining: null,
        freeAllowance: null,
        display: 'Unavailable via API',
        note: 'Replicate Account API does not expose remaining credits or free allowance.',
        billingUrl: 'https://replicate.com/account/billing',
      },
    };
  } catch (err) {
    return {
      connected: false,
      status: 'error',
      httpStatus: null,
      error: err.message || 'Account verification failed',
      account: null,
      credits: {
        remaining: null,
        freeAllowance: null,
        display: 'Unavailable via API',
        billingUrl: 'https://replicate.com/account/billing',
      },
    };
  }
}

async function fetchPredictionsPage(url = PREDICTIONS_URL) {
  const res = await fetch(url, { headers: authHeaders() });
  if (!res.ok) {
    const text = await res.text();
    throw new AppError(`Replicate predictions sync failed: ${text || res.status}`, 502, 'PROVIDER_ERROR');
  }
  return res.json();
}

/**
 * Sync prediction history from official Replicate API into PostgreSQL.
 * No mock rows — only API results.
 */
async function syncReplicatePredictions({ maxPages = 3 } = {}) {
  let url = PREDICTIONS_URL;
  let pages = 0;
  let upserted = 0;
  const statuses = { succeeded: 0, failed: 0, canceled: 0, processing: 0, starting: 0, other: 0 };

  while (url && pages < maxPages) {
    const page = await fetchPredictionsPage(url);
    const results = page.results || [];
    for (const p of results) {
      const status = String(p.status || 'other');
      if (statuses[status] != null) statuses[status] += 1;
      else statuses.other += 1;

      await prisma.providerPredictionSync.upsert({
        where: {
          provider_externalId: { provider: 'replicate', externalId: p.id },
        },
        create: {
          provider: 'replicate',
          externalId: p.id,
          model: p.model || null,
          status,
          source: p.source || null,
          predictTimeSec: p.metrics?.predict_time ?? null,
          error: p.error ? String(p.error) : null,
          createdAtRemote: p.created_at ? new Date(p.created_at) : null,
          completedAtRemote: p.completed_at ? new Date(p.completed_at) : null,
          rawMetrics: p.metrics || undefined,
          syncedAt: new Date(),
        },
        update: {
          model: p.model || null,
          status,
          source: p.source || null,
          predictTimeSec: p.metrics?.predict_time ?? null,
          error: p.error ? String(p.error) : null,
          createdAtRemote: p.created_at ? new Date(p.created_at) : null,
          completedAtRemote: p.completed_at ? new Date(p.completed_at) : null,
          rawMetrics: p.metrics || undefined,
          syncedAt: new Date(),
        },
      });
      upserted += 1;
    }
    url = page.next || null;
    pages += 1;
  }

  return { pages, upserted, statuses };
}

async function getSyncedPredictionStats() {
  const rows = await prisma.providerPredictionSync.groupBy({
    by: ['status'],
    where: { provider: 'replicate' },
    _count: { _all: true },
  });
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  const total = rows.reduce((s, r) => s + r._count._all, 0);
  return {
    total,
    succeeded: byStatus.succeeded || 0,
    failed: byStatus.failed || 0,
    canceled: byStatus.canceled || 0,
    pending:
      (byStatus.starting || 0) +
      (byStatus.processing || 0) +
      (byStatus.queued || 0),
    byStatus,
  };
}

module.exports = {
  verifyReplicateAccount,
  syncReplicatePredictions,
  getSyncedPredictionStats,
};
