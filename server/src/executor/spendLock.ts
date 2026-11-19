/**
 * One buy at a time per wallet (2026-11-19).
 *
 * `guardAndSpend` reads what the wallet spent today, decides against the daily cap, signs and sends, and only then
 * records the spend. Two buys for the same wallet at the same moment — the agent's run and a tap on the phone, or two
 * executors sharing the database — both read the same total, both pass, and together go over the cap the person
 * signed. The on-chain delegation still bounds the whole allowance, but the daily cap is the app's own promise.
 *
 * A session advisory lock keyed on the wallet makes the check, the spend and the record one step for that wallet,
 * across every process on the database. It is held on its own connection and released with it if the process dies.
 * Sells and closes don't take it: they never count against the cap, and a stop-loss must never wait behind a buy.
 */
import type { Pool, PoolClient } from 'pg';
import { pool as defaultPool } from '../db/index.js';

export const spendLockKey = (walletId: string) => `spend:${walletId}`;

export async function withSpendLock<T>(walletId: string, run: () => Promise<T>, db: Pick<Pool, 'connect'> = defaultPool): Promise<T> {
  const client: PoolClient = await db.connect();
  const key = spendLockKey(walletId);
  let broken: Error | undefined;
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [key]);
    try {
      return await run();
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [key]).catch((e: unknown) => {
        // A connection that could not unlock is dropped, not reused: its lock goes with it.
        broken = e instanceof Error ? e : new Error(String(e));
      });
    }
  } finally {
    client.release(broken);
  }
}
