'use strict';

/**
 * Multi-key API credential management for Replicate and fal.ai.
 * - Multiple named keys per provider, encrypted at rest
 * - Manual active-key selection only (never auto-rotate)
 * - Reveal requires Admin password re-auth
 * - Existing jobs keep prior credentials via credentialEpoch
 */

const bcrypt = require('bcryptjs');
const { prisma } = require('../config/db');
const { runtime, applySettingsRow, syncRuntimeFromResolved } = require('../config/runtime');
const {
  maskSecret,
  envCredential,
  setResolvedCredential,
  resolveActiveCredential,
} = require('../config/configResolver');
const { clearProviderCache } = require('../providers/factory');
const { AppError } = require('../utils/AppError');
const { encryptSecret, decryptSecret } = require('../utils/secretCrypto');
const { ensureSettings } = require('./settings.service');
const { testCandidateCredential } = require('./credentials.service');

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

function rememberPrevious(provider, previousPlain) {
  if (!runtime.credentialEpoch) runtime.credentialEpoch = {};
  const cur =
    resolveActiveCredential(provider).token;
  runtime.credentialEpoch[provider] = {
    previous: previousPlain || null,
    current: cur || null,
    updatedAt: new Date(),
  };
}

function assertProvider(provider) {
  const name = String(provider || '').toLowerCase();
  if (!['replicate', 'fal', 'gemini', 'runware'].includes(name)) {
    throw new AppError('provider must be replicate, fal, gemini, or runware', 400, 'VALIDATION_ERROR');
  }
  return name;
}

function hintFromPlain(plain) {
  const s = String(plain || '');
  return s.length >= 4 ? s.slice(-4) : s;
}

function publicKeyRow(row) {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    masked: row.keyHint ? `••••${row.keyHint}` : '••••',
    enabled: row.enabled,
    isActive: row.isActive,
    lastUsedAt: row.lastUsedAt,
    lastTestedAt: row.lastTestedAt,
    lastTestOk: row.lastTestOk,
    lastTestMessage: row.lastTestMessage,
    balance: {
      display: row.lastBalanceDisplay || 'Unavailable via API',
      note: row.lastBalanceNote || null,
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Apply active ProviderApiKey tokens into resolver/runtime.
 * Falls back to legacy AppSettings fields, then environment.
 * Never silently switches to another stored key on failure.
 */
async function syncActiveKeysToRuntime() {
  await ensureSettings();
  const settings = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  applySettingsRow(settings);

  const activeKeys = await prisma.providerApiKey.findMany({
    where: { isActive: true, enabled: true },
  });

  for (const provider of ['replicate', 'fal', 'gemini', 'runware']) {
    const key = activeKeys.find((k) => k.provider === provider);
    if (key) {
      try {
        const plain = decryptSecret(key.encryptedKey);
        setResolvedCredential(provider, {
          token: plain,
          source: 'admin',
          activeKeyId: key.id,
          activeKeyName: key.name,
        });
      } catch (err) {
        setResolvedCredential(provider, {
          token: '',
          source: 'admin',
          activeKeyId: key.id,
          activeKeyName: key.name,
          decryptError: err.message,
        });
      }
    } else {
      // Keep whatever applySettingsRow resolved from legacy AppSettings / env
      const token = resolveActiveCredential(provider).token;
      const source = resolveActiveCredential(provider).source;
      setResolvedCredential(provider, {
          token: token || '',
          source: source || (token ? 'environment' : 'none'),
          activeKeyId: null,
          activeKeyName: null,
      });
    }
  }

  syncRuntimeFromResolved();
  clearProviderCache();
  return {
    replicate: {
      activeKeyId: runtime.activeReplicateKeyId || null,
      masked: maskSecret(runtime.replicateApiToken),
    },
    fal: {
      activeKeyId: runtime.activeFalKeyId || null,
      masked: maskSecret(runtime.falApiKey),
    },
  };
}

/**
 * One-time: migrate legacy AppSettings single credentials into ProviderApiKey rows.
 */
async function migrateLegacyCredentialsToApiKeys() {
  await ensureSettings();
  const settings = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });
  if (!settings) return { migrated: [] };

  const migrated = [];
  for (const provider of ['replicate', 'fal']) {
    const existing = await prisma.providerApiKey.count({ where: { provider } });
    if (existing > 0) continue;

    const stored =
      provider === 'replicate' ? settings.replicateApiToken : settings.falApiKey;
    if (!stored || !String(stored).trim()) continue;

    let plain = '';
    try {
      plain = decryptSecret(stored);
    } catch {
      plain = String(stored);
    }
    if (!plain || plain.includes('•')) continue;

    await prisma.providerApiKey.create({
      data: {
        provider,
        name: 'Primary',
        encryptedKey: encryptSecret(plain),
        keyHint: hintFromPlain(plain),
        enabled: true,
        isActive: true,
      },
    });
    migrated.push(provider);
  }

  if (migrated.length) await syncActiveKeysToRuntime();
  return { migrated };
}

