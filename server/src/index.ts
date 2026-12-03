import { serve } from '@hono/node-server';
import 'dotenv/config';
import { app } from './app.js';
import { ON_SOLANA, activeClusterKey } from './solana/clusters.js';
import { connection as solanaConnection } from './solana/connection.js';
import { judgeMode } from './runtime/judge.js';
import { delegateKeypair } from './solana/keys.js';
import { warmMarketCache } from './routes/market.js';
import { startMirrorSchedule } from './routes/mirror.js';
import { log } from './http/request-id.js';
import { startScheduler, tickInProgress } from './executor/scheduler.js';
import { LeaderLock, schedulerLockName } from './executor/leader.js';
import { Hono } from 'hono';
import { probes, closeProbes } from './routes/probes.js';
import { beginDrain, roleFromEnv, runsScheduler, servesApi, setSchedulerState } from './runtime/role.js';
import { inFlightRuns } from './executor/run.js';
import { reconcileInterruptedRuns } from './executor/reconcile.js';
import { CHAIN_KEY, rpcUrl } from './evm/chains.js';
import { DELEGATION_ADDRESS, delegatePublicKey } from './evm/delegation.js';
import { DATABASE_URL, intFromEnv, pool } from './db/index.js';
import { withoutPassword } from './db/redact.js';

/**
 * The executor as a long-running Node process: the app from `app.ts`, plus the scheduler and the cache warm-up.
 *
 * `XORR_ROLE` (2026-11-13, `runtime/role.ts`): `all` (default) is everything in one process; `api` serves HTTP with no
 * scheduler or mirror, for copies behind a load balancer; `worker` runs the scheduler and serves only its probes.
 */
const role = roleFromEnv();
const port = Number(process.env.PORT ?? 8787);
/** A worker answers its health probes and nothing else: nobody routes user traffic to it. */
const workerHttp = new Hono();
workerHttp.route('/', probes);
const server = serve({ fetch: servesApi(role) ? app.fetch : workerHttp.fetch, port });

/*
 * Keep idle connections open longer than the load balancer does (2026-11-13). Node closes an idle keep-alive socket after
 * 5 s by default; a proxy that keeps its upstream connections longer (Caddy, Railway's edge) can send the next request
 * down a socket Node is closing at that instant, and the person gets a 502 for nothing. The proxy's idle timeout must be
 * the shorter one: infra/prod/Caddyfile keeps upstream connections 60 s. Headers must be allowed a little longer still,
 * or Node cuts a reused connection while it waits for the next request's headers.
 */
const KEEPALIVE_MS = intFromEnv('HTTP_KEEPALIVE_TIMEOUT_MS', 65_000);
{
  const http = server as import('node:http').Server;
  http.keepAliveTimeout = KEEPALIVE_MS;
  http.headersTimeout = KEEPALIVE_MS + 1_000;
}

/**
 * How long to keep serving after SIGTERM with `/readyz` already answering 503, so the load balancer's next health check
 * takes this instance out of rotation before it stops listening. 0 (the default) suits a single instance and Railway,
 * which moves traffic to the new deployment before it signals the old one; the compose stack sets it.
 */
const READY_GRACE_MS = intFromEnv('SHUTDOWN_READY_GRACE_MS', 0);

/**
 * Shut down without abandoning work.
 *
 * A SIGTERM in the middle of a run left the `strategy_runs` row claimed and never finished — the
 * period key means that period can never be retried, so the strategy silently skips a day and the
 * row sits `pending` forever. Draining first is the difference between a deploy costing nothing
 * and a deploy costing a user their scheduled buy.
 *
 * Bounded: a drain that never finishes is a process that never dies, and an orchestrator will kill
 * it less politely. Ten seconds is longer than any single fill has taken and shorter than the
 * grace period every scheduler gives.
 */
