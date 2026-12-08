'use strict';

const { z } = require('zod');
const { ok } = require('../utils/response');
const {
  getPublicSettings,
  updateSettings,
} = require('../services/settings.service');

const updateSchema = z
  .object({
    dailyImageLimit: z.number().int().min(0).max(100000).optional(),
    dailyVideoLimit: z.number().int().min(0).max(100000).optional(),
    monthlyImageLimit: z.number().int().min(0).max(1000000).optional(),
    monthlyVideoLimit: z.number().int().min(0).max(1000000).optional(),
    maxConcurrentPerUser: z.number().int().min(1).max(100).optional(),
    usageTimezone: z.string().min(1).max(64).optional(),
    // null clears DB override; string replaces token (kept backend-only)
    replicateApiToken: z.union([z.string().min(1), z.null()]).optional(),
  })
  .strict();

async function getSettings(_req, res) {
  const settings = await getPublicSettings();
  return ok(res, { settings });
}

async function patchSettings(req, res) {
  const body = updateSchema.parse(req.body);
  const settings = await updateSettings(body, req.user.id);
  return ok(res, { settings });
}

module.exports = { getSettings, patchSettings };