async function listApiKeys(providerFilter = null) {
  const where = {};
  if (providerFilter) where.provider = assertProvider(providerFilter);
  const rows = await prisma.providerApiKey.findMany({
    where,
    orderBy: [{ provider: 'asc' }, { isActive: 'desc' }, { createdAt: 'desc' }],
  });
  return rows.map(publicKeyRow);
}

async function getApiKeysDashboard() {
  await migrateLegacyCredentialsToApiKeys();
  await syncActiveKeysToRuntime();
  const keys = await listApiKeys();
  const byProvider = {
    replicate: keys.filter((k) => k.provider === 'replicate'),
    fal: keys.filter((k) => k.provider === 'fal'),
    gemini: keys.filter((k) => k.provider === 'gemini'),
    runware: keys.filter((k) => k.provider === 'runware'),
  };
  return {
    keys: byProvider,
    active: {
      replicate: byProvider.replicate.find((k) => k.isActive) || null,
      fal: byProvider.fal.find((k) => k.isActive) || null,
      gemini: byProvider.gemini.find((k) => k.isActive) || null,
      runware: byProvider.runware.find((k) => k.isActive) || null,
    },
    neverAutoRotate: true,
    note: 'Keys are encrypted at rest. Full values require Admin re-authentication. Changing the active key does not alter existing jobs.',
  };
}

async function createApiKey({ provider, name, value }, adminUserId) {
  const prov = assertProvider(provider);
  const label = String(name || '').trim() || 'Untitled key';
  const plain = String(value || '').trim();
  if (!plain || plain.includes('•') || plain.length < 8) {
    throw new AppError('Enter a full API key (at least 8 characters).', 400, 'VALIDATION_ERROR');
  }
  if (label.length > 80) {
    throw new AppError('Name must be 80 characters or fewer.', 400, 'VALIDATION_ERROR');
  }

  const test = await testCandidateCredential(prov, plain);
  if (!test.ok) {
    await writeAudit(adminUserId, 'api_key.test_failed', {
      provider: prov,
      error: test.error || 'validation failed',
    });
    throw new AppError(
      test.error || 'Connection test failed. Key was not saved.',
      400,
      'CREDENTIAL_VALIDATION_FAILED'
    );
  }

  const count = await prisma.providerApiKey.count({ where: { provider: prov } });
  const makeActive = count === 0;

  const previousPlain = makeActive ? resolveActiveCredential(prov).token : null;

  const row = await prisma.providerApiKey.create({
    data: {
      provider: prov,
      name: label,
      encryptedKey: encryptSecret(plain),
      keyHint: hintFromPlain(plain),
      enabled: true,
      isActive: makeActive,
      lastTestedAt: new Date(),
      lastTestOk: true,
      lastTestMessage: test.account?.username
        ? `Connected (@${test.account.username})`
        : 'Connected',
      lastBalanceDisplay: test.credits?.display || 'Unavailable via API',
      lastBalanceNote: test.credits?.note || null,
      createdByUserId: adminUserId || null,
    },
  });

  if (makeActive) {
    await mirrorActiveToSettings(prov, row.encryptedKey, adminUserId);
    await syncActiveKeysToRuntime();
    if (previousPlain) rememberPrevious(prov, previousPlain);
  }

  await writeAudit(adminUserId, 'api_key.create', {
    provider: prov,
    keyId: row.id,
    name: label,
    masked: maskSecret(plain),
    isActive: makeActive,
    autoRotate: false,
  });

  return publicKeyRow(row);
}

async function mirrorActiveToSettings(provider, encryptedKey, adminUserId) {
  if (provider !== 'replicate' && provider !== 'fal') return;
  const field = provider === 'replicate' ? 'replicateApiToken' : 'falApiKey';
  await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: {
      [field]: encryptedKey,
      updatedByUserId: adminUserId || null,
    },
  });
}

