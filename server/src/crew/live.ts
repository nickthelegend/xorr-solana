/**
 * Crew rooms in real time, across every copy of the server (2026-11-13).
 *
 * The room polled every three seconds: a room open on three hundred phones was a hundred requests a second, nearly all
 * answering "nothing new", and a message still took up to three seconds to arrive. Now a read with `wait` holds until
 * the crew has something newer or the wait runs out, and a post wakes every held read at once.
 *
 * Across instances the wake travels through Postgres (`LISTEN crew_messages` / `pg_notify`), so a message posted on
 * one copy behind the load balancer reaches a reader held on another. No new service: the database already exists.
 * If the listening connection drops, held reads fall back to checking the table every two seconds until it is back,
 * so a lost listener costs latency, never a message.
 */
import pg from 'pg';
import { DATABASE_URL } from '../db/index.js';
import { log } from '../http/request-id.js';

const CHANNEL = 'crew_messages';
const FALLBACK_CHECK_MS = 2_000;
const RECONNECT_MS = 5_000;

const waiters = new Map<string, Set<() => void>>();
let listener: pg.Client | undefined;
let connecting: Promise<void> | undefined;
let listening = false;

function wake(crewId: string) {
  const set = waiters.get(crewId);
  if (!set) return;
  for (const f of [...set]) f();
}

async function connect(): Promise<void> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  client.on('notification', (n) => {
    if (n.channel === CHANNEL && n.payload) wake(n.payload);
  });
  client.on('error', (e) => {
    log.warn(`crew listener lost: ${e.message}`);
    listening = false;
    listener = undefined;
    void client.end().catch(() => undefined);
    setTimeout(() => void ensureListener(), RECONNECT_MS).unref?.();
  });
  await client.connect();
  await client.query(`LISTEN ${CHANNEL}`);
  listener = client;
  listening = true;
}

/** Start listening once per process, on first use. Never throws: a failure leaves the fallback check in charge. */
export async function ensureListener(): Promise<boolean> {
  if (listening) return true;
  if (!connecting) {
    connecting = connect()
      .catch((e: unknown) => {
        log.warn(`crew listener unavailable: ${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        connecting = undefined;
      });
  }
  await connecting;
  return listening;
}

/** Tell every copy of the server that this crew has a new message. */
export async function announce(crewId: string, run: (sql: string, params: unknown[]) => Promise<unknown>): Promise<void> {
  wake(crewId);
  await run(`SELECT pg_notify($1, $2)`, [CHANNEL, crewId]).catch(() => undefined);
}

/**
 * Wait until this crew may have something new, the time runs out, or the reader goes away.
 *
 * Resolves `true` when woken (or when the fallback check should run again) and `false` on timeout or abort. The
 * caller re-reads the table either way, so a spurious wake is a cheap extra query, never a wrong answer.
 */
export async function waitForCrew(crewId: string, ms: number, signal?: AbortSignal): Promise<boolean> {
  const live = await ensureListener();
  return new Promise<boolean>((resolve) => {
    let done = false;
    const set = waiters.get(crewId) ?? new Set();
    waiters.set(crewId, set);
    const finish = (woken: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      set.delete(onWake);
      if (set.size === 0) waiters.delete(crewId);
      signal?.removeEventListener('abort', onAbort);
      resolve(woken);
    };
    const onWake = () => finish(true);
    const onAbort = () => finish(false);
    set.add(onWake);
    // Without a listener, come back after a short while so the caller checks the table itself.
    const timer = setTimeout(() => finish(!live), live ? ms : Math.min(ms, FALLBACK_CHECK_MS));
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** For shutdown and tests. */
export async function stopListener(): Promise<void> {
  const l = listener;
  listener = undefined;
  listening = false;
  if (l) await l.end().catch(() => undefined);
}

/** How many reads are held right now, for /metrics. */
export function heldReads(): number {
  let n = 0;
  for (const s of waiters.values()) n += s.size;
  return n;
}
