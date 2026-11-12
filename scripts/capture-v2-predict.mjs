/** 375 px real runtime only. No fabricated sessions, oracle prices, API interception or trades. */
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
const out = new URL('../docs/v2/screens/', import.meta.url);
await fs.mkdir(out, { recursive: true });
const targets = [
  'xorr-markets',
  'devnet-preview',
  'mainnet-block',
  'chain-stats',
  'xorr-asset',
  'resolution-evidence',
  'perp-hedge',
  'hedge-order',
];
const checks = [];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 1,
  });
  await page.goto(new URL('/trade?kind=predict', origin).href, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const body = await page.locator('body').innerText();
  const setup = body.match(/Setup required:\s*EXPO_PUBLIC_[A-Z_]+/)?.[0];
  if (
    setup ||
    !(await page
      .getByText('XORR Markets', { exact: true })
      .first()
      .isVisible()
      .catch(() => false))
  ) {
    await page.screenshot({
      path: fileURLToPath(new URL('step8-setup-required-375.png', out)),
      fullPage: false,
    });
    for (const screen of targets)
      checks.push({
        screen,
        status: 'BLOCKED',
        reason: setup ?? 'Real authenticated app session required',
      });
  } else {
    const capture = async (screen) => {
      await page.screenshot({
        path: fileURLToPath(new URL(`step8-${screen}-375.png`, out)),
        fullPage: false,
      });
      checks.push({ screen, status: 'captured', width: 375 });
    };
    await capture('xorr-markets');
    await capture('devnet-preview');
    await page.getByText('Mainnet', { exact: true }).click();
    await page.waitForTimeout(1200);
    await capture('mainnet-block');
    await page.getByText('View chain stats', { exact: true }).click();
    await page.waitForTimeout(1200);
    await capture('chain-stats');
    await page.getByText('Devnet preview', { exact: true }).click();
    await page.waitForTimeout(1200);
    const rows = page.getByTestId('trade-asset-row');
    if (await rows.count()) {
      await rows.first().click();
      await page.waitForTimeout(1000);
      await capture('xorr-asset');
      const evidence = page.getByText('Read published evidence', { exact: true });
      if (await evidence.isVisible().catch(() => false)) {
        await evidence.click();
        await page.waitForTimeout(1000);
        await capture('resolution-evidence');
      } else
        checks.push({
          screen: 'resolution-evidence',
          status: 'BLOCKED',
          reason: 'No resolved XORR market selected; no proof invented',
        });
    } else
      for (const screen of ['xorr-asset', 'resolution-evidence'])
        checks.push({ screen, status: 'BLOCKED', reason: 'No real XORR market available' });
    for (const screen of ['perp-hedge', 'hedge-order'])
      checks.push({
        screen,
        status: 'BLOCKED',
        reason:
          'Requires an actual open perp, matched mainnet XORR market, and authenticated funded wallet; runner never reviews or signs trades',
      });
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  new URL('step8-captures.json', out),
  JSON.stringify(
    { observedAt: new Date().toISOString(), viewport: { width: 375, height: 812 }, checks },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify({
    captured: checks.filter((c) => c.status === 'captured').length,
    blocked: checks.filter((c) => c.status === 'BLOCKED').length,
  }),
);
