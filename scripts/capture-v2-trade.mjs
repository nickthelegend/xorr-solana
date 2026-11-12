/** Captures actual Expo screens only. Never installs fake sessions or intercepts external APIs. */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const origin = new URL(process.argv[2] ?? 'http://localhost:8730');
if (
  !['localhost', '127.0.0.1'].includes(origin.hostname) ||
  +origin.port < 8730 ||
  +origin.port > 8749
)
  throw new Error('Use localhost ports 8730–8749.');
const output = new URL('../docs/v2/screens/', import.meta.url);
await fs.mkdir(output, { recursive: true });
const results = [];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 1,
  });
  let setup = false;
  page.on('pageerror', (e) => {
    if (e.message.includes('Setup required: EXPO_PUBLIC_PRIVY_APP_ID')) setup = true;
  });
  await page.goto(new URL('/trade', origin).href, { waitUntil: 'networkidle', timeout: 120_000 });
  // Expo LogBox can catch the module error before a browser pageerror event. Inspect the real UI too.
  setup ||= (await page.locator('body').innerText()).includes(
    'Setup required: EXPO_PUBLIC_PRIVY_APP_ID',
  );
  const capture = async (screen) => {
    const file = `step6-${screen}-375.png`;
    await page.screenshot({ path: fileURLToPath(new URL(file, output)) });
    results.push({ screen, status: 'CAPTURED', file });
  };
  if (setup) {
    await capture('setup-required');
    for (const kind of ['stocks', 'perps', 'predict', 'memes'])
      for (const surface of ['hub', 'asset', 'order', 'details'])
        results.push({
          screen: `${kind}-${surface}`,
          status: 'BLOCKED',
          reason:
            'Setup required: EXPO_PUBLIC_PRIVY_APP_ID; real signed-in Solana session required for order review.',
        });
    for (const screen of [
      'meme-watchlist',
      'meme-sell',
      'perp-positions',
      'perp-tpsl',
      'prediction-claim',
      'prediction-eligibility',
    ])
      results.push({ screen, status: 'BLOCKED', reason: 'Same root Privy configuration blocker.' });
  } else {
    for (const kind of ['stocks', 'perps', 'predict', 'memes']) {
      await page.goto(new URL(`/trade?kind=${kind}`, origin).href, {
        waitUntil: 'networkidle',
        timeout: 120_000,
      });
      if (new URL(page.url()).pathname !== '/trade') {
        results.push({
          screen: `${kind}-hub`,
          status: 'BLOCKED',
          reason: 'Authentication or route guard redirect.',
        });
        continue;
      }
      await capture(`${kind}-hub`);
      // Test IDs mark real API-backed rows; absence is an honest empty/error/setup state.
      const row = page.getByTestId('trade-asset-row').first();
      if (!(await row.count())) {
        for (const surface of ['asset', 'order', 'details'])
          results.push({
            screen: `${kind}-${surface}`,
            status: 'BLOCKED',
            reason: 'No live asset row available in this session.',
          });
        continue;
      }
      await row.click();
      await page.waitForURL('**/venue-market?**');
      await page.waitForLoadState('networkidle');
      await capture(`${kind}-asset`);
      const action = page.getByRole('button', {
        name: kind === 'perps' ? 'Long' : kind === 'predict' ? 'Yes' : 'Buy',
        exact: true,
      });
      if (!(await action.count()) || !(await action.isEnabled())) {
        results.push({
          screen: `${kind}-order`,
          status: 'BLOCKED',
          reason: 'Asset unavailable, closed or venue eligibility/setup required.',
        });
        continue;
      }
      await action.click();
      await capture(`${kind}-order`);
      await page.getByRole('button', { name: 'Details', exact: true }).click();
      await capture(`${kind}-details`);
    }
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  new URL('step6-captures.json', output),
  JSON.stringify({ width: 375, height: 812, results }, null, 2) + '\n',
);
console.log(
  `${results.filter((r) => r.status === 'CAPTURED').length} captures; ${results.filter((r) => r.status === 'BLOCKED').length} blocked.`,
);
