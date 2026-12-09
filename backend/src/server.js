'use strict';

const { validateStartup, env } = require('./config/env');
const { connectDb } = require('./config/db');
const { configureCloudinary } = require('./config/cloudinary');
const { createApp } = require('./app');
const { startPoller } = require('./workers/poller');
const { startDailyResetWatcher } = require('./workers/dailyReset');
const { ensureSettings } = require('./services/settings.service');
const { ensureProviderConfig } = require('./services/providerConfig.service');
const { migratePlaintextSecretsToEncrypted } = require('./services/credentials.service');
const { runtime } = require('./config/runtime');

async function main() {
  validateStartup();
  configureCloudinary();
  await connectDb();
  await ensureSettings();
  await ensureProviderConfig();
  const mig = await migratePlaintextSecretsToEncrypted();
  if (mig.migrated) {
    console.log('[secrets] Migrated plaintext API credentials to AES-256-GCM:', mig.fields.join(', '));
  }
  const {
    migrateLegacyCredentialsToApiKeys,
    syncActiveKeysToRuntime,
  } = require('./services/apiKeys.service');
  const keyMig = await migrateLegacyCredentialsToApiKeys();
  if (keyMig.migrated?.length) {
    console.log('[secrets] Migrated legacy credentials into API key vault:', keyMig.migrated.join(', '));
  }
  await syncActiveKeysToRuntime();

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
