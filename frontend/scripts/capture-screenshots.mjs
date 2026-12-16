/**
 * Capture professional screenshots of every AdCraft AI page & admin tab.
 * Usage: node scripts/capture-screenshots.mjs
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../src/screenshots');
const BASE = process.env.ADCRAFT_URL || 'http://localhost:5173';
const EMAIL = process.env.ADCRAFT_EMAIL || 'tanmay.chamat@gmail.com';
const PASSWORD = process.env.ADCRAFT_PASSWORD || 'Tanmoy3011d7$8';

fs.mkdirSync(OUT, { recursive: true });

async function shot(page, name, { fullPage = true } = {}) {
  const file = path.join(OUT, `${name}.png`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: file, fullPage, animations: 'disabled' });
  console.log('saved', path.basename(file));
}

async function clickTab(page, label) {
  await page.getByRole('tab', { name: label, exact: true }).click();
  await page.waitForTimeout(600);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  // --- Auth ---
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await shot(page, '01-login');

  await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await shot(page, '02-register');

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20000 }),
    page.getByRole('button', { name: /sign in/i }).click(),
  ]);
  await page.waitForTimeout(800);

  // --- Studio ---
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot(page, '03-studio-workspace');

  const imageTab = page.getByRole('tab', { name: 'Image edit' });
  if (await imageTab.count()) {
    await imageTab.click();
    await page.waitForTimeout(400);
    await shot(page, '04-studio-image-edit');
  }

  const videoTab = page.getByRole('tab', { name: 'Promo video' });
  if (await videoTab.count()) {
    await videoTab.click();
    await page.waitForTimeout(400);
    await shot(page, '05-studio-promo-video');
  }

  // Scroll composer into view for detail shot
  const generate = page.getByRole('button', { name: /generate/i }).first();
  if (await generate.count()) {
    await generate.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shot(page, '06-studio-composer-controls', { fullPage: false });
  }

  // --- User History ---
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await shot(page, '07-history');

  // --- Generation Activity (admin) ---
  await page.goto(`${BASE}/admin/history`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, '08-generation-activity');

  // --- Admin Console tabs ---
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, '09-admin-console-overview');

  await clickTab(page, 'AI Providers');
  await shot(page, '10-admin-ai-providers');

  await clickTab(page, 'AI Models');
  await shot(page, '11-admin-ai-models');

  await clickTab(page, 'API Keys');
  await shot(page, '12-admin-api-keys');

  await clickTab(page, 'Usage & Limits');
  await shot(page, '13-admin-usage-limits');

  await clickTab(page, 'Activity Logs');
  await shot(page, '14-admin-activity-logs');

  // --- Sidebar collapsed ---
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const collapse = page.getByRole('button', { name: /collapse navigation/i });
  if (await collapse.count()) {
    await collapse.click();
    await page.waitForTimeout(400);
    await shot(page, '15-sidebar-collapsed', { fullPage: false });
    const expand = page.getByRole('button', { name: /expand navigation/i });
    if (await expand.count()) await expand.click();
  }

  // --- Mobile / tablet viewports ---
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await shot(page, '16-tablet-studio', { fullPage: false });

  const menu = page.getByRole('button', { name: /open navigation/i });
  if (await menu.count()) {
    await menu.click();
    await page.waitForTimeout(400);
    await shot(page, '17-tablet-nav-drawer', { fullPage: false });
    // close overlay if present
    await page.keyboard.press('Escape');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await shot(page, '18-mobile-history', { fullPage: false });

  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot(page, '19-mobile-admin-console', { fullPage: false });

  // Manifest
  const files = fs
    .readdirSync(OUT)
    .filter((f) => f.endsWith('.png'))
    .sort();
  fs.writeFileSync(
    path.join(OUT, 'manifest.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl: BASE,
        viewportDesktop: '1440x900',
        files,
      },
      null,
      2
    )
  );
  console.log(`\nDone — ${files.length} screenshots in ${OUT}`);

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
