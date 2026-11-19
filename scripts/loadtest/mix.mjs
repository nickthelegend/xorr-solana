#!/usr/bin/env node
/**
 * Load test with the v2 app's realistic mix (2026-11-19): N signed-in people with the app open, browsing.
 *
 * `server/scripts/loadtest.ts` (2026-11-13) models only what the app polls on its own. This adds what people do with it
 * open in v2 — the market lists, market pages, perps and stock quotes, predict and memes lists, the Strategy Market,
 * crews, people — on top of the same background polling and the crew room's held reads.
 *
 * Each virtual user is its own developer identity (`xorr-dev.<address>`, server/src/auth/devSession.ts), so the server
 * sees N callers with N rate-limit buckets. Each also sends its own `X-Forwarded-For` (10.77.x.y): the `/market/*` limit
 * is per client IP (240/min, server/src/app.ts), and N phones have N addresses behind a proxy that sets that header. From
 * one machine without it, every user would share one bucket and the test would measure the limiter, not the server.
 *
 * Background, per user, as the client does it (intervals read from the client on 2026-11-19):
 *   GET /health               every 30 s   src/net/Reachability.tsx HEARTBEAT_MS
 *   GET /crews/feed           every 20 s   src/crew/CallWatcher.tsx POLL_MS
 *   GET /agents/last-look     every 12 s   src/notifications/useAgentTradeAlerts.ts EVERY_MS
 *   GET /runs?limit=5         every 20 s   app/(tabs)/agent.tsx usePoll(…, 20_000)
 * Browsing: one screen every ~`--screen-s` (default 20 s), picked by weight (SCREENS below).
 * Crews: one owner per `--crew-size`; owners post a call every 60 s; `--chat-share` of people hold the crew room open
 * (held reads, `wait=25`, app/crew/[id]/index.tsx) and say something every 90 s.
 *
 *   node scripts/loadtest/mix.mjs --targets http://127.0.0.1:8742 --users 100 --ramp 30 --hold 240 \
 *     --seed-db postgres://xorr:xorr-local@127.0.0.1:5433/xorr --json "$TMPDIR/mix.json"
 *
 * `--seed-db` inserts each user's wallet row and beta seat directly into a LOCAL database (refuses any other host), as
 * server/scripts/loadtest.ts does; without it each user calls POST /wallet/create, which on a test chain also sends a
 * fee drip from the server's payer. scripts/loadtest/run.sh wraps this with container and Postgres sampling.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireServer = createRequire(path.join(here, '../../server/package.json'));
const { Keypair } = requireServer('@solana/web3.js');

// ------------------------------------------------------------------------------------------------------------ options

const argv = process.argv.slice(2);
const get = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
const num = (k, d) => {
  const n = Number(get(k, d));
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${k} must be a non-negative number`);
  return n;
};
const opts = {
  targets: String(get('targets', 'http://127.0.0.1:8742')).split(',').map((t) => t.trim().replace(/\/$/, '')).filter(Boolean),
  users: Math.max(1, Math.round(num('users', 100))),
  rampS: num('ramp', 30),
  holdS: num('hold', 240),
  screenS: num('screen-s', 20),
  crewSize: Math.max(2, Math.round(num('crew-size', 20))),
  chatShare: Math.min(1, num('chat-share', 0.25)),
  timeoutMs: num('timeout-ms', 30_000),
  p95Ms: num('p95-ms', 1500),
  maxErrorRate: num('max-error-rate', 0.01),
  seedDb: get('seed-db'),
  json: get('json'),
  run: get('run', randomBytes(3).toString('hex')),
};

// ------------------------------------------------------------------------------------------------------------ stats

const stats = new Map();
const samples = new Map();
const timeline = []; // [secondsSinceStart, ms, ok]
let started = 0;
let rr = 0;
let inFlight = 0;
let peakInFlight = 0;

function record(label, ms, code, ok) {
  let s = stats.get(label);
  if (!s) stats.set(label, (s = { n: 0, errors: 0, ms: [], codes: new Map() }));
  s.n += 1;
  if (!ok) s.errors += 1;
  s.ms.push(ms);
  s.codes.set(code, (s.codes.get(code) ?? 0) + 1);
  timeline.push([Math.floor((Date.now() - started) / 1000), ms, ok, label]);
}
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);

async function call(u, method, p, label, body) {
  const base = opts.targets[rr++ % opts.targets.length];
  const t0 = performance.now();
  inFlight += 1;
  peakInFlight = Math.max(peakInFlight, inFlight);
  try {
    const res = await fetch(`${base}${p}`, {
      method,
      headers: {
        authorization: `Bearer xorr-dev.${u.address}`,
        'x-forwarded-for': u.ip,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    const text = await res.text();
    const ms = performance.now() - t0;
    const ok = res.status < 400;
    record(label, ms, String(res.status), ok);
    if (!ok && !samples.has(`${label} ${res.status}`)) samples.set(`${label} ${res.status}`, text.slice(0, 200));
    try {
      return { status: res.status, json: JSON.parse(text) };
    } catch {
      return { status: res.status, json: undefined };
    }
  } catch (e) {
    const code = e?.name === 'TimeoutError' ? 'timeout' : 'network';
    record(label, performance.now() - t0, code, false);
    if (!samples.has(`${label} ${code}`)) samples.set(`${label} ${code}`, String(e?.message ?? e).slice(0, 200));
    return undefined;
  } finally {
    inFlight -= 1;
  }
}

// ------------------------------------------------------------------------------------------------------------ users

function addressFor(i) {
  return Keypair.fromSeed(createHash('sha256').update(`xorr-loadtest-user-${i}`).digest()).publicKey.toBase58();
}

const LOADTEST_CODE = 'QADTESTXYZ';

async function seedWallets(url, users) {
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) throw new Error(`--seed-db only accepts a local database, not ${host}`);
  const pg = requireServer('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT value FROM app_config WHERE key = 'cluster' LIMIT 1`).catch(() => ({ rows: [] }));
    const cluster = process.env.XORR_CHAIN ?? rows[0]?.value ?? 'solana-localnet';
    const values = users.map((_, j) => `(gen_random_uuid(), $${j * 2 + 1}, $${j * 2 + 2}, 'embedded', '${cluster}')`);
    await client.query(
      `INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ${values.join(',')} ON CONFLICT DO NOTHING`,
      users.flatMap((u) => [`did:xorr-dev:${u.address}`, u.address]),
    );
    await client.query(
      `INSERT INTO beta_invites (code, created_by, label, max_uses, uses) VALUES ($1, 'loadtest', 'load test', 100000, 0) ON CONFLICT (code) DO NOTHING`,
      [LOADTEST_CODE],
    );
    const seats = users.map((_, j) => `($${j * 2 + 1}, $${j * 2 + 2}, '${LOADTEST_CODE}')`);
    await client.query(
      `INSERT INTO beta_members (user_id, wallet, code) VALUES ${seats.join(',')} ON CONFLICT DO NOTHING`,
      users.flatMap((u) => [`did:xorr-dev:${u.address}`, u.address]),
    );
  } finally {
    await client.end();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms) => ms * (0.85 + Math.random() * 0.3);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

const HELD = 'GET /crews/:id/messages (held)';
const deliveries = [];

/**
 * What people open, by weight. `ids` are discovered before the run starts (real strategy ids, meme mints, crew ids),
 * so a market page is a real page and not a 404.
 */
