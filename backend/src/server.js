'use strict';

const { validateStartup, env } = require('./config/env');
const { connectDb } = require('./config/db');
const { configureCloudinary } = require('./config/cloudinary');
const { createApp } = require('./app');
const { startPoller } = require('./workers/poller');
const { startDailyResetWatcher } = require('./workers/dailyReset');
const { ensureSettings } = require('./services/settings.service');
const { ensureProviderConfig } = require('./services/providerConfig.service');
const { runtime } = require('./config/runtime');

async function main() {
  validateStartup();
  configureCloudinary();
  await connectDb();
  await ensureSettings();
  await ensureProviderConfig();

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[server] AdCraft AI API on :${env.port}`);
    console.log(
      `[server] Routing — image: ${runtime.imageProvider}/${runtime.imageModelId}, video: ${runtime.videoProvider}/${runtime.videoModelId}`
    );
  });

  startPoller();
  startDailyResetWatcher();
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
