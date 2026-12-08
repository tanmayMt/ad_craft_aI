'use strict';

const express = require('express');
const authRoutes = require('./auth.routes');
const generationRoutes = require('./generation.routes');
const { env } = require('../config/env');
const { ok } = require('../utils/response');

const router = express.Router();

router.get('/health', (_req, res) =>
  ok(res, {
    status: 'ok',
    provider: env.aiProvider,
    time: new Date().toISOString(),
  })
);

router.use('/auth', authRoutes);
router.use('/generations', generationRoutes);

module.exports = router;
