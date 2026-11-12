/** Real app QA at 375px, with both motion preferences; never bypasses auth or intercepts APIs. */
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
const prefix = process.argv[3] ?? 'step7';
if (!/^step\d+$/.test(prefix)) throw new Error('Use a step number for the capture prefix.');
await fs.mkdir(output, { recursive: true });
const direct = [
  ['home', '/'],
  ['agent', '/agent'],
  ['agent-advanced', '/agent', 'Advanced'],
  ['you', '/you'],
  ['all-tools', '/tools'],
  ['open-tool', '/tool?route=%2Fasset%2F%5Bsymbol%5D'],
  ['wallet', '/profile'],
  ['deposit', '/deposit'],
  ['withdraw', '/send'],
  ['activity', '/activity'],
  ['notifications', '/notifications'],
  ['settings', '/settings'],
  ['device', '/pad'],
  ['terms', '/legal/terms'],
  ['privacy', '/legal/privacy'],
  ['risk', '/legal/risk'],
];
const kinds = ['stocks', 'perps', 'predict', 'memes'];
const extra = [
  'meme-watchlist',
  'meme-sell',
  'perp-positions',
  'perp-tpsl',
  'prediction-claim',
  'prediction-eligibility',
];
const targets = [
  ...direct.map(([screen, route]) => ({ screen, route })),
  ...kinds.flatMap((kind) =>
    ['hub', 'asset', 'order', 'details'].map((surface) => ({
      screen: `${kind}-${surface}`,
      route: `/trade?kind=${kind}`,
    })),
  ),
  ...extra.map((screen) => ({
    screen,
    route: screen.startsWith('meme')
      ? '/trade?kind=memes'
      : screen.startsWith('perp')
        ? '/trade?kind=perps'
        : '/trade?kind=predict',
  })),
];
const results = [];
const browser = await chromium.launch({ headless: true });
try {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      reducedMotion,
    });
    const capture = async (screen, status = 'CAPTURED') => {
      const audit = await page.evaluate(() => {
        const visible = (el) => {
          const r = el.getBoundingClientRect(),
            s = getComputedStyle(el);
          return (
            r.width > 0 &&
            r.height > 0 &&
            s.visibility !== 'hidden' &&
            s.display !== 'none' &&
            r.bottom > 0 &&
            r.top < innerHeight &&
            r.right > 0 &&
            r.left < innerWidth
          );
        };
        const controls = [
          ...document.querySelectorAll(
            'button,[role="button"],[role="tab"],[role="slider"],input,a[href]',
          ),
        ].filter(visible);
        const smallTargets = controls
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width < 44 || r.height < 44;
          })
          .map((el) => ({
            label: el.getAttribute('aria-label') ?? el.textContent?.slice(0, 70),
            width: el.getBoundingClientRect().width,
            height: el.getBoundingClientRect().height,
          }));
        // Horizontal scrollers are intentional; flag only elements that escape their clipping ancestors.
        const overflow = [...document.querySelectorAll('body *')]
          .filter(visible)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.left >= -1 && r.right <= innerWidth + 1) return false;
            for (let p = el.parentElement; p; p = p.parentElement)
              if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX))
                return false;
            return true;
          })
          .map((el) => ({
            tag: el.tagName,
            label: el.getAttribute('aria-label') ?? el.textContent?.slice(0, 70),
          }));
        return {
          documentOverflow: document.documentElement.scrollWidth > innerWidth,
          smallTargets,
          overflow,
          runningAnimations: document.getAnimations().filter((a) => a.playState === 'running')
            .length,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        };
      });
      const file = `${prefix}-${screen}-${reducedMotion === 'reduce' ? 'reduced-' : ''}375.png`;
      await page.screenshot({ path: fileURLToPath(new URL(file, output)) });
      results.push({ screen, reducedMotion, status, file, audit });
    };
    const blocked = (screen, reason) =>
      results.push({ screen, reducedMotion, status: 'BLOCKED', reason });
    let setup = false;
    page.on('pageerror', (e) => {
      if (e.message.includes('Setup required: EXPO_PUBLIC_PRIVY_APP_ID')) setup = true;
    });
    await page.goto(new URL('/you', origin).href, { waitUntil: 'networkidle', timeout: 120_000 });
    // Expo may finish navigation before fonts and the root layout mount. Do not
    // mislabel a blank startup frame as a successfully inspected app screen.
    await page.waitForFunction(
      () =>
        document.querySelector(
          '[data-testid="runtime-setup-required"], [data-testid="you-screen"]',
        ) ||
        document.body.innerText.includes('Setup required: EXPO_PUBLIC_PRIVY_APP_ID') ||
        location.pathname !== '/you',
    );
    await page.evaluate(() => document.fonts.ready);
    setup ||= (await page.locator('body').innerText()).includes(
      'Setup required: EXPO_PUBLIC_PRIVY_APP_ID',
    );
    if (setup) {
      await capture('setup-required', 'SETUP_CAPTURED');
      targets.forEach(({ screen }) =>
        blocked(
          screen,
          'Setup required: EXPO_PUBLIC_PRIVY_APP_ID; authenticated app cannot mount.',
        ),
      );
      await page.close();
      continue;
    }
    for (const [screen, route, action] of direct) {
      await page.goto(new URL(route, origin).href, { waitUntil: 'networkidle', timeout: 120_000 });
      if (new URL(page.url()).pathname !== new URL(route, origin).pathname) {
        blocked(screen, 'Authentication or route guard redirected.');
        continue;
      }
      if (action) await page.getByRole('button', { name: action, exact: true }).click();
      await capture(screen);
    }
    for (const kind of kinds) {
      await page.goto(new URL(`/trade?kind=${kind}`, origin).href, {
        waitUntil: 'networkidle',
        timeout: 120_000,
      });
      if (new URL(page.url()).pathname !== '/trade') {
        for (const part of ['hub', 'asset', 'order', 'details'])
          blocked(`${kind}-${part}`, 'Authentication or route guard redirected.');
        continue;
      }
      await capture(`${kind}-hub`);
      const row = page.getByTestId('trade-asset-row').first();
      if (!(await row.count())) {
        for (const part of ['asset', 'order', 'details'])
          blocked(`${kind}-${part}`, 'No actual discovery row available.');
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
        for (const part of ['order', 'details'])
          blocked(`${kind}-${part}`, 'Venue unavailable or eligibility/setup required.');
        continue;
      }
      await action.click();
      await capture(`${kind}-order`);
      await page.getByRole('button', { name: 'Details', exact: true }).click();
      await capture(`${kind}-details`);
    }
    // Never invent positions, claim eligibility, or a saved token to force conditional UI.
    for (const screen of extra)
      blocked(
        screen,
        'Requires a real saved token, position or eligible account; inspect manually in the configured session.',
      );
    await page.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  new URL(`${prefix}-captures.json`, output),
  JSON.stringify(
    {
      width: 375,
      observedAt: new Date().toISOString(),
      height: 812,
      uniqueTargets: targets.length,
      targets,
      motionPreferences: 2,
      results,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `${results.filter((r) => r.status === 'CAPTURED').length} app-screen captures; ${results.filter((r) => r.status === 'SETUP_CAPTURED').length} setup-state captures; ${results.filter((r) => r.status === 'BLOCKED').length} blocked checks; ${targets.length} targets × 2 motion preferences.`,
);
