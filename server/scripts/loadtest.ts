/**
 * Load test for the closed beta (2026-11-13): N signed-in people using the app at once, against one or more executors.
 *
 * Each virtual user is a separate dev-session identity (`xorr-dev.<address>`, `auth/devSession.ts`), so the server sees
 * N callers with N rate-limit buckets, exactly as it would see N phones. What each one does is what the app does on its
 * own while open — read from the client, not guessed:
 *
 *   GET  /health                       every 30 s   src/net/Reachability.tsx (HEARTBEAT_MS)
 *   GET  /crews/feed?limit=30&after=   every 20 s   src/crew/CallWatcher.tsx (POLL_MS)
 *   GET  /runs?limit=20                every 15 s   app/tools-home.tsx (TICKER_EVERY_MS)
 *   GET  /agents/last-look             every 12 s   src/notifications/useAgentTradeAlerts.ts (EVERY_MS)
 *   GET  /crews/:id/messages&wait=25   held reads   app/crew/[id]/index.tsx (WAIT_S), back to back for the share with a
 *                                                   chat open; reported on their own row and kept out of the p95 gate
 *   GET  a screen                      every ~45 s  /market/xstocks, /wallet/balance, /positions, /crews, /crews/:id,
 *                                                   /crews/leaderboard, /catchup — one at random, as people move around
 *   POST /crews/:id/messages           owners post a call every ~60 s; people in a chat say something every ~90 s
 *
 * Every user is in a crew (one owner per `--crew-size`), created and joined through the API during the ramp.
 *
 *   npx tsx scripts/loadtest.ts --targets http://localhost:8740 --users 321 --duration 120 --ramp 30 \
 *     --seed-db postgres://you@localhost:5432/xorr_v2_loadtest
 *
 * `--targets a,b` round-robins requests across several executors (what a load balancer does). `--seed-db` gives each
 * user a wallet row directly in a LOCAL test database; without it each user calls `POST /wallet/create`, which on a
 * test cluster also sends the new wallet its first-fee drip — only do that against a deployment meant for it.
 *
 * Exits 1 when the error rate is above `--max-error-rate` (default 0.01) or any endpoint's p95 is above `--p95-ms`
 * (default 1500). Plain fetch, no load-testing dependency.
 */
import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import pg from 'pg';

type Opts = {
  targets: string[];
  users: number;
  durationS: number;
  rampS: number;
  crewSize: number;
  chatShare: number;
  p95Ms: number;
  maxErrorRate: number;
  timeoutMs: number;
  seedDb?: string;
  json?: string;
  run: string;
};

function parseArgs(argv: string[]): Opts {
  const get = (k: string): string | undefined => {
    const i = argv.indexOf(`--${k}`);
    if (i >= 0) return argv[i + 1];
    const eq = argv.find((a) => a.startsWith(`--${k}=`));
    return eq?.slice(k.length + 3);
  };
  const num = (k: string, d: number): number => {
    const v = get(k);
    if (v === undefined) return d;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`--${k} must be a non-negative number, not "${v}"`);
    return n;
  };
  const targets = (get('targets') ?? 'http://localhost:8740').split(',').map((t) => t.trim().replace(/\/$/, '')).filter(Boolean);
  if (targets.length === 0) throw new Error('--targets needs at least one URL');
  return {
    targets,
    users: Math.max(1, Math.round(num('users', 321))),
    durationS: num('duration', 120),
    rampS: num('ramp', 30),
    crewSize: Math.max(2, Math.round(num('crew-size', 20))),
    chatShare: Math.min(1, num('chat-share', 0.25)),
    p95Ms: num('p95-ms', 1500),
    maxErrorRate: num('max-error-rate', 0.01),
    timeoutMs: num('timeout-ms', 30_000),
    seedDb: get('seed-db'),
    json: get('json'),
    // Distinct crew handles per run, so a rerun against the same database does not collide with the last one.
    run: get('run') ?? randomBytes(3).toString('hex'),
  };
}

// --------------------------------------------------------------------------------------------------------- statistics

type Stat = { n: number; errors: number; ms: number[]; codes: Map<string, number> };
const stats = new Map<string, Stat>();
let inFlight = 0;
let rr = 0;

function record(label: string, ms: number, code: string, ok: boolean): void {
  let s = stats.get(label);
  if (!s) stats.set(label, (s = { n: 0, errors: 0, ms: [], codes: new Map() }));
  s.n += 1;
  if (!ok) s.errors += 1;
  s.ms.push(ms);
  s.codes.set(code, (s.codes.get(code) ?? 0) + 1);
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
}

/** First error bodies per endpoint, so a failure says what it was instead of only that it happened. */
const samples = new Map<string, string>();

