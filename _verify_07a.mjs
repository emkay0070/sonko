import { chromium } from '/tmp/pw/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const OUT_DIR = '/app/applet/_verify_07a_shots';
fs.mkdirSync(OUT_DIR, { recursive: true });

const errors = [];
const warnings = [];

const browser = await chromium.launch({
  executablePath: '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
page.on('console', (msg) => {
  const txt = msg.text();
  if (msg.type() === 'error') {
    errors.push(`CONSOLE_ERROR: ${txt}`);
  } else if (/shader|glsl|program info log|invalid/i.test(txt)) {
    warnings.push(`CONSOLE_WARN: ${txt}`);
  }
});

console.log('1. Navigating to /play...');
await page.goto('http://127.0.0.1:3000/play', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('canvas', { state: 'attached', timeout: 60000 });
await page.getByText('HOME', { exact: false }).first().waitFor({ state: 'visible', timeout: 60000 });
await page.waitForTimeout(2500);

const collectBtn = page.getByRole('button', { name: /Collect & Play|Close/i }).first();
if (await collectBtn.isVisible().catch(() => false)) {
  await collectBtn.click();
  await page.waitForTimeout(600);
}

const cookieBanner = page.locator('[aria-label="Cookies and ad preferences"]');
if (await cookieBanner.isVisible().catch(() => false)) {
  const acceptBtn = cookieBanner.getByRole('button').first();
  if (await acceptBtn.isVisible().catch(() => false)) {
    await acceptBtn.click();
    await page.waitForTimeout(400);
  }
}

await page.locator('header, nav').getByRole('button', { name: /World/i }).first().click();
await page.waitForTimeout(500);
await page.getByRole('tab', { name: /Explore/i }).click();
await page.waitForTimeout(600);
await page.getByRole('button', { name: /Switch Yard/i }).click();
await page.waitForTimeout(500);

// 1. Entebbe Lakeside Wide Yard & Settled Drone Vista
console.log('Checking Entebbe Lakeside horizon & islands...');
await page.locator('[aria-label="Switch Courtyard"]').getByRole('button', { name: 'Entebbe Lakeside', exact: true }).click();
await page.locator('[aria-label="Scenic Camera Presets"]').getByRole('button', { name: 'Wide Yard' }).click();
await page.waitForTimeout(4500);
await page.screenshot({ path: `${OUT_DIR}/10_entebbe_wide_fixed.png` });

await page.locator('[aria-label="Scenic Camera Presets"]').getByRole('button', { name: 'Drone Vista' }).click();
await page.waitForTimeout(6500);
await page.screenshot({ path: `${OUT_DIR}/11_entebbe_drone_fixed.png` });

// 2. Trading Centre Wide Yard & Settled Drone Vista (verifying seamless north grass transition)
console.log('Checking Trading Centre north grass & skirt transition...');
await page.locator('[aria-label="Switch Courtyard"]').getByRole('button', { name: 'Trading Centre', exact: true }).click();
await page.locator('[aria-label="Scenic Camera Presets"]').getByRole('button', { name: 'Wide Yard' }).click();
await page.waitForTimeout(4500);
await page.screenshot({ path: `${OUT_DIR}/12_trading_wide_fixed.png` });

await page.locator('[aria-label="Scenic Camera Presets"]').getByRole('button', { name: 'Drone Vista' }).click();
await page.waitForTimeout(6500);
await page.screenshot({ path: `${OUT_DIR}/13_trading_drone_fixed.png` });

// 3. Kampala Compound Settled Drone Vista (verifying rolling terraced hills & homesteads)
console.log('Checking Kampala Compound aerial Drone Vista...');
await page.locator('[aria-label="Switch Courtyard"]').getByRole('button', { name: 'Kampala Compound', exact: true }).click();
await page.waitForTimeout(6500);
await page.screenshot({ path: `${OUT_DIR}/14_kampala_drone_fixed.png` });

// 4. Launch active Quick Match & verify gameplay court integrity
console.log('Checking active Quick Match gameplay court...');
await page.locator('header, nav').getByRole('button', { name: /Play/i }).first().click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: /Launch Quick Match/i }).click();
await page.waitForTimeout(5500);
await page.screenshot({ path: `${OUT_DIR}/15_active_match_court.png` });

console.log('--- VERIFICATION SUMMARY ---');
console.log(`Errors count: ${errors.length}`);
for (const e of errors) console.log('  ERR:', e);
console.log(`Shader/GLSL Warnings count: ${warnings.length}`);
for (const w of warnings) console.log('  WARN:', w);

await browser.close();
if (errors.length > 0) {
  process.exitCode = 1;
}