async function updateApiKey(id, patch, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');

  const data = {};
  if (patch.name != null) {
    const label = String(patch.name).trim();
    if (!label || label.length > 80) {
      throw new AppError('Name is required (max 80 characters).', 400, 'VALIDATION_ERROR');
    }
    data.name = label;
  }

  if (patch.value != null && String(patch.value).trim()) {
    const plain = String(patch.value).trim();
    if (plain.includes('•') || plain.length < 8) {
      throw new AppError('Enter a full API key to replace the secret.', 400, 'VALIDATION_ERROR');
    }
    const test = await testCandidateCredential(row.provider, plain);
    if (!test.ok) {
      throw new AppError(
        test.error || 'Connection test failed. Key was not updated.',
        400,
        'CREDENTIAL_VALIDATION_FAILED'
      );
    }
    data.encryptedKey = encryptSecret(plain);
    data.keyHint = hintFromPlain(plain);
    data.lastTestedAt = new Date();
    data.lastTestOk = true;
    data.lastTestMessage = test.account?.username
      ? `Connected (@${test.account.username})`
      : 'Connected';
    data.lastBalanceDisplay = test.credits?.display || 'Unavailable via API';
    data.lastBalanceNote = test.credits?.note || null;
  }

  if (!Object.keys(data).length) {
    throw new AppError('Nothing to update.', 400, 'VALIDATION_ERROR');
  }

  const previousPlain = row.isActive ? resolveActiveCredential(row.provider).token : null;

  const updated = await prisma.providerApiKey.update({ where: { id }, data });

  if (row.isActive && data.encryptedKey) {
    await mirrorActiveToSettings(row.provider, updated.encryptedKey, adminUserId);
    await syncActiveKeysToRuntime();
    if (previousPlain) rememberPrevious(row.provider, previousPlain);
  }

  await writeAudit(adminUserId, 'api_key.update', {
    provider: row.provider,
    keyId: id,
    name: updated.name,
    secretRotated: Boolean(data.encryptedKey),
    masked: data.keyHint ? `••••${data.keyHint}` : undefined,
  });

  return publicKeyRow(updated);
}

async function setKeyEnabled(id, enabled, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');

  if (!enabled && row.isActive) {
    throw new AppError(
      'Disable is not allowed on the active key. Select another active key first.',
      400,
      'ACTIVE_KEY_LOCKED'
    );
  }

  const updated = await prisma.providerApiKey.update({
    where: { id },
    data: { enabled: Boolean(enabled) },
  });

  await writeAudit(adminUserId, enabled ? 'api_key.enable' : 'api_key.disable', {
    provider: row.provider,
    keyId: id,
    name: row.name,
  });

  return publicKeyRow(updated);
}

async function activateApiKey(id, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');
  if (!row.enabled) {
    throw new AppError('Enable the key before making it active.', 400, 'KEY_DISABLED');
  }

  const previousPlain = resolveActiveCredential(row.provider).token;

  await prisma.$transaction([
    prisma.providerApiKey.updateMany({
      where: { provider: row.provider, isActive: true },
      data: { isActive: false },
    }),
    prisma.providerApiKey.update({
      where: { id },
      data: { isActive: true },
    }),
  ]);

  await mirrorActiveToSettings(row.provider, row.encryptedKey, adminUserId);
  await syncActiveKeysToRuntime();
  rememberPrevious(row.provider, previousPlain);

  await writeAudit(adminUserId, 'api_key.activate', {
    provider: row.provider,
    keyId: id,
    name: row.name,
    autoRotate: false,
    existingJobsUnchanged: true,
  });

  const updated = await prisma.providerApiKey.findUnique({ where: { id } });
  return publicKeyRow(updated);
}

async function deleteApiKey(id, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');

  if (row.isActive) {
    const others = await prisma.providerApiKey.count({
      where: { provider: row.provider, id: { not: id }, enabled: true },
    });
    if (others > 0) {
      throw new AppError(
        'Select another active key before deleting this one.',
        400,
        'ACTIVE_KEY_LOCKED'
      );
    }
  }

  const previousPlain = row.isActive ? resolveActiveCredential(row.provider).token : null;

  await prisma.providerApiKey.delete({ where: { id } });

  if (row.isActive) {
    if (row.provider === 'replicate' || row.provider === 'fal') {
      const field = row.provider === 'replicate' ? 'replicateApiToken' : 'falApiKey';
      await prisma.appSettings.update({
        where: { id: SETTINGS_ID },
        data: {
          [field]: null,
          updatedByUserId: adminUserId || null,
        },
      });
    }
    await syncActiveKeysToRuntime();
    if (previousPlain) rememberPrevious(row.provider, previousPlain);
  }

  await writeAudit(adminUserId, 'api_key.delete', {
    provider: row.provider,
    keyId: id,
    name: row.name,
    masked: row.keyHint ? `••••${row.keyHint}` : undefined,
  });

  return { deleted: true, id };
}

