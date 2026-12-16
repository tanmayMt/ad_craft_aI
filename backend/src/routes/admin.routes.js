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
router.get('/generations', asyncHandler(admin.listGenerations));

// AI Provider & Model Configuration
router.get('/providers', asyncHandler(admin.providersDashboard));
router.patch('/providers/routing', asyncHandler(admin.patchProviderRouting));
router.post('/providers/:provider/test', asyncHandler(admin.testConnection));
router.get('/models', asyncHandler(admin.getModels));
router.put('/models', asyncHandler(admin.putModel));
router.patch('/models/:id/enabled', asyncHandler(admin.patchModelEnabled));
router.delete('/models/:id', asyncHandler(admin.deleteModel));

// Encrypted API credentials (Admin only — never returns full secrets)
router.get('/credentials', asyncHandler(admin.credentialsStatus));
router.put('/credentials/:provider', asyncHandler(admin.putCredential));
router.post('/credentials/:provider/restore-env', asyncHandler(admin.restoreCredentialEnv));
router.delete('/credentials/:provider', asyncHandler(admin.deleteCredential));

// Multi-key API key management (Admin only)
router.get('/api-keys', asyncHandler(admin.apiKeysDashboard));
router.post('/api-keys', asyncHandler(admin.postApiKey));
router.patch('/api-keys/:id', asyncHandler(admin.patchApiKey));
router.post('/api-keys/:id/enable', asyncHandler(admin.enableApiKey));
router.post('/api-keys/:id/disable', asyncHandler(admin.disableApiKey));
router.post('/api-keys/:id/activate', asyncHandler(admin.activateKey));
router.post('/api-keys/:id/test', asyncHandler(admin.testStoredApiKey));
router.post('/api-keys/:id/reveal', asyncHandler(admin.revealStoredApiKey));
router.delete('/api-keys/:id', asyncHandler(admin.removeApiKey));

module.exports = router;
