/** Refresh legacy setup evidence against the current real app. Never invent an authenticated screen. */
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const origin = new URL(process.argv[2] ?? 'http://localhost:8730');
if (
  !['localhost', '127.0.0.1'].includes(origin.hostname) ||
  +origin.port < 8730 ||
  +origin.port > 8749
)
  throw new Error('Use localhost ports 8730–8749.');
const targets = [
  ['step5-setup-required-375.png', '/you'],
  ['step6-setup-required-375.png', '/trade'],
  ['step7-setup-required-375.png', '/you'],
  ['step7-setup-required-reduced-375.png', '/you', 'reduce'],
  ['step8-setup-required-375.png', '/trade?kind=predict'],
  ['step9-runtime-blocked-375.png', '/trade?kind=perps'],
];
const results = [];
const browser = await chromium.launch({ headless: true });
try {
  for (const [file, route, reducedMotion = 'no-preference'] of targets) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      reducedMotion,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(new URL(route, origin).href, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByTestId('runtime-setup-required').waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    }));
    await page.screenshot({ path: resolve('docs/v2/screens', file) });
    results.push({ file, route, reducedMotion, state: 'SETUP_REQUIRED', errors, ...layout });
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  resolve('docs/v2/screens/step11-refresh.json'),
  JSON.stringify(
    {
      observedAt: new Date().toISOString(),
      width: 375,
      height: 812,
      source: 'Current real Expo web app; no auth bypass or API interception',
      results,
    },
    null,
    2,
  ) + '\n',
);
if (results.some((r) => r.errors.length || r.horizontalOverflow)) process.exitCode = 1;
console.log(
  `${results.length} legacy setup screenshots refreshed; authenticated screens remain blocked.`,
);
