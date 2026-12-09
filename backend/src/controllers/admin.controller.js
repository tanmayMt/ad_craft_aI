'use strict';

const { z } = require('zod');
const { ok } = require('../utils/response');
const {
  getPublicSettings,
  updateSettings,
  setUserDailyLimits,
} = require('../services/settings.service');
const {
  getDashboard,
  syncAndDashboard,
  listUsersForAdmin,
} = require('../services/adminAnalytics.service');
const {
  getProviderDashboard,
  updateRouting,
  upsertModel,
  setModelEnabled,
  removeModel,
  testProviderConnection,
  listModels,
} = require('../services/providerConfig.service');
const {
  getCredentialStatus,
  testCandidateCredential,
  updateCredential,
  restoreEnvironmentDefault,
  removeDatabaseCredential,
} = require('../services/credentials.service');
const {
  getApiKeysDashboard,
  createApiKey,
  updateApiKey,
  setKeyEnabled,
  activateApiKey,
  deleteApiKey,
  testApiKey,
  revealApiKey,
} = require('../services/apiKeys.service');
const { listAllJobsForAdmin } = require('../services/generation.service');

const updateSchema = z
  .object({
    dailyImageLimit: z.number().int().min(0).max(100000).optional(),
    dailyVideoLimit: z.number().int().min(0).max(100000).optional(),
    monthlyImageLimit: z.number().int().min(0).max(1000000).optional(),
    monthlyVideoLimit: z.number().int().min(0).max(1000000).optional(),
    maxConcurrentPerUser: z.number().int().min(1).max(100).optional(),
    globalDailyImageLimit: z.number().int().min(0).max(1000000).optional(),
    globalDailyVideoLimit: z.number().int().min(0).max(1000000).optional(),
    imageGenerationEnabled: z.boolean().optional(),
    videoGenerationEnabled: z.boolean().optional(),
    generationsPaused: z.boolean().optional(),
    pauseReason: z.string().max(2000).nullable().optional(),
    acknowledgeCreditAlert: z.boolean().optional(),
    usageTimezone: z.string().min(1).max(64).optional(),
  })
  .strict();

const userLimitsSchema = z.object({
  dailyImageLimitOverride: z.union([z.number().int().min(0), z.null()]).optional(),
  dailyVideoLimitOverride: z.union([z.number().int().min(0), z.null()]).optional(),
});

const routingSchema = z
  .object({
    imageProvider: z.enum(['replicate', 'fal']).optional(),
    videoProvider: z.enum(['replicate', 'fal']).optional(),
    activeImageModelId: z.string().min(3).max(200).optional(),
    activeVideoModelId: z.string().min(3).max(200).optional(),
    paidGenerationAuthorized: z.boolean().optional(),
    /** @deprecated accepted and mapped to paidGenerationAuthorized */
    replicatePaidAuthorized: z.boolean().optional(),
    falPaidAuthorized: z.boolean().optional(),
  })
  .strict();

const credentialUpdateSchema = z.object({
  value: z.string().min(8).max(500),
});

const credentialTestSchema = z.object({
  value: z.string().min(8).max(500).optional(),
});