function screens(ids) {
  const s = [
    // Lists: the home and trade tabs.
    [10, '/market/xstocks', 'GET /market/xstocks'],
    [6, '/memes/feed?kind=trending', 'GET /memes/feed'],
    [3, '/memes/feed?kind=new', 'GET /memes/feed'],
    [6, '/predict/markets?limit=20', 'GET /predict/markets'],
    [3, '/predict/pmamm/markets', 'GET /predict/pmamm/markets'],
    [5, '/perps/markets', 'GET /perps/markets'],
    [6, '/market/strategies?limit=20', 'GET /market/strategies'],
    // Quotes: an order sheet open.
    [4, () => `/perps/quote?market=${pick(['SOL', 'BTC', 'ETH'])}&side=${pick(['long', 'short'])}&usd=100&leverage=2`, 'GET /perps/quote'],
    [4, () => `/market/xstocks/quote?symbol=${pick(ids.stocks)}&side=buy&usd=25`, 'GET /market/xstocks/quote'],
    // Crews and people.
    [5, '/crews?scope=mine', 'GET /crews'],
    [3, '/crews/leaderboard', 'GET /crews/leaderboard'],
    [3, (u) => (u.crewId ? `/crews/${u.crewId}` : '/crews?scope=discover'), 'GET /crews/:id'],
    [3, () => `/people?q=${pick(['a', 'x', 'so', 'lt'])}`, 'GET /people'],
    [2, '/profile', 'GET /profile'],
    // Wallet.
    [4, '/wallet/balance', 'GET /wallet/balance'],
    [3, '/positions', 'GET /positions'],
    [2, '/catchup', 'GET /catchup'],
  ];
  if (ids.strategies.length) {
    s.push([5, () => `/market/strategies/${pick(ids.strategies)}`, 'GET /market/strategies/:id']);
    s.push([1, () => `/market/strategies/${pick(ids.strategies)}/verify`, 'GET /market/strategies/:id/verify']);
  }
  if (ids.mints.length) s.push([4, () => `/memes/tokens/${pick(ids.mints)}`, 'GET /memes/tokens/:mint']);
  const total = s.reduce((a, [w]) => a + w, 0);
  return (u) => {
    let r = Math.random() * total;
    for (const [w, p, label] of s) {
      if ((r -= w) <= 0) return [typeof p === 'function' ? p(u) : p, label];
    }
    return [s[0][1], s[0][2]];
  };
}

