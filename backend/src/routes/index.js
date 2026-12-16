'use strict';

const express = require('express');
const authRoutes = require('./auth.routes');
const generationRoutes = require('./generation.routes');
const adminRoutes = require('./admin.routes');
const platformRoutes = require('./platform.routes');
const { env } = require('../config/env');
const { runtime } = require('../config/runtime');
const { ok } = require('../utils/response');

const router = express.Router();

router.get('/health', (_req, res) =>
  ok(res, {
    status: 'ok',
    provider: runtime.imageProvider || env.aiProvider,
    imageProvider: runtime.imageProvider,
    videoProvider: runtime.videoProvider,
    usageTimezone: runtime.usageTimezone,
    time: new Date().toISOString(),
  })
);

router.use('/auth', authRoutes);
router.use('/generations', generationRoutes);
router.use('/admin', adminRoutes);
router.use('/', platformRoutes);

module.exports = router;
