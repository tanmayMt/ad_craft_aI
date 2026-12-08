'use strict';

const express = require('express');
const { asyncHandler } = require('../utils/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const admin = require('../controllers/admin.controller');

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/settings', asyncHandler(admin.getSettings));
router.patch('/settings', asyncHandler(admin.patchSettings));
router.get('/usage-dashboard', asyncHandler(admin.dashboard));
router.post('/usage-dashboard/sync', asyncHandler(admin.syncProvider));
router.get('/users', asyncHandler(admin.listUsers));
router.patch('/users/:userId/limits', asyncHandler(admin.patchUserLimits));

// AI Provider & Model Configuration
router.get('/providers', asyncHandler(admin.providersDashboard));
router.patch('/providers/routing', asyncHandler(admin.patchProviderRouting));
router.post('/providers/:provider/test', asyncHandler(admin.testConnection));
router.get('/models', asyncHandler(admin.getModels));
router.put('/models', asyncHandler(admin.putModel));
router.patch('/models/:id/enabled', asyncHandler(admin.patchModelEnabled));
router.delete('/models/:id', asyncHandler(admin.deleteModel));

module.exports = router;