async function discover(u) {
  const ids = { strategies: [], mints: [], stocks: ['NVDAx'] };
  const st = await fetch(`${opts.targets[0]}/market/strategies?limit=50`, { headers: { 'x-forwarded-for': u.ip } }).then((r) => r.json()).catch(() => null);
  ids.strategies = (st?.strategies ?? []).map((s) => s.id).filter(Boolean);
  const memes = await fetch(`${opts.targets[0]}/memes/feed?kind=trending`).then((r) => r.json()).catch(() => null);
  const list = Array.isArray(memes) ? memes : (memes?.tokens ?? memes?.items ?? Object.values(memes ?? {}).find(Array.isArray) ?? []);
  ids.mints = list.map((t) => t.mint ?? t.address ?? t.baseMint).filter(Boolean).slice(0, 20);
  const xs = await fetch(`${opts.targets[0]}/market/xstocks`, { headers: { 'x-forwarded-for': u.ip } }).then((r) => r.json()).catch(() => null);
  const xl = Array.isArray(xs) ? xs : (Object.values(xs ?? {}).find(Array.isArray) ?? []);
  const syms = xl.map((x) => x.symbol).filter(Boolean);
  if (syms.length) ids.stocks = syms.slice(0, 10);
  return ids;
}

// ------------------------------------------------------------------------------------------------------------ run

