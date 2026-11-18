/**
 * A listed strategy's forward record as a hash chain (2026-11-18).
 *
 * Every signal is a row whose hash commits to its own body and to the previous row's hash, starting from a genesis
 * value derived from the strategy id. Changing, inserting or removing any signal changes every hash after it, so a
 * record that still verifies is the record as it was written — and once a head is anchored on Solana (`anchor.ts`), a
 * record that verifies against the anchor is the record as it stood at that slot.
 *
 * The body is public: entries and exits with the live price and its source, the size and leverage a follower needs to
 * act, and the listing's salted rules commitment. The rules themselves are never in it.
 */
import { createHash } from 'node:crypto';
import type pg from 'pg';
import { canonical } from '../audit/log.js';

export type SignalKind = 'listed' | 'entry' | 'exit' | 'unlisted';

export type SignalBody = {
  strategyId: string;
  seq: number;
  kind: SignalKind;
  /** ISO time the signal was made. */
  at: string;
  instrument: string;
  [field: string]: unknown;
};

export type SignalRow = { strategy_id: string; seq: number; kind: SignalKind; at: Date; body: SignalBody; prev_hash: string; hash: string };

export function genesisHash(strategyId: string): string {
  return createHash('sha256').update(`xorr-strategy-market:genesis:${strategyId}`).digest('hex');
}

export function signalHash(prevHash: string, body: SignalBody): string {
  return createHash('sha256').update(canonical([prevHash, body])).digest('hex');
}

export type ChainCheck =
  | { ok: true; length: number; head: string }
  | { ok: false; length: number; brokenAt: number; reason: string; head: string | null };

/** Recompute a chain from genesis. Rows must be in seq order. */
export function verifyChain(strategyId: string, rows: readonly Pick<SignalRow, 'seq' | 'body' | 'prev_hash' | 'hash'>[]): ChainCheck {
  let prev = genesisHash(strategyId);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.seq !== i + 1) return { ok: false, length: rows.length, brokenAt: r.seq, reason: `signal ${i + 1} is missing (found ${r.seq} in its place)`, head: null };
    if (r.body.seq !== r.seq || r.body.strategyId !== strategyId) {
      return { ok: false, length: rows.length, brokenAt: r.seq, reason: `signal ${r.seq}'s body names a different position or strategy`, head: null };
    }
    if (r.prev_hash !== prev) return { ok: false, length: rows.length, brokenAt: r.seq, reason: `signal ${r.seq} does not commit to signal ${r.seq - 1}`, head: null };
    const h = signalHash(prev, r.body);
    if (h !== r.hash) return { ok: false, length: rows.length, brokenAt: r.seq, reason: `signal ${r.seq}'s contents no longer match its hash`, head: null };
    prev = h;
  }
  return { ok: true, length: rows.length, head: prev };
}

/**
 * Append one signal, inside the caller's transaction. The strategy row is locked first, so two writers cannot both
 * read the same tail and fork the chain.
 */
export async function appendSignal(
  client: pg.PoolClient,
  strategyId: string,
  kind: SignalKind,
  fields: Omit<SignalBody, 'strategyId' | 'seq' | 'kind' | 'at'> & { at?: string },
): Promise<SignalRow> {
  await client.query(`SELECT id FROM market_strategies WHERE id = $1 FOR UPDATE`, [strategyId]);
  const tail = await client.query<{ seq: number; hash: string }>(
    `SELECT seq, hash FROM strategy_signals WHERE strategy_id = $1 ORDER BY seq DESC LIMIT 1`,
    [strategyId],
  );
  const seq = (tail.rows[0]?.seq ?? 0) + 1;
  const prev = tail.rows[0]?.hash ?? genesisHash(strategyId);
  const { at, ...rest } = fields;
  const body = { ...rest, strategyId, seq, kind, at: at ?? new Date().toISOString() } as SignalBody;
  // JSONB normalises the stored body; `canonical` sorts keys, so the hash is of the data, not of how it was stored.
  const roundTripped = JSON.parse(JSON.stringify(body)) as SignalBody;
  const hash = signalHash(prev, roundTripped);
  const res = await client.query<SignalRow>(
    `INSERT INTO strategy_signals (strategy_id, seq, kind, at, body, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [strategyId, seq, kind, body.at, JSON.stringify(roundTripped), prev, hash],
  );
  return res.rows[0]!;
}
