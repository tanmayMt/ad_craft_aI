'use strict';

const express = require('express');
const { asyncHandler } = require('../utils/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const admin = require('../controllers/admin.controller');

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/settings', asyncHandler(admin.getSettings));
router.patch('/settings', asyncHandler(admin.patchSettings));

module.exports = router;