const modelSchema = z.object({
  provider: z.enum(['replicate', 'fal']),
  modelId: z.string().min(3).max(200),
  displayName: z.string().min(1).max(200).optional(),
  kind: z.enum(['image', 'video']),
  enabled: z.boolean().optional(),
  docsUrl: z.string().url().nullable().optional(),
  capabilities: z.record(z.any()).optional(),
  pricing: z.record(z.any()).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

async function getSettings(_req, res) {
  const settings = await getPublicSettings();
  return ok(res, { settings });
}

async function patchSettings(req, res) {
  const body = updateSchema.parse(req.body);
  const settings = await updateSettings(body, req.user.id);
  return ok(res, { settings });
}

async function dashboard(_req, res) {
  const data = await getDashboard();
  return ok(res, data);
}

async function syncProvider(_req, res) {
  const data = await syncAndDashboard();
  return ok(res, data);
}

async function listUsers(_req, res) {
  const users = await listUsersForAdmin();
  return ok(res, { users });
}

async function patchUserLimits(req, res) {
  const body = userLimitsSchema.parse(req.body);
  const user = await setUserDailyLimits(req.params.userId, body);
  return ok(res, { user });
}

async function providersDashboard(_req, res) {
  const data = await getProviderDashboard();
  return ok(res, data);
}

async function patchProviderRouting(req, res) {
  const body = routingSchema.parse(req.body);
  const data = await updateRouting(body, req.user.id);
  return ok(res, data);
}

async function getModels(req, res) {
  const models = await listModels({
    provider: req.query.provider,
    kind: req.query.kind,
  });
  return ok(res, { models });
}

async function putModel(req, res) {
  const body = modelSchema.parse(req.body);
  const model = await upsertModel(body, req.user.id);
  return ok(res, { model }, 201);
}

async function patchModelEnabled(req, res) {
  const body = z.object({ enabled: z.boolean() }).parse(req.body);
  const model = await setModelEnabled(req.params.id, body.enabled, req.user.id);
  return ok(res, { model });
}

async function deleteModel(req, res) {
  const result = await removeModel(req.params.id, req.user.id);
  return ok(res, result);
}

async function testConnection(req, res) {
  const provider = req.params.provider;
  const body = credentialTestSchema.parse(req.body || {});
  // If a candidate value is provided, validate it without saving
  if (body.value) {
    const result = await testCandidateCredential(provider, body.value);
    return ok(res, { result });
  }
  const result = await testProviderConnection(provider);
  return ok(res, { result });
}

async function credentialsStatus(_req, res) {
  return ok(res, { credentials: getCredentialStatus() });
}

async function putCredential(req, res) {
  const body = credentialUpdateSchema.parse(req.body);
  const result = await updateCredential(req.params.provider, body.value, req.user.id);
  return ok(res, { credential: result, credentials: getCredentialStatus() });
}

async function restoreCredentialEnv(req, res) {
  const result = await restoreEnvironmentDefault(req.params.provider, req.user.id);
  return ok(res, { credential: result, credentials: getCredentialStatus() });
}

async function deleteCredential(req, res) {
  const credentials = await removeDatabaseCredential(req.params.provider, req.user.id);
  return ok(res, { credentials });
}

const apiKeyCreateSchema = z.object({
  provider: z.enum(['replicate', 'fal']),
  name: z.string().min(1).max(80),
  value: z.string().min(8).max(500),
});

const apiKeyUpdateSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    value: z.string().min(8).max(500).optional(),
  })
  .refine((b) => b.name != null || b.value != null, { message: 'name or value required' });

const revealSchema = z.object({
  password: z.string().min(1).max(128),
});

async function apiKeysDashboard(_req, res) {
  const data = await getApiKeysDashboard();
  return ok(res, data);
}

async function postApiKey(req, res) {
  const body = apiKeyCreateSchema.parse(req.body);
  const key = await createApiKey(body, req.user.id);
  const dashboard = await getApiKeysDashboard();
  return ok(res, { key, ...dashboard }, 201);
}

async function patchApiKey(req, res) {
  const body = apiKeyUpdateSchema.parse(req.body);
  const key = await updateApiKey(req.params.id, body, req.user.id);
  const dashboard = await getApiKeysDashboard();
  return ok(res, { key, ...dashboard });
}

async function enableApiKey(req, res) {
  const key = await setKeyEnabled(req.params.id, true, req.user.id);
  return ok(res, { key });
}

async function disableApiKey(req, res) {
  const key = await setKeyEnabled(req.params.id, false, req.user.id);
  return ok(res, { key });
}

async function activateKey(req, res) {
  const key = await activateApiKey(req.params.id, req.user.id);
  const dashboard = await getApiKeysDashboard();
  return ok(res, { key, ...dashboard });
}

async function removeApiKey(req, res) {
  const result = await deleteApiKey(req.params.id, req.user.id);
  const dashboard = await getApiKeysDashboard();
  return ok(res, { ...result, ...dashboard });
}

async function testStoredApiKey(req, res) {
  const result = await testApiKey(req.params.id, req.user.id);
  return ok(res, { result });
}

async function revealStoredApiKey(req, res) {
  const body = revealSchema.parse(req.body);
  const revealed = await revealApiKey(req.params.id, body.password, req.user.id);
  return ok(res, { revealed });
}

async function listGenerations(req, res) {
  const typeRaw = req.query.type ? String(req.query.type) : undefined;
  const status = req.query.status ? String(req.query.status) : undefined;
  const userId = req.query.userId ? String(req.query.userId) : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 40;
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  const type = ['image', 'video'].includes(typeRaw) ? typeRaw : undefined;

  const result = await listAllJobsForAdmin({
    type,
    status,
    userId,
    limit,
    offset,
  });
  return ok(res, result);
}

module.exports = {
  getSettings,
  patchSettings,
  dashboard,
  syncProvider,
  listUsers,
  patchUserLimits,
  providersDashboard,
  patchProviderRouting,
  getModels,
  putModel,
  patchModelEnabled,
  deleteModel,
  testConnection,
  credentialsStatus,
  putCredential,
  restoreCredentialEnv,
  deleteCredential,
  apiKeysDashboard,
  postApiKey,
  patchApiKey,
  enableApiKey,
  disableApiKey,
  activateKey,
  removeApiKey,
  testStoredApiKey,
  revealStoredApiKey,
  listGenerations,
};