async function call(
  opts: Opts,
  token: string,
  method: 'GET' | 'POST',
  path: string,
  label: string,
  body?: unknown,
): Promise<{ status: number; json: unknown } | undefined> {
  const base = opts.targets[rr++ % opts.targets.length]!;
  const t0 = performance.now();
  inFlight += 1;
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    const text = await res.text();
    const ms = performance.now() - t0;
    // `/health` answers 503 with a full report when a critical dependency is down: that IS an error for the user.
    const ok = res.status < 400;
    record(label, ms, String(res.status), ok);
    if (!ok && !samples.has(`${label} ${res.status}`)) samples.set(`${label} ${res.status}`, text.slice(0, 240));
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, json };
  } catch (e) {
    const ms = performance.now() - t0;
    const code = e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network';
    record(label, ms, code, false);
    if (!samples.has(`${label} ${code}`)) samples.set(`${label} ${code}`, e instanceof Error ? e.message : String(e));
    return undefined;
  } finally {
    inFlight -= 1;
  }
}

// --------------------------------------------------------------------------------------------------------- users

/**
 * A stable, real Solana address per user index: the public key of a keypair seeded from the index. Same run, same people.
 * Random 32 bytes are not enough — about half are off the curve, and the server (rightly) cannot derive a token account
 * for those, so their balance reads failed in a way no real wallet can.
 */
function addressFor(i: number): string {
  return Keypair.fromSeed(createHash('sha256').update(`xorr-loadtest-user-${i}`).digest()).publicKey.toBase58();
}

type User = { i: number; token: string; address: string; crewId?: string; owner: boolean; chatOpen: boolean; lastFeedId?: number; lastMsgId?: number };

/** The beta code the load-test users are seated with: ten characters of the code alphabet (`beta_invites_code_check`). */
const LOADTEST_CODE = 'QADTESTXYZ';

async function seedWallets(url: string, users: User[]): Promise<void> {
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    throw new Error(`--seed-db writes rows directly and only accepts a local database, not ${host}`);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const cluster = process.env.XORR_CHAIN ?? 'solana-localnet';
    for (let k = 0; k < users.length; k += 200) {
      const batch = users.slice(k, k + 200);
      const values = batch.map((_, j) => `(gen_random_uuid(), $${j * 2 + 1}, $${j * 2 + 2}, 'embedded', '${cluster}')`);
      await client.query(
        `INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ${values.join(',')} ON CONFLICT DO NOTHING`,
        batch.flatMap((u) => [`did:xorr-dev:${u.address}`, u.address]),
      );
    }
    /*
     * And a seat in the closed beta, so a server with `XORR_BETA_GATE=1` (the real beta) lets them in. One code
     * labelled `load test`, used once per user; existing members are left alone.
     */
    await client.query(
      `INSERT INTO beta_invites (code, created_by, label, max_uses, uses) VALUES ($1, 'loadtest', 'load test', 100000, 0)
       ON CONFLICT (code) DO NOTHING`,
      [LOADTEST_CODE],
    );
    for (let k = 0; k < users.length; k += 200) {
      const batch = users.slice(k, k + 200);
      const values = batch.map((_, j) => `($${j * 2 + 1}, $${j * 2 + 2}, '${LOADTEST_CODE}')`);
      const { rowCount } = await client.query(
        `INSERT INTO beta_members (user_id, wallet, code) VALUES ${values.join(',')} ON CONFLICT DO NOTHING`,
        batch.flatMap((u) => [`did:xorr-dev:${u.address}`, u.address]),
      );
      await client.query(`UPDATE beta_invites SET uses = uses + $2 WHERE code = $1`, [LOADTEST_CODE, rowCount ?? 0]);
    }
  } finally {
    await client.end();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms: number) => ms * (0.85 + Math.random() * 0.3);

/** The app's hold (app/crew/[id]/index.tsx WAIT_S). A held read is slow on purpose, so it is not held to `--p95-ms`. */
const HELD_WAIT_S = 25;
const HELD_LABEL = 'GET /crews/:id/messages (held)';
/** Milliseconds from a message's `createdAt` to a held read in another session returning it. */
const deliveries: number[] = [];

