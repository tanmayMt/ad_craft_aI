'use strict';

const { prisma } = require('../config/db');
const { runtime, applySettingsRow } = require('../config/runtime');
const {
  publicCredentialStatus,
  resolveActiveCredential,
  envCredential,
  maskSecret,
  isEncrypted,
} = require('../config/configResolver');
const { clearProviderCache } = require('../providers/factory');
const { AppError } = require('../utils/AppError');
const { encryptSecret, decryptSecret } = require('../utils/secretCrypto');
const { ensureSettings } = require('./settings.service');

const SETTINGS_ID = 'default';

async function writeAudit(adminUserId, action, details) {
  return prisma.providerConfigAudit.create({
    data: {
      adminUserId: adminUserId || null,
      action,
      details: details || {},
    },
  });
}

/**
 * In-memory previous credentials so in-flight jobs can keep polling
 * after an admin rotates keys (same-provider sticky jobs).
 * Never sent to the frontend.
 */
function rememberPrevious(provider, previousPlain) {
  if (!runtime.credentialEpoch) runtime.credentialEpoch = {};
  const cur =
    provider === 'replicate' ? runtime.replicateApiToken : runtime.falApiKey;
  runtime.credentialEpoch[provider] = {
    previous: previousPlain || null,
    current: cur || null,
    updatedAt: new Date(),
  };
}

function fieldFor(provider) {
  return provider === 'replicate' ? 'replicateApiToken' : 'falApiKey';
}

function envPlainFor(provider) {
  return envCredential(provider);
}

/**
 * Public credential status for Admin UI — masked only.
 * source: admin | environment | none (labels via sourceLabel).
 */
function getCredentialStatus() {
  return publicCredentialStatus();
}

/**
 * Test a candidate credential without saving. Does not touch runtime/DB.
 */
async function testCandidateCredential(provider, candidate) {
  const name = String(provider || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(name)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  const token = String(candidate || '').trim();
  if (!token || token.includes('•')) {
    throw new AppError(
      'Provide a full API credential to test (masked values rejected).',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (name === 'replicate') {
    const res = await fetch('https://api.replicate.com/v1/account', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }
    if (!res.ok) {
      return {
        provider: name,
        ok: false,
        connected: false,
        httpStatus: res.status,
        error: String(body.detail || body.error || text || `HTTP ${res.status}`).slice(0, 400),
        testedAt: new Date().toISOString(),
        saved: false,
      };
    }
    return {
      provider: name,
      ok: true,
      connected: true,
      httpStatus: res.status,
      account: {
        type: body.type || null,
        username: body.username || null,
        name: body.name || null,
      },
      credits: {
        display: 'Unavailable via API',
        note: 'Replicate Account API does not expose remaining credits.',
      },
      testedAt: new Date().toISOString(),
      saved: false,
      note: 'Validation only — credential was not saved.',
    };
  }

  if (name === 'gemini') {
    try {
      const { GeminiProvider } = require('../providers/gemini.provider');
      const gemini = new GeminiProvider(token);
      const models = await gemini.listModels();
      return {
        provider: name,
        ok: true,
        connected: true,
        httpStatus: 200,
        modelCount: models.length,
        credits: {
          display: 'Unavailable via API',
          note: 'Gemini model listing does not expose remaining free-tier quota. Unknown billing is not treated as free.',
        },
        testedAt: new Date().toISOString(),
        saved: false,
        note: 'Listed models only. No generation was run. Credential was not saved.',
      };
    } catch (err) {
      return {
        provider: name,
        ok: false,
        connected: false,
        error: String(err.message || err).slice(0, 400),
        testedAt: new Date().toISOString(),
        saved: false,
      };
    }
  }

  if (name === 'runware') {
    try {
      const { runwareRequest } = require('../providers/runware.provider');
      await runwareRequest(token, [{ taskType: 'authentication', apiKey: token }]);
      return {
        provider: name,
        ok: true,
        connected: true,
        httpStatus: 200,
        credits: {
          display: 'Unavailable via API',
          note: 'Runware authentication does not invent a remaining balance.',
        },
        testedAt: new Date().toISOString(),
        saved: false,
        note: 'Authenticated successfully. No generation was run. Credential was not saved.',
      };
    } catch (err) {
      return {
        provider: name,
        ok: false,
        connected: false,
        error: String(err.message || err).slice(0, 400),
        testedAt: new Date().toISOString(),
        saved: false,
      };
    }
  }

  // fal
  try {
    const res = await fetch('https://api.fal.ai/v1/models', {
      headers: { Authorization: `Key ${token}` },
    });
    const text = await res.text();
    if (!res.ok) {
      return {
        provider: name,
        ok: false,
        connected: false,
        httpStatus: res.status,
        error: text.slice(0, 400) || `HTTP ${res.status}`,
        testedAt: new Date().toISOString(),
        saved: false,
      };
    }
    return {
      provider: name,
      ok: true,
      connected: true,
      httpStatus: res.status,
      testedAt: new Date().toISOString(),
      saved: false,
      note: 'Authenticated successfully. No generation was run. Credential was not saved.',
    };
  } catch (err) {
    return {
      provider: name,
      ok: false,
      connected: false,
      error: err.message,
      testedAt: new Date().toISOString(),
      saved: false,
    };
  }
}

/**
 * Save credential after successful validation. Keeps previous runtime token for in-flight jobs.
 * Does NOT enable paid usage or rotate accounts.
 */
async function updateCredential(provider, rawValue, adminUserId, { skipTest = false } = {}) {
  const name = String(provider || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(name)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  const plain = String(rawValue || '').trim();
  if (!plain || plain.includes('•')) {
    throw new AppError(
      'Paste a full API credential (masked values rejected).',
      400,
      'VALIDATION_ERROR'
    );
  }

  const previousPlain =
    name === 'replicate' ? runtime.replicateApiToken : runtime.falApiKey;

  if (!skipTest) {
    const test = await testCandidateCredential(name, plain);
    if (!test.ok) {
      // Keep previous working credentials — do not write DB
      await writeAudit(adminUserId, 'credentials.test_failed', {
        provider: name,
        error: test.error || 'validation failed',
        // never log the key
      });
      throw new AppError(
        test.error || `${name} credential validation failed. Previous credentials were kept.`,
        400,
        'CREDENTIAL_VALIDATION_FAILED'
      );
    }
  }

  await ensureSettings();
  const field = fieldFor(name);
  const encrypted = encryptSecret(plain);

  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      [field]: encrypted,
      updatedByUserId: adminUserId || null,
    },
  });

  applySettingsRow(updated);
  rememberPrevious(name, previousPlain);
  clearProviderCache();

  await writeAudit(adminUserId, 'credentials.update', {
    provider: name,
    source: 'admin',
    sourceLabel: 'Admin Configuration',
    masked: maskSecret(plain),
    paidUsageUnchanged: true,
    autoRotate: false,
    neverSilentFallback: true,
  });

  return {
    provider: name,
    ...getCredentialStatus()[name === 'replicate' ? 'replicate' : 'fal'],
    appliedImmediately: true,
    previousRetainedForInFlightJobs: Boolean(previousPlain),
  };
}

/**
 * Clear DB credential → fall back to environment. Previous DB value retained in memory briefly.
 */
async function restoreEnvironmentDefault(provider, adminUserId) {
  const name = String(provider || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(name)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  const envPlain = envPlainFor(name);
  if (!envPlain) {
    throw new AppError(
      `No ${name} credential in environment. Set the env var before restoring, or save a new Admin credential.`,
      400,
      'ENV_CREDENTIAL_MISSING'
    );
  }

  const previousPlain =
    name === 'replicate' ? runtime.replicateApiToken : runtime.falApiKey;

  await ensureSettings();
  const field = fieldFor(name);
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      [field]: null,
      updatedByUserId: adminUserId || null,
    },
  });
  applySettingsRow(updated);
  rememberPrevious(name, previousPlain);
  clearProviderCache();

  await writeAudit(adminUserId, 'credentials.restore_env', {
    provider: name,
    source: 'environment',
    sourceLabel: 'Environment Default',
    masked: maskSecret(envPlain),
    paidUsageUnchanged: true,
  });

  return {
    provider: name,
    ...getCredentialStatus()[name === 'replicate' ? 'replicate' : 'fal'],
    appliedImmediately: true,
  };
}

