/** Inspect the real exported app at 375px. No session injection or API interception. */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';
const root = resolve(process.argv[2] ?? '/tmp/xorr-v2-step9-export');
const output = resolve('docs/v2/screens');
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  const path = resolve(
    root,
    `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`,
  );
  if (path !== root && !path.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const file = path === root || !extname(path) ? resolve(root, 'index.html') : path;
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
let browser;
try {
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(8730, '127.0.0.1', ok);
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 1,
  });
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await page.goto('http://127.0.0.1:8730/trade?kind=perps', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const body = await page.locator('body').innerText();
  const setup = [body, ...failures].join('\n').match(/Setup required:\s*EXPO_PUBLIC_[A-Z_]+/)?.[0];
  await mkdir(output, { recursive: true });
  const targets = [
    'perps-best-venue-list',
    'perps-alternatives',
    'perps-wallet-message-review',
    'perps-submission-status',
  ];
  const mounted =
    !setup &&
    (await page
      .getByText('Perps', { exact: true })
      .first()
      .isVisible()
      .catch(() => false));
  await page.screenshot({
    path: resolve(output, mounted ? 'step9-perps-list-375.png' : 'step9-runtime-blocked-375.png'),
  });
  const checks = targets.map((screen, i) => ({
    screen,
    status: mounted && i === 0 ? 'captured' : 'BLOCKED',
    reason:
      setup ??
      (failures.length
        ? 'Export runtime failed before app mount; no screen verification claimed'
        : 'Real signed-in/funded wallet and provider state required'),
  }));
  await writeFile(
    resolve(output, 'step9-captures.json'),
    JSON.stringify({ width: 375, checks }, null, 2) + '\n',
  );
  console.log(JSON.stringify(checks));
} finally {
  if (browser) await browser.close();
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
}