const SCREENS = ['/market/xstocks', '/wallet/balance', '/positions', '/crews?scope=mine', '/crews/leaderboard', 'crew', '/catchup'];

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const users: User[] = Array.from({ length: opts.users }, (_, i) => {
    const address = addressFor(i);
    return {
      i,
      address,
      token: `xorr-dev.${address}`,
      owner: i % opts.crewSize === 0,
      chatOpen: Math.random() < opts.chatShare,
    };
  });
  const crews = new Map<number, Promise<string | undefined>>();

  console.log(
    `load test ${opts.run}: ${opts.users} users over ${opts.targets.join(', ')} — ramp ${opts.rampS}s, hold ${opts.durationS}s`,
  );
  if (opts.seedDb) {
    await seedWallets(opts.seedDb, users);
    console.log(`  wallets and beta seats seeded directly in ${new URL(opts.seedDb).pathname.slice(1)}`);
  }

  const started = Date.now();
  const endAt = started + (opts.rampS + opts.durationS) * 1000;
  const live = () => Date.now() < endAt;

  /** Sleep, but never past the end of the run. */
  const nap = (ms: number) => sleep(Math.max(0, Math.min(ms, endAt - Date.now())));

  /** One repeating behaviour: first fire at a random point in its period (phones are not in step), then every period. */
  async function every(periodMs: number, fn: () => Promise<void>): Promise<void> {
    await nap(Math.random() * periodMs);
    while (live()) {
      await fn();
      await nap(jitter(periodMs));
    }
  }

  async function runUser(u: User): Promise<void> {
    await sleep((u.i / opts.users) * opts.rampS * 1000);
    if (!opts.seedDb) await call(opts, u.token, 'POST', '/wallet/create', 'POST /wallet/create', {});

    // Join (or make) this user's crew — what someone does on their first open of the beta.
    const k = Math.floor(u.i / opts.crewSize);
    if (u.owner) {
      const made = (async () => {
        const res = await call(opts, u.token, 'POST', '/crews', 'POST /crews', {
          handle: `lt${opts.run}_${k}`.slice(0, 20),
          name: `Load test ${k}`,
          privacy: 'public',
        });
        return (res?.json as { crew?: { id?: string } } | undefined)?.crew?.id;
      })();
      crews.set(k, made);
      u.crewId = await made;
    } else {
      // The owner is user k*crewSize, who started earlier in the ramp.
      for (let tries = 0; !crews.has(k) && tries < 100; tries++) await sleep(100);
      const id = await crews.get(k);
      if (id) {
        await call(opts, u.token, 'POST', `/crews/${id}/join`, 'POST /crews/:id/join', {});
        u.crewId = id;
      }
    }

    const loops: Promise<void>[] = [
      every(30_000, async () => void (await call(opts, u.token, 'GET', '/health', 'GET /health'))),
      every(20_000, async () => {
        const after = u.lastFeedId != null ? `&after=${u.lastFeedId}` : '';
        const res = await call(opts, u.token, 'GET', `/crews/feed?limit=30${after}`, 'GET /crews/feed');
        const calls = (res?.json as { calls?: { id: number }[] } | undefined)?.calls ?? [];
        if (calls.length) u.lastFeedId = Math.max(u.lastFeedId ?? 0, ...calls.map((c) => c.id));
      }),
      every(15_000, async () => void (await call(opts, u.token, 'GET', '/runs?limit=20', 'GET /runs'))),
      every(12_000, async () => void (await call(opts, u.token, 'GET', '/agents/last-look', 'GET /agents/last-look'))),
      every(45_000, async () => {
        let path = SCREENS[Math.floor(Math.random() * SCREENS.length)]!;
        if (path === 'crew') {
          if (!u.crewId) return;
          path = `/crews/${u.crewId}`;
        }
        const label = `GET ${path.replace(u.crewId ?? '§', ':id').split('?')[0]}`;
        await call(opts, u.token, 'GET', path, label);
      }),
    ];
    if (u.crewId && u.chatOpen) {
      loops.push(
        (async () => {
          // The room as app/crew/[id]/index.tsx runs it: one plain read on open, then one held read after another.
          await nap(Math.random() * 3_000);
          while (live()) {
            const held = u.lastMsgId != null;
            const path = `/crews/${u.crewId}/messages?limit=50${held ? `&after=${u.lastMsgId}&wait=${HELD_WAIT_S}` : ''}`;
            const t0 = Date.now();
            const res = await call(opts, u.token, 'GET', path, held ? HELD_LABEL : 'GET /crews/:id/messages');
            const msgs = (res?.json as { messages?: { id: number; createdAt?: string; author?: { wallet?: string } }[] } | undefined)
              ?.messages;
            if (msgs?.length) {
              u.lastMsgId = Math.max(u.lastMsgId ?? 0, ...msgs.map((m) => m.id));
              // Post-to-screen time for what someone else said: the number a held read exists to make small.
              if (held) {
                for (const m of msgs) {
                  if (m.createdAt && m.author?.wallet !== u.address) deliveries.push(Date.now() - Date.parse(m.createdAt));
                }
              }
            }
            // No message seen yet (an empty room) or a failed read: the app waits three seconds and reads plainly again.
            if (!res || res.status >= 400 || u.lastMsgId == null) await nap(3_000);
            else if (Date.now() - t0 < 1_500) await nap(1_500);
          }
        })(),
        every(90_000, async () =>
          void (await call(opts, u.token, 'POST', `/crews/${u.crewId}/messages`, 'POST /crews/:id/messages', {
            text: `load test ${opts.run} from user ${u.i}`,
          })),
        ),
      );
    }
    if (u.crewId && u.owner) {
      loops.push(
        every(60_000, async () =>
          void (await call(opts, u.token, 'POST', `/crews/${u.crewId}/messages`, 'POST /crews/:id/messages (call)', {
            call: { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', entryPrice: null, note: `load test ${opts.run}` },
          })),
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

  await Promise.all(users.map((u) => runUser(u)));
  clearInterval(progress);
  const wallS = (Date.now() - started) / 1000;

  // ------------------------------------------------------------------------------------------------------- report
  const rows = [...stats.entries()].sort((a, b) => b[1].n - a[1].n);
  const total = rows.reduce((a, [, s]) => a + s.n, 0);
  const errors = rows.reduce((a, [, s]) => a + s.errors, 0);
  // Overall latency is for answers people wait on; a held read is slow by design and reported on its own row.
  const all = rows.filter(([label]) => label !== HELD_LABEL).flatMap(([, s]) => s.ms).sort((a, b) => a - b);
  const delivered = [...deliveries].sort((a, b) => a - b);
  const pad = (s: string | number, n: number) => String(s).padStart(n);
  console.log(`\n${'endpoint'.padEnd(36)}${pad('count', 8)}${pad('err%', 8)}${pad('p50', 8)}${pad('p95', 8)}${pad('p99', 8)}${pad('max', 8)}  codes`);
  const report = rows.map(([label, s]) => {
    const ms = [...s.ms].sort((a, b) => a - b);
    const r = {
      endpoint: label,
      count: s.n,
      errorRate: s.errors / s.n,
      p50: Math.round(pct(ms, 50)),
      p95: Math.round(pct(ms, 95)),
      p99: Math.round(pct(ms, 99)),
      max: Math.round(ms[ms.length - 1] ?? 0),
      codes: Object.fromEntries(s.codes),
    };
    console.log(
      `${label.padEnd(36)}${pad(r.count, 8)}${pad((r.errorRate * 100).toFixed(2), 8)}${pad(r.p50, 8)}${pad(r.p95, 8)}${pad(r.p99, 8)}${pad(r.max, 8)}  ${Object.entries(r.codes).map(([c, n]) => `${c}:${n}`).join(' ')}`,
    );
    return r;
  });
  const summary = {
    run: opts.run,
    at: new Date().toISOString(),
    targets: opts.targets,
    users: opts.users,
    rampS: opts.rampS,
    holdS: opts.durationS,
    wallS: Math.round(wallS),
    requests: total,
    rps: Math.round((total / wallS) * 10) / 10,
    errorRate: total ? errors / total : 0,
    p50: Math.round(pct(all, 50)),
    p95: Math.round(pct(all, 95)),
    p99: Math.round(pct(all, 99)),
    crewDelivery: {
      count: delivered.length,
      p50: Math.round(pct(delivered, 50)),
      p95: Math.round(pct(delivered, 95)),
      p99: Math.round(pct(delivered, 99)),
      max: Math.round(delivered[delivered.length - 1] ?? 0),
    },
    endpoints: report,
    errorSamples: Object.fromEntries(samples),
  };
  console.log(
    `\nall: ${total} requests in ${summary.wallS}s (${summary.rps} req/s), errors ${(summary.errorRate * 100).toFixed(2)}%, p50 ${summary.p50}ms p95 ${summary.p95}ms p99 ${summary.p99}ms`,
  );
  const d = summary.crewDelivery;
  console.log(`crew message post-to-reader (held reads, other people's messages): n ${d.count} p50 ${d.p50}ms p95 ${d.p95}ms p99 ${d.p99}ms max ${d.max}ms`);
  for (const [k, v] of samples) console.log(`  first ${k}: ${v}`);
  if (opts.json) writeFileSync(opts.json, JSON.stringify(summary, null, 2));

  const slow = report.filter((r) => r.endpoint !== HELD_LABEL && r.p95 > opts.p95Ms);
  const failed = summary.errorRate > opts.maxErrorRate;
  if (failed) console.error(`FAIL: error rate ${(summary.errorRate * 100).toFixed(2)}% is above ${(opts.maxErrorRate * 100).toFixed(2)}%`);
  for (const r of slow) console.error(`FAIL: ${r.endpoint} p95 ${r.p95}ms is above ${opts.p95Ms}ms`);
  process.exit(failed || slow.length ? 1 : 0);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