/**
 * Remove Admin-stored credential (same as restore if env exists; otherwise clears to empty).
 */
async function removeDatabaseCredential(provider, adminUserId) {
  const name = String(provider || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(name)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  const previousPlain =
    name === 'replicate' ? runtime.replicateApiToken : runtime.falApiKey;

  await ensureSettings();
  const field = fieldFor(name);
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      [field]: null,
      updatedByUserId: adminUserId || null,
    },
  });
  applySettingsRow(updated);
  rememberPrevious(name, previousPlain);
  clearProviderCache();

  await writeAudit(adminUserId, 'credentials.remove_db', {
    provider: name,
    fallback: envPlainFor(name) ? 'environment' : 'none',
    paidUsageUnchanged: true,
  });

  return getCredentialStatus();
}

/**
 * One-time migrate plaintext DB secrets → AES-GCM (idempotent).
 */
async function migratePlaintextSecretsToEncrypted() {
  const row = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  if (!row) return { migrated: false };
  const data = {};
  if (row.replicateApiToken && !isEncrypted(row.replicateApiToken)) {
    data.replicateApiToken = encryptSecret(row.replicateApiToken);
  }
  if (row.falApiKey && !isEncrypted(row.falApiKey)) {
    data.falApiKey = encryptSecret(row.falApiKey);
  }
  if (!Object.keys(data).length) return { migrated: false };
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data,
  });
  applySettingsRow(updated);
  return { migrated: true, fields: Object.keys(data) };
}

/**
 * Resolve token for a sticky job.
 * Prefer previous credential only when this job started before an explicit Admin rotation.
 * Never switches to a different provider key on credit failure.
 */
function resolveCredentialForJob(provider, job) {
  const name = String(provider || '').toLowerCase();
  const epoch = runtime.credentialEpoch?.[name];
  const current = resolveActiveCredential(name).token;
  if (
    epoch?.previous &&
    job?.createdAt &&
    epoch.updatedAt &&
    new Date(job.createdAt) < new Date(epoch.updatedAt) &&
    job.status &&
    !['succeeded', 'failed', 'canceled'].includes(job.status)
  ) {
    return epoch.previous;
  }
  // Active resolved credential only — no secondary silent env fallback
  return current || '';
}

module.exports = {
  getCredentialStatus,
  testCandidateCredential,
  updateCredential,
  restoreEnvironmentDefault,
  removeDatabaseCredential,
  migratePlaintextSecretsToEncrypted,
  resolveCredentialForJob,
  encryptSecret,
  decryptSecret,
  maskSecret,
};
