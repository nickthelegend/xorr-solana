/** Real Expo web captures only. Run against an already configured local Expo server. */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = new URL(process.argv[2] ?? 'http://localhost:8730');
if (!['localhost', '127.0.0.1'].includes(origin.hostname) || +origin.port < 8730 || +origin.port > 8749) {
  throw new Error('Use a local Expo server on ports 8730–8749.');
}
const output = new URL('../docs/v2/screens/', import.meta.url);
await fs.mkdir(output, { recursive: true });
const targets = [
  ['home', '/'], ['trade-stocks', '/trade'], ['trade-perps', '/trade?kind=perps'],
  ['trade-predict', '/trade?kind=predict'], ['trade-memes', '/trade?kind=memes'],
  ['agent', '/agent'], ['agent-advanced', '/agent', 'Advanced'], ['venue-market', '/venue-market'], ['you', '/you'], ['device', '/pad'], ['all-tools', '/tools'],
  ['open-tool', '/tool?route=%2Fasset%2F%5Bsymbol%5D'],
];
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
  let missingSetup = false;
  page.on('pageerror', (error) => { if (error.message.includes('Setup required: EXPO_PUBLIC_PRIVY_APP_ID')) missingSetup = true; });
  // You has no onboarding redirect; it reveals a configuration blocker before any captures are claimed.
  await page.goto(new URL('/you', origin).href, { waitUntil: 'networkidle', timeout: 120_000 });
  if (missingSetup) {
    await page.screenshot({ path: fileURLToPath(new URL('step5-setup-required-375.png', output)) });
    results.push(...targets.map(([screen, route]) => ({ screen, route, status: 'BLOCKED', reason: 'Setup required: EXPO_PUBLIC_PRIVY_APP_ID' })));
  } else {
    for (const [screen, route, action] of targets) {
      await page.goto(new URL(route, origin).href, { waitUntil: 'networkidle', timeout: 120_000 });
      const landed = new URL(page.url());
      if (landed.pathname !== new URL(route, origin).pathname) {
        results.push({ screen, route, status: 'BLOCKED', reason: 'Authentication or route guard redirected this screen.' });
        continue;
      }
      if (action) await page.getByRole('button', { name: action, exact: true }).click();
      const filename = `step5-${screen}-375.png`;
      await page.screenshot({ path: fileURLToPath(new URL(filename, output)) });
      results.push({ screen, route, status: 'CAPTURED', file: filename });
    }
  }
} finally { await browser.close(); }
await fs.writeFile(new URL('step5-captures.json', output), JSON.stringify({ width: 375, height: 812, results }, null, 2) + '\n');
console.log(`${results.filter((r) => r.status === 'CAPTURED').length} screen captures; ${results.filter((r) => r.status === 'BLOCKED').length} blocked.`);
