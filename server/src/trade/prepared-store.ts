/**
 * Prepared orders in Postgres (`prepared_orders`), shared by every API copy.
 *
 * A quote is prepared on whichever copy the proxy picked and sent through whichever copy it picks next, so nothing a
 * send depends on may live in one process. The row holds the order as prepared, an atomic one-time claim, and the
 * outcome every later retry is answered with. Rows are scoped to this executor's chain, like every other table.
 */
import { randomUUID } from 'node:crypto';
import { one, query } from '../db/index.js';
import { THIS_CHAIN } from '../db/chain-scope.js';

export type OrderKind = 'trade' | 'message' | 'cosigned';
export type StoredOrder<Body, Outcome> = {
  id: string;
  owner: string;
  body: Body;
  claimed: boolean;
  outcome: Outcome | null;
};

type Row = { id: string; owner: string; body: string; claimed: boolean; outcome: unknown };

/** Deletes every order past its expiry. Runs on every new order at most once a minute per copy, and on demand. */
export async function pruneExpiredOrders(): Promise<number> {
  lastPrune = Date.now();
  const rows = await query<{ id: string }>('DELETE FROM prepared_orders WHERE expires_at < now() RETURNING id');
  return rows.length;
}
let lastPrune = 0;

/** Stores a new order for `ttlMs`; refuses once the owner already holds `cap` live orders of this kind. */
export async function insertOrder(kind: OrderKind, owner: string, body: unknown, ttlMs: number, cap: number, full: string) {
  if (Date.now() - lastPrune > 60_000) await pruneExpiredOrders();
  const held = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM prepared_orders
      WHERE owner = $1 AND kind = $2 AND chain = ${THIS_CHAIN} AND expires_at > now()`,
    [owner, kind],
  );
  if ((held?.n ?? 0) >= cap) throw new Error(full);
  const id = randomUUID();
  await query(
    `INSERT INTO prepared_orders (id, kind, owner, body, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5::double precision / 1000))`,
    [id, kind, owner, JSON.stringify(body), ttlMs],
  );
  return id;
}

/** The live order with this id, or undefined once it expired, was pruned or was never made on this chain. */
export async function loadOrder<Body, Outcome>(kind: OrderKind, id: string): Promise<StoredOrder<Body, Outcome> | undefined> {
  const row = await one<Row>(
    `SELECT id, owner, body, claimed_at IS NOT NULL AS claimed, outcome FROM prepared_orders
      WHERE id = $1 AND kind = $2 AND chain = ${THIS_CHAIN} AND expires_at > now()`,
    [id, kind],
  );
  if (!row) return undefined;
  return { id: row.id, owner: row.owner, body: JSON.parse(row.body) as Body, claimed: row.claimed, outcome: (row.outcome ?? null) as Outcome | null };
}

/**
 * Claims the order for sending: true for exactly one caller across every copy, false for everyone after it.
 * `outcome` and `signature` are written in the same statement, so a reader never sees a claim without them.
 */
export async function claimOrder(id: string, fields: { signature?: string; outcome?: unknown } = {}): Promise<boolean> {
  const rows = await query(
    `UPDATE prepared_orders SET claimed_at = now(), signature = COALESCE($2, signature), outcome = COALESCE($3::jsonb, outcome)
      WHERE id = $1 AND claimed_at IS NULL AND expires_at > now() RETURNING id`,
    [id, fields.signature ?? null, fields.outcome === undefined ? null : JSON.stringify(fields.outcome)],
  );
  return rows.length === 1;
}

/** Records how a claimed order ended, and keeps the row readable for `keepMs` after that for status reads and retries. */
export async function settleOrder(id: string, outcome: unknown, keepMs: number): Promise<void> {
  await query(
    `UPDATE prepared_orders SET outcome = $2::jsonb,
            expires_at = GREATEST(expires_at, now() + make_interval(secs => $3::double precision / 1000))
      WHERE id = $1`,
    [id, JSON.stringify(outcome), keepMs],
  );
}

/** Waits for another copy to settle an order it claimed; undefined if it has not within `timeoutMs`. */
export async function awaitOutcome<Outcome>(kind: OrderKind, id: string, timeoutMs: number): Promise<Outcome | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (let wait = 100; ; wait = Math.min(wait * 2, 1_000)) {
    const order = await loadOrder<unknown, Outcome>(kind, id);
    if (order?.outcome) return order.outcome;
    if (!order || Date.now() + wait > deadline) return undefined;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

/** The settled outcome of the owner's order whose transaction has this signature. */
export async function outcomeBySignature<Outcome>(owner: string, signature: string): Promise<Outcome | undefined> {
  const row = await one<{ outcome: Outcome }>(
    `SELECT outcome FROM prepared_orders
      WHERE owner = $1 AND signature = $2 AND kind = 'trade' AND chain = ${THIS_CHAIN}
        AND expires_at > now() AND outcome IS NOT NULL LIMIT 1`,
    [owner, signature],
  );
  return row?.outcome;
}
