/**
 * LIVE — scheduler leader election against a real Postgres (2026-11-13).
 *
 * Two processes' worth of locks on one name: exactly one leads, the other takes over when the leader stops or when its
 * session is killed out from under it, and `/ops/tick`'s per-tick lock is refused while a leader holds it.
 *
 * Needs only Postgres, not a running executor, so it runs without LIVE=1 (which would wait for a warm market cache):
 *   XORR_TEST_NO_ENV_FILE=1 DATABASE_URL=postgres://…/xorr_v2_loadtest XORR_CHAIN=solana-localnet \
 *     npx vitest run src/executor/leader.live.test.ts
 */
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool, query } from '../db/index.js';
import { LOCK_CLASS, LeaderLock, schedulerLockName, withSchedulerLock } from './leader.js';

const quiet = process.env.LEADER_DEBUG ? console : { info: () => undefined, warn: () => undefined };
const made: LeaderLock[] = [];

function lock(name: string, events: string[] = [], tag = '') {
  const l = new LeaderLock({
    name,
    retryMs: 150,
    log: quiet,
    onElected: () => void events.push(`elected${tag}`),
    onDeposed: (why) => void events.push(`deposed${tag}: ${why}`),
  });
  made.push(l);
  return l;
}

async function until(cond: () => boolean, ms = 5_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** How many sessions hold this lock right now, according to Postgres itself. */
async function holders(name: string): Promise<number> {
  const rows = await query<{ n: string }>(
    `SELECT count(*) AS n FROM pg_locks
      WHERE locktype = 'advisory' AND granted AND classid = $1::int::oid AND objid = hashtext($2)::oid AND objsubid = 2`,
    [LOCK_CLASS, name],
  );
  return Number(rows[0]?.n ?? 0);
}

afterEach(async () => {
  await Promise.all(made.splice(0).map((l) => l.stop()));
});
afterAll(async () => {
  await pool.end();
});

describe('the scheduler lock', () => {
  it('lets exactly one of two contenders lead', async () => {
    const name = `test:${randomUUID()}`;
    const a = lock(name);
    const b = lock(name);
    await Promise.all([a.start(), b.start()]);
    expect([a.isLeader(), b.isLeader()].filter(Boolean)).toHaveLength(1);
    expect(await holders(name)).toBe(1);
  });

  it('hands over when the leader stops, and the standby keeps it', async () => {
    const name = `test:${randomUUID()}`;
    const events: string[] = [];
    const a = lock(name, events, ' a');
    await a.start();
    const b = lock(name, events, ' b');
    await b.start();
    expect(a.isLeader()).toBe(true);
    expect(b.isLeader()).toBe(false);

    await a.stop();
    await until(() => b.isLeader());
    expect(events).toEqual(['elected a', 'elected b']);
    expect(await holders(name)).toBe(1);
  });

  it('stands the leader down when its session dies under it, and one process leads again', async () => {
    const name = `test:${randomUUID()}`;
    const events: string[] = [];
    const a = lock(name, events, ' a');
    await a.start();
    const b = lock(name, events, ' b');
    await b.start();
    expect(a.isLeader()).toBe(true);

    // What a crash or a lost network looks like from Postgres: the session is gone, and its lock with it.
    const killed = await query<{ ok: boolean }>(
      `SELECT pg_terminate_backend(pid) AS ok FROM pg_stat_activity WHERE application_name = $1 AND pid IN (
         SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND granted AND objid = hashtext($2)::oid)`,
      [`xorr-leader ${name}`, name],
    );
    expect(killed.map((r) => r.ok)).toEqual([true]);

    // The old leader notices and stands down; then exactly one of the two leads again. Usually the standby — but the
    // old leader reconnecting first and winning the free lock is just as correct, so either is accepted.
    await until(() => events.some((e) => e.startsWith('deposed a')));
    await until(() => a.isLeader() !== b.isLeader());
    expect(events[0]).toBe('elected a');
    await new Promise((r) => setTimeout(r, 500));
    expect([a.isLeader(), b.isLeader()].filter(Boolean)).toHaveLength(1);
    expect(await holders(name)).toBe(1);
  });

  it('tells a leader still starting up that it was stood down, so it does not go on to start the scheduler', async () => {
    const name = `test:${randomUUID()}`;
    let term: AbortSignal | undefined;
    let release!: () => void;
    const starting = new Promise<void>((r) => (release = r));
    let deposed = false;
    const a = new LeaderLock({
      name,
      retryMs: 150,
      log: quiet,
      // index.ts reconciles interrupted runs here before it starts the scheduler: an await the session can die during.
      onElected: async (signal?: AbortSignal) => {
        term = signal;
        await starting;
      },
      onDeposed: () => void (deposed = true),
    });
    made.push(a);
    const started = a.start();
    await until(() => a.isLeader());
    await query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1`, [`xorr-leader ${name}`]);
    await until(() => deposed);
    release();
    await started;
    // The term it was elected for is over; starting the scheduler now would tick beside whoever leads next.
    expect(term?.aborted).toBe(true);
  });

  it('refuses an external tick while a scheduler leads, and allows it once the lock is free', async () => {
    const leader = lock(schedulerLockName());
    await leader.start();
    expect(leader.isLeader()).toBe(true);

    let ran = 0;
    expect(await withSchedulerLock(async () => ++ran)).toEqual({ held: false });
    expect(ran).toBe(0);

    await leader.stop();
    expect(await withSchedulerLock(async () => ++ran)).toEqual({ held: true, value: 1 });
    // Given back afterwards: the next one gets it too.
    expect(await withSchedulerLock(async () => ++ran)).toEqual({ held: true, value: 2 });
    expect(await holders(schedulerLockName())).toBe(0);
  });
});
