/**
 * One scheduler, however many processes run one (2026-11-13).
 *
 * The strategy runs are safe on N schedulers — each is claimed on a unique period key — but the sweeps around them are
 * not obviously so: alerts, the autonomous agent, snapshots, observations and anchors would all run once per process,
 * two delegates' worth of transactions would contend for the same accounts, and every notification would go out twice.
 * `XORR_ROLE` keeps the scheduler off the API replicas; this makes it impossible for two schedulers to tick at once
 * even when a deploy overlaps two workers or someone starts a second `all` by mistake.
 *
 * A Postgres SESSION advisory lock on a dedicated connection, held for as long as this process leads. Postgres releases
 * it the moment that session ends — a crash, a kill -9, a lost network — so a standby that keeps trying takes over
 * within one retry interval without anyone cleaning up. The leader checks its own connection on the same interval and
 * stops ticking as soon as it cannot prove the session is alive.
 *
 * Needs a DIRECT connection: a transaction-mode pooler (Neon's `-pooler` host, Supabase's port 6543, PgBouncer) hands
 * each statement a different server session, so a session lock taken through one is meaningless. `db/index.ts`
 * prefers `DATABASE_URL_UNPOOLED` for exactly this kind of reason, and this uses the same URL.
 */
import pg from 'pg';
import { DATABASE_URL, pool } from '../db/index.js';
import { ON_SOLANA, activeClusterKey } from '../solana/clusters.js';
import { CHAIN_KEY as EVM_CHAIN_KEY } from '../evm/chains.js';

/** First half of the two-int lock key: "XORR" in ASCII, so it is recognisable in `pg_locks`. */
export const LOCK_CLASS = 0x584f5252;

/** The scheduler's lock name: one leader per chain, so two deployments on different chains sharing a database each get one. */
export function schedulerLockName(): string {
  return `scheduler:${ON_SOLANA ? activeClusterKey() : EVM_CHAIN_KEY}`;
}

type Logger = { info: (...a: unknown[]) => void; warn: (...a: unknown[]) => void };

export type LeaderOptions = {
  /** Which lock. Processes with the same name compete; different names do not. */
  name: string;
  connectionString?: string;
  /** How often a standby retries and a leader re-checks its session. */
  retryMs?: number;
  /** Client-side bound on each lock query, so a half-open connection cannot hang the check. */
  queryTimeoutMs?: number;
  /**
   * Called once per term of leadership. `term` aborts the moment that term ends (the session died, or `stop()`), so work
   * started after an await inside here can check it: a leader stood down while it was still starting up must not go on
   * to start the scheduler beside whoever leads next.
   */
  onElected?: (term: AbortSignal) => void | Promise<void>;
  onDeposed?: (reason: string) => void;
  log?: Logger;
};

export class LeaderLock {
  private client: pg.Client | undefined;
  private leader = false;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempting: Promise<void> | undefined;
  /** Aborted when the current term of leadership ends. */
  private term: AbortController | undefined;
  private readonly retryMs: number;
  private readonly queryTimeoutMs: number;
  private readonly log: Logger;

  constructor(private readonly opts: LeaderOptions) {
    this.retryMs = opts.retryMs ?? 15_000;
    this.queryTimeoutMs = opts.queryTimeoutMs ?? 5_000;
    this.log = opts.log ?? console;
  }

  isLeader(): boolean {
    return this.leader;
  }

  /** Try now, then keep trying (or keep checking) every `retryMs` until `stop()`. */
  start(): Promise<void> {
    this.stopped = false;
    return this.attemptOnce();
  }

  /** One attempt: a standby tries for the lock, a leader proves its session is still alive. */
  attemptOnce(): Promise<void> {
    if (!this.attempting) {
      this.attempting = this.attempt().finally(() => {
        this.attempting = undefined;
        this.schedule();
      });
    }
    return this.attempting;
  }

