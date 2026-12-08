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
    replicateApiToken: z.union([z.string().min(1), z.null()]).optional(),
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
    replicatePaidAuthorized: z.boolean().optional(),
    falPaidAuthorized: z.boolean().optional(),
    replicateApiToken: z.union([z.string(), z.null()]).optional(),
    falApiKey: z.union([z.string(), z.null()]).optional(),
  })
  .strict();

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
  const result = await testProviderConnection(provider);
  return ok(res, { result });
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
};