async function main() {
  const users = Array.from({ length: opts.users }, (_, i) => ({
    i,
    address: addressFor(i),
    ip: `10.77.${(i >> 8) & 255}.${i & 255}`,
    owner: i % opts.crewSize === 0,
    chatOpen: Math.random() < opts.chatShare,
  }));
  console.log(`mix ${opts.run}: ${opts.users} users over ${opts.targets.join(', ')}, ramp ${opts.rampS}s, hold ${opts.holdS}s, a screen every ~${opts.screenS}s`);
  if (opts.seedDb) {
    await seedWallets(opts.seedDb, users);
    console.log('  wallets and beta seats seeded');
  }
  const ids = await discover(users[0]);
  console.log(`  discovered ${ids.strategies.length} strategies, ${ids.mints.length} meme mints, ${ids.stocks.length} xStocks`);
  const nextScreen = screens(ids);
  const crews = new Map();

  started = Date.now();
  const endAt = started + (opts.rampS + opts.holdS) * 1000;
  const live = () => Date.now() < endAt;
  const nap = (ms) => sleep(Math.max(0, Math.min(ms, endAt - Date.now())));
  async function every(periodMs, fn) {
    await nap(Math.random() * periodMs);
    while (live()) {
      await fn();
      await nap(jitter(periodMs));
    }
  }

  async function runUser(u) {
    await sleep((u.i / opts.users) * opts.rampS * 1000);
    if (!opts.seedDb) await call(u, 'POST', '/wallet/create', 'POST /wallet/create', {});
    const k = Math.floor(u.i / opts.crewSize);
    if (u.owner) {
      const made = call(u, 'POST', '/crews', 'POST /crews', { handle: `lt${opts.run}_${k}`.slice(0, 20), name: `Load test ${k}`, privacy: 'public' }).then(
        (r) => r?.json?.crew?.id ?? r?.json?.id,
      );
      crews.set(k, made);
      u.crewId = await made;
    } else {
      for (let t = 0; !crews.has(k) && t < 100; t++) await sleep(100);
      const id = await crews.get(k);
      if (id) {
        await call(u, 'POST', `/crews/${id}/join`, 'POST /crews/:id/join', {});
        u.crewId = id;
      }
    }
    const loops = [
      every(30_000, () => call(u, 'GET', '/health', 'GET /health')),
      every(20_000, async () => {
        const r = await call(u, 'GET', `/crews/feed?limit=30${u.lastFeed ? `&after=${u.lastFeed}` : ''}`, 'GET /crews/feed');
        const calls = r?.json?.calls ?? [];
        if (calls.length) u.lastFeed = Math.max(u.lastFeed ?? 0, ...calls.map((c) => c.id));
      }),
      every(12_000, () => call(u, 'GET', '/agents/last-look', 'GET /agents/last-look')),
      every(20_000, () => call(u, 'GET', '/runs?limit=5', 'GET /runs')),
      every(opts.screenS * 1000, async () => {
        const [p, label] = nextScreen(u);
        await call(u, 'GET', p, label);
      }),
    ];
    if (u.crewId && u.chatOpen) {
      loops.push(
        (async () => {
          await nap(Math.random() * 3_000);
          while (live()) {
            const held = u.lastMsg != null;
            const t0 = Date.now();
            const r = await call(u, 'GET', `/crews/${u.crewId}/messages?limit=50${held ? `&after=${u.lastMsg}&wait=25` : ''}`, held ? HELD : 'GET /crews/:id/messages');
            const msgs = r?.json?.messages;
            if (msgs?.length) {
              u.lastMsg = Math.max(u.lastMsg ?? 0, ...msgs.map((m) => m.id));
              if (held) for (const m of msgs) if (m.createdAt && m.author?.wallet !== u.address) deliveries.push(Date.now() - Date.parse(m.createdAt));
            }
            if (!r || r.status >= 400 || u.lastMsg == null) await nap(3_000);
            else if (Date.now() - t0 < 1_500) await nap(1_500);
          }
        })(),
        every(90_000, () => call(u, 'POST', `/crews/${u.crewId}/messages`, 'POST /crews/:id/messages', { text: `load test ${opts.run} from ${u.i}` })),
      );
    }
    if (u.crewId && u.owner) {
      loops.push(
        every(60_000, () =>
          call(u, 'POST', `/crews/${u.crewId}/messages`, 'POST /crews/:id/messages (call)', {
            call: { kind: 'stocks', market: pick(ids.stocks), venue: 'jupiter', side: 'buy', sizeUsd: 25, entryPrice: null, note: `load test ${opts.run}` },
          }),
        ),
      );
    }
    await Promise.all(loops);
  }

  const progress = setInterval(() => {
    const total = [...stats.values()].reduce((a, s) => a + s.n, 0);
    const errs = [...stats.values()].reduce((a, s) => a + s.errors, 0);
    console.log(`  t+${Math.round((Date.now() - started) / 1000)}s  requests ${total}  errors ${errs}  in flight ${inFlight}`);
  }, 15_000);
  await Promise.all(users.map(runUser));
  clearInterval(progress);
  const wallS = (Date.now() - started) / 1000;

  // ---------------------------------------------------------------------------------------------------------- report
  const rows = [...stats.entries()].sort((a, b) => b[1].n - a[1].n);
  const total = rows.reduce((a, [, s]) => a + s.n, 0);
  const errors = rows.reduce((a, [, s]) => a + s.errors, 0);
  const cheap = rows.filter(([l]) => l !== HELD).flatMap(([, s]) => s.ms).sort((a, b) => a - b);
  const pad = (s, n) => String(s).padStart(n);
  console.log(`\n${'endpoint'.padEnd(40)}${pad('count', 7)}${pad('err%', 7)}${pad('p50', 7)}${pad('p95', 7)}${pad('p99', 7)}${pad('max', 7)}  codes`);
  const report = rows.map(([label, s]) => {
    const ms = [...s.ms].sort((a, b) => a - b);
    const r = { endpoint: label, count: s.n, errorRate: s.errors / s.n, p50: Math.round(pct(ms, 50)), p95: Math.round(pct(ms, 95)), p99: Math.round(pct(ms, 99)), max: Math.round(ms.at(-1) ?? 0), codes: Object.fromEntries(s.codes) };
    console.log(`${label.slice(0, 39).padEnd(40)}${pad(r.count, 7)}${pad((r.errorRate * 100).toFixed(2), 7)}${pad(r.p50, 7)}${pad(r.p95, 7)}${pad(r.p99, 7)}${pad(r.max, 7)}  ${Object.entries(r.codes).map(([c, n]) => `${c}:${n}`).join(' ')}`);
    return r;
  });
  // Requests per second and p95 in 15 s windows, to see whether latency climbs as the ramp completes.
  const windows = [];
  for (let t = 0; t < wallS; t += 15) {
    const inWin = timeline.filter(([s, , , l]) => s >= t && s < t + 15 && l !== HELD);
    const ms = inWin.map(([, m]) => m).sort((a, b) => a - b);
    windows.push({ fromS: t, rps: Math.round((inWin.length / 15) * 10) / 10, p95: Math.round(pct(ms, 95)), errors: inWin.filter(([, , ok]) => !ok).length });
  }
  const d = [...deliveries].sort((a, b) => a - b);
  const summary = {
    run: opts.run,
    at: new Date().toISOString(),
    targets: opts.targets,
    users: opts.users,
    rampS: opts.rampS,
    holdS: opts.holdS,
    screenS: opts.screenS,
    wallS: Math.round(wallS),
    requests: total,
    rps: Math.round((total / wallS) * 10) / 10,
    errorRate: total ? errors / total : 0,
    p50: Math.round(pct(cheap, 50)),
    p95: Math.round(pct(cheap, 95)),
    p99: Math.round(pct(cheap, 99)),
    peakInFlight,
    crewDelivery: { count: d.length, p50: Math.round(pct(d, 50)), p95: Math.round(pct(d, 95)), p99: Math.round(pct(d, 99)), max: Math.round(d.at(-1) ?? 0) },
    windows,
    endpoints: report,
    errorSamples: Object.fromEntries(samples),
  };
  console.log(`\nall: ${total} requests in ${summary.wallS}s (${summary.rps} req/s), errors ${(summary.errorRate * 100).toFixed(2)}%, non-held p50 ${summary.p50}ms p95 ${summary.p95}ms p99 ${summary.p99}ms, peak in flight ${peakInFlight}`);
  console.log(`crew post-to-reader (held reads): n ${d.length} p50 ${summary.crewDelivery.p50}ms p95 ${summary.crewDelivery.p95}ms max ${summary.crewDelivery.max}ms`);
  console.log(`15 s windows (rps/p95ms/errors): ${windows.map((w) => `${w.rps}/${w.p95}/${w.errors}`).join('  ')}`);
  for (const [k, v] of samples) console.log(`  first ${k}: ${v}`);
  if (opts.json) writeFileSync(opts.json, JSON.stringify(summary, null, 2));
  const slow = report.filter((r) => r.endpoint !== HELD && r.p95 > opts.p95Ms);
  const failed = summary.errorRate > opts.maxErrorRate;
  if (failed) console.error(`FAIL: error rate ${(summary.errorRate * 100).toFixed(2)}% above ${(opts.maxErrorRate * 100).toFixed(2)}%`);
  for (const r of slow) console.error(`FAIL: ${r.endpoint} p95 ${r.p95}ms above ${opts.p95Ms}ms`);
  process.exit(failed || slow.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e?.stack ?? e);
  process.exit(1);
});
