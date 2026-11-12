/** Real exported UI + production public stats handler. No intercepted requests or session fixtures. */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
const externalOrigin = process.argv[2]?.startsWith('http') ? new URL(process.argv[2]) : null;
if (
  externalOrigin &&
  (!['localhost', '127.0.0.1'].includes(externalOrigin.hostname) ||
    +externalOrigin.port < 8730 ||
    +externalOrigin.port > 8749)
)
  throw new Error('Use localhost ports 8730–8749.');
const origin = externalOrigin?.origin ?? 'http://127.0.0.1:8730';
const root = resolve(
  externalOrigin ? '/tmp/xorr-v2-step10-web' : (process.argv[2] ?? '/tmp/xorr-v2-step10-web'),
);
const output = resolve('docs/v2/screens');
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
};
const web = createServer(async (req, res) => {
  const path = resolve(
    root,
    `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`,
  );
  if (path !== root && !path.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    const file = path === root || !extname(path) ? resolve(root, 'index.html') : path;
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
const api = spawn(process.execPath, ['--import', 'tsx', 'scripts/preview-public-stats.ts'], {
  cwd: resolve('server'),
  stdio: 'ignore',
  env: { ...process.env, DOTENV_CONFIG_PATH: '/dev/null' },
});
const apiExit = once(api, 'exit');
let browser;
const checks = [];
try {
  if (!externalOrigin)
    await new Promise((ok, fail) => {
      web.once('error', fail);
      web.listen(8730, '127.0.0.1', ok);
    });
  for (let i = 0; ; i++) {
    try {
      await fetch('http://127.0.0.1:8731/predict/stats?cluster=mainnet-beta');
      break;
    } catch {
      if (i >= 60 || api.exitCode !== null)
        throw new Error('Read-only stats handler did not start');
      await new Promise((ok) => setTimeout(ok, 200));
    }
  }
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true });
  for (const width of [375, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 812 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const [name, path] of [
      ['mainnet', '/stats'],
      ['devnet', '/stats?cluster=devnet'],
      ['alias', '/predict/stats?cluster=devnet'],
    ]) {
      const requests = [];
      const onRequest = (req) => {
        if (req.url().includes('/predict/stats?'))
          requests.push({ url: req.url(), hasAuthorization: Boolean(req.headers().authorization) });
      };
      page.on('request', onRequest);
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await page.getByTestId('public-pmamm-stats').waitFor({ state: 'visible' });
      await page
        .getByRole('button', { name: 'Refresh chain stats', exact: true })
        .waitFor({ state: 'visible', timeout: 50000 });
      const before = requests.length;
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/predict/stats?cluster=')),
        page.getByRole('button', { name: 'Refresh chain stats', exact: true }).click(),
      ]);
      await page
        .getByRole('button', { name: 'Refresh chain stats', exact: true })
        .waitFor({ state: 'visible' });
      await page.waitForTimeout(1200);
      const body = await page.locator('body').innerText();
      const screenshot = `step10-${name}-${width}.png`;
      await page.screenshot({ path: resolve(output, screenshot), fullPage: true });
      const layout = await page.evaluate(() => ({
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        controls: [...document.querySelectorAll('[role="button"], [role="tab"], [role="link"], a')]
          .filter((el) => el.getBoundingClientRect().height > 0)
          .map((el) => ({ text: el.textContent, height: el.getBoundingClientRect().height })),
      }));
      checks.push({
        width,
        route: path,
        screenshot,
        mounted: body.includes('XORR market activity'),
        setupRequired: body.match(/Setup required: [A-Z_]+/)?.[0] ?? null,
        cluster: name === 'mainnet' ? 'mainnet-beta' : 'devnet',
        publicRequests: requests.length,
        refreshRequested: requests.length > before,
        noAuthorization: requests.every((r) => !r.hasAuthorization),
        errors: [...errors],
        ...layout,
      });
      page.off('request', onRequest);
    }
    // Verify the network tabs actually switch the live request, independent of direct links.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/predict/stats?cluster=mainnet-beta')),
      page.getByRole('tab', { name: 'Mainnet', exact: true }).click(),
    ]);
    const selected = await page
      .getByRole('tab', { name: 'Mainnet', exact: true })
      .getAttribute('aria-selected');
    const other = await page
      .getByRole('tab', { name: 'Devnet preview', exact: true })
      .getAttribute('aria-selected');
    if (selected !== 'true' || other !== 'false')
      throw new Error('Network selection is not accessible');
    checks.push({ width, action: 'cluster-tab', mainnetSelected: selected, devnetSelected: other });
    await page.close();
  }
} finally {
  await browser?.close();
  if (web.listening) await new Promise((ok) => web.close(ok));
  if (api.exitCode === null) api.kill('SIGTERM'); // stop the exact task-started PID
  await apiExit;
}
await writeFile(
  resolve(output, 'step10-captures.json'),
  JSON.stringify(
    {
      observedAt: new Date().toISOString(),
      source: externalOrigin
        ? 'Real running Expo app and production public stats handler; no mocks'
        : 'Real exported app and production public stats handler; no mocks',
      checks,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify({
    captured: checks.filter((x) => x.screenshot).length,
    failures: checks.filter(
      (x) =>
        x.errors?.length ||
        x.horizontalOverflow ||
        x.noAuthorization === false ||
        x.publicRequests === 0 ||
        x.mounted === false,
    ).length,
  }),
);