  private schedule(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.attemptOnce(), this.retryMs);
    // Never the reason a process stays alive: the HTTP server or the scheduler interval is.
    this.timer.unref?.();
  }

  private async connect(): Promise<pg.Client> {
    const client = new pg.Client({
      connectionString: this.opts.connectionString ?? DATABASE_URL,
      keepAlive: true,
      connectionTimeoutMillis: this.queryTimeoutMs,
      query_timeout: this.queryTimeoutMs,
      application_name: `xorr-leader ${this.opts.name}`,
    });
    // A session that dies takes the lock with it; this process must stop acting as leader the moment it notices.
    client.on('error', (e) => this.lose(client, `lock connection error: ${e.message}`));
    client.on('end', () => this.lose(client, 'lock connection closed'));
    await client.connect();
    return client;
  }

  private async attempt(): Promise<void> {
    if (this.stopped) return;
    try {
      if (!this.client) this.client = await this.connect();
      const client = this.client;
      if (this.leader) {
        // Still our session? Then still our lock: Postgres only releases a session lock with the session.
        await client.query('SELECT 1');
        return;
      }
      const { rows } = await client.query<{ ok: boolean }>(
        'SELECT pg_try_advisory_lock($1::int, hashtext($2)) AS ok',
        [LOCK_CLASS, this.opts.name],
      );
      if (rows[0]?.ok && !this.stopped && this.client === client) {
        this.leader = true;
        const term = new AbortController();
        this.term = term;
        this.log.info(`[leader] ${this.opts.name}: this process now leads (pid ${process.pid})`);
        await this.opts.onElected?.(term.signal);
      }
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      if (this.client) this.lose(this.client, `lock check failed: ${reason}`);
      else this.log.warn(`[leader] ${this.opts.name}: cannot reach Postgres for the lock (${reason}); retrying in ${this.retryMs}ms`);
    }
  }

  /** The session is gone or unprovable: stop leading at once and open a fresh connection on the next attempt. */
  private lose(client: pg.Client, reason: string): void {
    if (this.client !== client) return;
    this.client = undefined;
    client.removeAllListeners('end');
    client.on('error', () => undefined);
    void client.end().catch(() => undefined);
    if (this.leader) {
      this.leader = false;
      this.endTerm();
      this.log.warn(`[leader] ${this.opts.name}: leadership lost (${reason})`);
      this.opts.onDeposed?.(reason);
    }
  }

  private endTerm(): void {
    this.term?.abort();
    this.term = undefined;
  }

  /** Give the lock back and stop competing. Call after the work it guards has drained. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.attempting?.catch(() => undefined);
    const client = this.client;
    this.client = undefined;
    if (!client) return;
    client.removeAllListeners('end');
    client.on('error', () => undefined);
    const wasLeader = this.leader;
    this.leader = false;
    this.endTerm();
    if (wasLeader) {
      await client
        .query('SELECT pg_advisory_unlock($1::int, hashtext($2))', [LOCK_CLASS, this.opts.name])
        .catch(() => undefined);
      this.log.info(`[leader] ${this.opts.name}: released`);
    }
    await client.end().catch(() => undefined);
  }
}

/**
 * Run `fn` only if no other process holds the scheduler lock right now — for `POST /ops/tick`, the scheduler on a host
 * with no long-running process. The lock is taken on one pooled session for the length of the tick and given back on
 * the same session; a worker holding it for its lifetime means the external tick is refused, not doubled.
 */
export async function withSchedulerLock<T>(fn: () => Promise<T>): Promise<{ held: true; value: T } | { held: false }> {
  const name = schedulerLockName();
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::int, hashtext($2)) AS ok', [
      LOCK_CLASS,
      name,
    ]);
    if (!rows[0]?.ok) return { held: false };
    try {
      return { held: true, value: await fn() };
    } finally {
      await client.query('SELECT pg_advisory_unlock($1::int, hashtext($2))', [LOCK_CLASS, name]).catch(() => undefined);
    }
  } finally {
    // Destroyed rather than returned: ending the session is the one release that cannot fail to give the lock back.
    client.release(true);
  }
}