async function testApiKey(id, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');

  let plain;
  try {
    plain = decryptSecret(row.encryptedKey);
  } catch (err) {
    throw new AppError('Could not decrypt API key.', 500, 'DECRYPT_FAILED');
  }

  const result = await testCandidateCredential(row.provider, plain);
  // Enrich fal with billing when possible
  let balanceDisplay = result.credits?.display || 'Unavailable via API';
  let balanceNote = result.credits?.note || null;
  if (row.provider === 'fal' && result.ok) {
    try {
      const res = await fetch('https://api.fal.ai/v1/account/billing?expand=credits', {
        headers: { Authorization: `Key ${plain}` },
      });
      if (res.ok) {
        const body = await res.json();
        const prepaid =
          body?.credits?.current_balance != null
            ? Number(body.credits.current_balance)
            : null;
        const currency = body?.credits?.currency || 'USD';
        if (prepaid != null && Number.isFinite(prepaid)) {
          balanceDisplay = `Prepaid ${currency} ${prepaid.toFixed(2)}`;
          balanceNote = 'Official fal.ai billing balance (prepaid).';
        }
      }
    } catch {
      /* keep defaults */
    }
  }

  const updated = await prisma.providerApiKey.update({
    where: { id },
    data: {
      lastTestedAt: new Date(),
      lastTestOk: Boolean(result.ok),
      lastTestMessage: result.ok
        ? result.account?.username
          ? `Connected (@${result.account.username})`
          : 'Connected'
        : String(result.error || 'Connection failed').slice(0, 400),
      lastBalanceDisplay: balanceDisplay,
      lastBalanceNote: balanceNote,
    },
  });

  await writeAudit(adminUserId, result.ok ? 'api_key.test_ok' : 'api_key.test_failed', {
    provider: row.provider,
    keyId: id,
    name: row.name,
  });

  return {
    ...publicKeyRow(updated),
    test: {
      ok: result.ok,
      connected: result.connected,
      error: result.error || null,
      account: result.account || null,
      testedAt: updated.lastTestedAt,
      balance: { display: balanceDisplay, note: balanceNote },
    },
  };
}

/**
 * Reveal full key after Admin password confirmation. Never logged.
 */
async function revealApiKey(id, password, adminUserId) {
  const row = await prisma.providerApiKey.findUnique({ where: { id } });
  if (!row) throw new AppError('API key not found', 404, 'NOT_FOUND');

  const admin = await prisma.user.findUnique({ where: { id: adminUserId } });
  const { isAdminRole } = require('./adminAccess.service');
  if (!admin || !isAdminRole(admin.role)) {
    throw new AppError('Admin authentication required.', 403, 'FORBIDDEN');
  }
  const okPw = await bcrypt.compare(String(password || ''), admin.passwordHash);
  if (!okPw) {
    await writeAudit(adminUserId, 'api_key.reveal_denied', {
      provider: row.provider,
      keyId: id,
    });
    throw new AppError('Incorrect password.', 401, 'REAUTH_FAILED');
  }

  let plain;
  try {
    plain = decryptSecret(row.encryptedKey);
  } catch {
    throw new AppError('Could not decrypt API key.', 500, 'DECRYPT_FAILED');
  }

  await writeAudit(adminUserId, 'api_key.reveal', {
    provider: row.provider,
    keyId: id,
    name: row.name,
    // never store plaintext
  });

  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    value: plain,
    revealedAt: new Date().toISOString(),
  };
}

async function touchKeyLastUsed(provider) {
  const name = String(provider || '').toLowerCase();
  const activeId =
    name === 'fal' ? runtime.activeFalKeyId : runtime.activeReplicateKeyId;
  if (!activeId) return;
  try {
    await prisma.providerApiKey.update({
      where: { id: activeId },
      data: { lastUsedAt: new Date() },
    });
  } catch {
    /* ignore */
  }
}

module.exports = {
  getApiKeysDashboard,
  listApiKeys,
  createApiKey,
  updateApiKey,
  setKeyEnabled,
  activateApiKey,
  deleteApiKey,
  testApiKey,
  revealApiKey,
  syncActiveKeysToRuntime,
  migrateLegacyCredentialsToApiKeys,
  touchKeyLastUsed,
  publicKeyRow,
};
