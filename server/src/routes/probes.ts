/**
 * Load-balancer probes (2026-11-13): `/livez` and `/readyz`.
 *
 * `/health` probes Postgres, the chain RPC, the fee payer's balance, Pyth and Tessera on every call. That is the right
 * answer for a person or the app asking "is everything working", and the wrong one for a load balancer asking every few
 * seconds per instance: it spends RPC quota, and it would pull every instance out of rotation together the moment the
 * RPC wobbles, which turns a degraded app into no app. These two answer the questions a balancer actually asks.
 *
 * - `/livez`: is the process up? No I/O at all. A failing liveness check means "restart me".
 * - `/readyz`: should I get traffic? Postgres answers `SELECT 1` within `READYZ_DB_TIMEOUT_MS`, and the process is not
 *   draining. 503 from the moment SIGTERM arrives, so the balancer stops routing here before the server stops listening.
 *
 * Mounted ahead of every middleware in `app.ts` (no auth, no rate limit, no access-log line every five seconds), and
 * listed as public in `auth/middleware.ts` as well so the published public surface says so.
 */
import { Hono } from 'hono';
import pg from 'pg';
import { DATABASE_URL, intFromEnv, startupOptions } from '../db/index.js';
import { isDraining, roleFromEnv, schedulerState } from '../runtime/role.js';

export const probes = new Hono();

const READYZ_DB_TIMEOUT_MS = intFromEnv('READYZ_DB_TIMEOUT_MS', 2_000);
const started = Date.now();
const role = roleFromEnv();

/*
 * Its own single connection, not the shared pool. Under load the shared pool can be fully checked out for a moment;
 * a readiness probe queued behind it would fail and the balancer would pull a busy-but-healthy instance — and then the
 * next one — out of rotation. This asks only "can I reach the database", which is what readiness means.
 * One extra connection per instance; docs/INFRA.md counts it.
 */
let probePool: pg.Pool | undefined;
function probeDb(): pg.Pool {
  if (!probePool) {
    probePool = new pg.Pool({
      connectionString: DATABASE_URL,
      max: 1,
      options: startupOptions(READYZ_DB_TIMEOUT_MS),
      connectionTimeoutMillis: READYZ_DB_TIMEOUT_MS,
      idleTimeoutMillis: 60_000,
      application_name: 'xorr-readyz',
    });
    probePool.on('error', () => undefined); // a dropped idle probe connection is reopened by the next probe
  }
  return probePool;
}

/** Close the probe connection on shutdown, after the server has stopped answering. */
export async function closeProbes(): Promise<void> {
  await probePool?.end().catch(() => undefined);
  probePool = undefined;
}

probes.get('/livez', (c) => c.json({ ok: true, role, uptimeSec: Math.round((Date.now() - started) / 1000) }));

probes.get('/readyz', async (c) => {
  if (isDraining()) {
    return c.json({ ready: false, role, reason: 'draining: this instance is shutting down' }, 503);
  }
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      probeDb().query('SELECT 1'),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error(`postgres gave no answer in ${READYZ_DB_TIMEOUT_MS}ms`)), READYZ_DB_TIMEOUT_MS);
      }),
    ]);
    return c.json({ ready: true, role, scheduler: schedulerState(), dbMs: Date.now() - t0 });
  } catch (e) {
    return c.json(
      { ready: false, role, reason: `postgres: ${e instanceof Error ? e.message : String(e)}`, dbMs: Date.now() - t0 },
      503,
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
});
