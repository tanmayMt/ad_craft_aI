'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { env } = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const platform = require('./controllers/platform.controller');
const { asyncHandler } = require('./utils/asyncHandler');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );
  app.post(
    '/api/billing/webhook',
    express.raw({ type: 'application/json' }),
    asyncHandler(platform.webhook)
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.use(
    '/api/chat',
    rateLimit({
      windowMs: 60 * 1000,
      max: 30,
      message: { success: false, error: { message: 'Too many chat requests', code: 'RATE_LIMIT' } },
    })
  );

  // Stricter limit on generation create to protect spend
  app.use(
    '/api/generations',
    rateLimit({
      windowMs: 60 * 1000,
      max: 20,
      message: { success: false, error: { message: 'Too many generation requests', code: 'RATE_LIMIT' } },
    })
  );

  app.use('/api', routes);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