const DRAIN_MS = 10_000;
let shuttingDown = false;
/** The MongoDB copy's schedule, when this deployment has one (routes/mirror.ts). Declared here so shutdown can stop it. */
let stopMirror: (() => void) | undefined;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  // First: `/readyz` answers 503 from here on, so the load balancer stops sending new requests.
  beginDrain();
  log.info(`${signal} — draining for up to ${DRAIN_MS}ms${READY_GRACE_MS ? ` after a ${READY_GRACE_MS}ms readiness grace` : ''}`);

  stopSchedulerWork();
  if (READY_GRACE_MS > 0) await new Promise((r) => setTimeout(r, READY_GRACE_MS));
  server.close();

  const deadline = Date.now() + DRAIN_MS;
  while ((inFlightRuns() > 0 || tickInProgress()) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
  }
  const stranded = inFlightRuns();
  if (stranded > 0 || tickInProgress()) {
    log.warn(`${stranded} run(s) still in flight after ${DRAIN_MS}ms — exiting anyway`);
  }

  // Only now give the scheduler lock back: a standby that took it while this tick was still sending would overlap it.
  await leader?.stop().catch(() => undefined);
  await closeProbes();
  await pool.end().catch(() => undefined);
  log.info('stopped cleanly');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
console.log(`xorr executor on :${port} (role ${role})`);
console.log(`  db      ${withoutPassword(DATABASE_URL)}`);
if (ON_SOLANA) {
  // The EVM lines described a chain this process is not on (2026-09-19): the cluster and the SPL delegate key.
  console.log(`  chain    ${activeClusterKey()}`);
  if (judgeMode()) console.log('  mode     read-only judge');
  else console.log(`  delegate ${delegateKeypair().publicKey.toBase58()} (SPL)`);
} else {
  console.log(`  chain    ${CHAIN_KEY} ${rpcUrl}`);
  console.log(`  contract ${DELEGATION_ADDRESS}`);
  console.log(`  delegate ${delegatePublicKey}`);
}
console.log('  auth     Privy (every route except /health)');

/** Held so shutdown can stop it before draining; otherwise a tick starts a run mid-drain. */
let scheduler: NodeJS.Timeout | undefined;
let leader: LeaderLock | undefined;

/** Stop starting new scheduled work: the tick interval and the Mongo copy. Leadership itself is released later. */
function stopSchedulerWork(): void {
  if (scheduler) clearInterval(scheduler);
  scheduler = undefined;
  stopMirror?.();
  stopMirror = undefined;
}

/*
 * The scheduler, on the process that holds the lock (`executor/leader.ts`).
 *
 * Reconciling interrupted runs moved here from boot: it closes `pending` rows older than five minutes, which is the
 * scheduler's own housekeeping, and an API replica booting mid-deploy has no business closing rows the leader owns. The
 * Mongo copy follows the same lock, so N processes do not copy the database N times.
 */
if (!judgeMode() && runsScheduler(role)) {
  setSchedulerState('standby');
  leader = new LeaderLock({
    name: schedulerLockName(),
    retryMs: intFromEnv('SCHEDULER_LEADER_RETRY_MS', 15_000),
    log,
    onElected: async (term) => {
      if (shuttingDown || term.aborted) return;
      setSchedulerState('leader');
      /*
       * Heal anything the last shutdown could not. Before the scheduler starts, so a tick cannot race a row that is about
       * to be closed. Failures are logged and not fatal: a scheduler that refuses to start because it could not tidy up
       * is worse than one that starts with a few rows still untidy.
       */
      await reconcileInterruptedRuns().catch((e: unknown) =>
        log.error('reconcile failed:', e instanceof Error ? e.message : e),
      );
      // Stood down while reconciling: whoever leads next runs the scheduler, not this process as well.
      if (shuttingDown || term.aborted) return;
      stopSchedulerWork();
      scheduler = startScheduler();
      // Copy the database into MongoDB Atlas on a schedule, where a destination is configured.
      stopMirror = startMirrorSchedule();
    },
    onDeposed: () => {
      setSchedulerState(shuttingDown ? 'off' : 'standby');
      stopSchedulerWork();
    },
  });
  void leader.start();
} else {
  console.log(`  scheduler off (${role === 'api' ? 'XORR_ROLE=api' : 'SCHEDULER=off'})`);
}

// Populate the price and chart caches before anyone opens a screen. Every role: the tick reads them too.
warmMarketCache();
