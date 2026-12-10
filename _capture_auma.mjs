import { chromium } from '/tmp/pw/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

await page.goto('http://127.0.0.1:3000/studio', { waitUntil: 'networkidle' });
await page.waitForSelector('canvas', { timeout: 20000 });
await page.waitForTimeout(2500);

// Select Auma
await page.getByRole('button', { name: /Auma/i }).first().click();
await page.waitForTimeout(1800);

// Use Camera & Stage -> Face Close-up and wait for damped transition to settle
await page.getByRole('button', { name: /Camera & Stage/i }).first().click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Face Close-up/i }).first().click();
await page.waitForTimeout(2800);

// Hide controls
await page.keyboard.press('h');
await page.waitForTimeout(500);

const dragOrbit = async (dx, dy) => {
  await page.mouse.move(640, 400);
  await page.mouse.down();
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(640 + (dx * i) / steps, 400 + (dy * i) / steps);
    await page.waitForTimeout(24);
  }
  await page.mouse.up();
  await page.waitForTimeout(700);
};

// 1. Auma Face Front
await page.screenshot({ path: '/app/applet/auma_front.png' });
console.log('Saved auma_front.png');

// 2. Auma Extreme Close-up (center on eyes/nose/mouth matching Screenshot 847/848)
await page.keyboard.press('h');
await page.waitForTimeout(250);
await page.getByRole('button', { name: /Eye & Ear Macro/i }).first().click();
await page.waitForTimeout(2800);
await page.keyboard.press('h');
await page.waitForTimeout(400);
await dragOrbit(95, 0);
await page.screenshot({ path: '/app/applet/auma_closeup.png' });
console.log('Saved auma_closeup.png');

// 3. Reset to Portrait Bust for 3/4 and Side Profile (matching Screenshot 846 framing)
await page.keyboard.press('h');
await page.waitForTimeout(250);
await page.getByRole('button', { name: /Portrait Bust/i }).first().click();
await page.waitForTimeout(2800);
await page.keyboard.press('h');
await page.waitForTimeout(400);

// 3/4 view
await dragOrbit(-95, 0);
await page.screenshot({ path: '/app/applet/auma_34.png' });
console.log('Saved auma_34.png');

// Side profile (~90 deg)
await dragOrbit(-125, 0);
await page.screenshot({ path: '/app/applet/auma_side.png' });
console.log('Saved auma_side.png');

// 4. Sonko Star (Ref) Smile check in front-3/4 Face Close-up
await page.keyboard.press('h');
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Cast & Animation/i }).first().click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Sonko Star/i }).first().click();
await page.waitForTimeout(1600);
await page.getByRole('button', { name: /Face & Eyes/i }).first().click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Smile/i }).first().click();
await page.waitForTimeout(700);
await page.getByRole('button', { name: /Camera & Stage/i }).first().click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Face Close-up/i }).first().click();
await page.waitForTimeout(2800);
await page.keyboard.press('h');
await page.waitForTimeout(500);
await page.screenshot({ path: '/app/applet/ref_smile.png' });
console.log('Saved ref_smile.png');

await browser.close();
