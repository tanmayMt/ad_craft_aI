'use strict';

const { validateStartup, env } = require('./config/env');
const { connectDb } = require('./config/db');
const { configureCloudinary } = require('./config/cloudinary');
const { createApp } = require('./app');
const { startPoller } = require('./workers/poller');
const { startDailyResetWatcher } = require('./workers/dailyReset');
const { ensureSettings } = require('./services/settings.service');

async function main() {
  validateStartup();
  configureCloudinary();
  await connectDb();
  await ensureSettings();

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[server] AdCraft AI API on :${env.port}`);
    console.log(`[server] Active AI provider: ${env.aiProvider}`);
  });

  startPoller();
  startDailyResetWatcher();
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
