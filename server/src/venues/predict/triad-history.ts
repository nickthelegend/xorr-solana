/**
 * A Triad market's chance over time, from its own fills on Solana (2026-11-18).
 *
 * Polymarket's market page leads with the chance chart; Triad serves no price history. Its program logs the market's
 * mark after every market order instead: `MarketOrderEvent` carries the hype and flop prices the market account holds
 * after the fill, and older program versions log only `PriceEvent`, whose hype and flop prices then sum to one dollar.
 * Resting limit orders and cancels move no mark and log neither.
 *
 * Reading every transaction is not possible on the public RPC (about one a second, and it refuses batches), so:
 *
 *   - a route asked for markets marks them wanted in `predict_mark_series` and answers with the marks stored;
 *   - the scheduler's leader takes the most recently wanted market, lists its signatures (up to 3,000, newest first),
 *     picks `SAMPLE` of them evenly through that list (always the newest ones too) and reads them a few a tick,
 *     keeping its place in `queue`, so a restart resumes;
 *   - once a market is read, a later pass reads only the transactions newer than the newest one read.
 *
 * Every mark is a real fill's logged mark at that transaction's block time. A sampled history skips fills between its
 * samples, and the route says how many transactions were read.
 */
import { PublicKey, type Connection } from '@solana/web3.js';
import { query } from '../../db/index.js';
import { mainnetConnection } from '../perps/shared.js';
import { PROGRAM, eventCoder, marketAddress } from './triad.js';

export type Mark = [unixSeconds: number, yesCents: number];
type Coder = ReturnType<typeof eventCoder>;

/** Transactions read on a market's first pass, spread evenly through its history. */
export const SAMPLE = 90;
/** The newest transactions always read on the first pass, so the line ends on recent fills. */
export const NEWEST = 12;
/** Signatures listed for the first pass: three pages of the RPC's 1,000. */
export const MAX_SIGNATURES = 3_000;
/** Transactions read in one scheduler tick (ticks are 30s apart). */
export const READS_PER_TICK = 18;
/** Pause between reads, so the sweep never bursts the public RPC beside someone's own reads. */
export const READ_GAP_MS = 450;
/** A read market is checked for new fills at most this often, while someone still wants it. */
export const REFRESH_MS = 15 * 60_000;
/** A market stays in the sweep while someone asked for it this recently. */
export const WANTED_MS = 30 * 60_000;
export const MAX_MARKETS = 8;
const MAX_POINTS = 160;
const ONE_DOLLAR = 1_000_000;

export const WINDOWS = { '1d': 86_400, '1w': 7 * 86_400, '1m': 30 * 86_400, all: null } as const;
export type Window = keyof typeof WINDOWS;

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(typeof v === 'object' && 'toString' in (v as object) ? (v as { toString(): string }).toString() : v);
  return Number.isFinite(n) ? n : null;
};

/**
 * The market's mark after this transaction, in cents, or null when the transaction moved none (a resting order, a
 * cancel, a deposit). Only data logged while Triad's program was the one running is decoded, and only events naming
 * this market count, so another program's log or an event an older program version laid out differently never
 * becomes a point. Pure.
 */
export function markFromLogs(logs: readonly string[], marketId: string, coder: Pick<Coder, 'decode'>): number | null {
  const program = PROGRAM.toBase58();
  const stack: string[] = [];
  let fromOrder: number | null = null;
  let fromPrice: number | null = null;
  for (const line of logs) {
    const invoke = /^Program (\w+) invoke \[\d+\]$/.exec(line);
    if (invoke) {
      stack.push(invoke[1]!);
      continue;
    }
    if (/^Program \w+ (success|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    if (stack.at(-1) !== program || !line.startsWith('Program data: ')) continue;
    type Decoded = { name: string; data: Record<string, unknown> };
    let event: Decoded | null;
    try {
      event = coder.decode(line.slice('Program data: '.length)) as Decoded | null;
    } catch {
      continue;
    }
    if (!event) continue;
    const name = event.name.replace(/^./, (c) => c.toUpperCase());
    const d = event.data;
    if (String(num(d.market_id ?? d.marketId)) !== marketId) continue;
    const hype = num(d.hype_price ?? d.hypePrice),
      flop = num(d.flop_price ?? d.flopPrice);
    if (hype == null || hype <= 0 || hype >= ONE_DOLLAR) continue;
    if (name === 'MarketOrderEvent') fromOrder = hype;
    // A PriceEvent whose sides sum to a dollar is the mark; one with a single side is that order's own fill price.
    else if (name === 'PriceEvent' && flop != null && Math.abs(hype + flop - ONE_DOLLAR) <= 2_000) fromPrice = hype;
  }
  const mark = fromOrder ?? fromPrice;
  return mark == null ? null : Math.round(mark / 100) / 100;
}

/** `count` indices spread evenly through `length` items, plus the newest `newest`, newest first. Pure. */
export function sampleIndices(length: number, count = SAMPLE, newest = NEWEST): number[] {
  if (length <= count + newest) return Array.from({ length }, (_, i) => i);
  const picked = new Set<number>(Array.from({ length: newest }, (_, i) => i));
  const step = (length - 1) / (count - 1);
  for (let i = 0; i < count; i++) picked.add(Math.round(i * step));
  return [...picked].sort((a, b) => a - b);
}

/** The marks inside `window` ending now, carried in from the last mark before it, thinned to MAX_POINTS. Pure. */
export function windowMarks(marks: readonly Mark[], window: Window, nowSec: number): Mark[] {
  const span = WINDOWS[window];
  const sorted = [...marks].sort((a, b) => a[0] - b[0]);
  let inside: Mark[] = sorted;
  if (span != null) {
    const since = nowSec - span;
    const before = sorted.filter((m) => m[0] < since).at(-1);
    inside = sorted.filter((m) => m[0] >= since);
    // The chance did not start at the window's edge: it was the last mark before it, held until the next fill.
    if (before) inside = [[since, before[1]], ...inside];
  }
  if (inside.length <= MAX_POINTS) return inside;
  const step = (inside.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => inside[Math.round(i * step)]!);
}

export type HistoryAnswer = {
  window: Window;
  series: Record<
    string,
    {
      marks: Mark[];
      /** Transactions read for this market so far, and whether the first pass is done. */
      examined: number;
      complete: boolean;
      refreshedAt: string | null;
    }
  >;
  /** Markets asked for that have no marks read yet: queued for the sweep. */
  pending: string[];
  source: 'Triad fills on Solana: the mark logged by MarketOrderEvent / PriceEvent at each sampled transaction';
};
const SOURCE = 'Triad fills on Solana: the mark logged by MarketOrderEvent / PriceEvent at each sampled transaction' as const;

const marketKey = (id: string) => {
  if (!/^\d{1,16}$/.test(id)) throw new Error('Triad market IDs are integers');
  return id;
};

/** Mark `markets` wanted and answer with their stored marks. */
export async function requestHistory(markets: string[], window: Window, now = Date.now()): Promise<HistoryAnswer> {
  const keys = [...new Set(markets)].slice(0, MAX_MARKETS).map(marketKey);
  if (!keys.length) return { window, series: {}, pending: [], source: SOURCE };
  // At most one write per market a minute, however many viewers poll.
  await query(
    `INSERT INTO predict_mark_series (venue, market, requested_at) SELECT 'triad', unnest($1::text[]), now()
     ON CONFLICT (venue, market) DO UPDATE SET requested_at = now()
       WHERE predict_mark_series.requested_at < now() - interval '1 minute'`,
    [keys],
  );
  const rows = await query<{ market: string; marks: Mark[]; examined: number; backfilled_at: Date | null; refreshed_at: Date | null }>(
    `SELECT market, marks, examined, backfilled_at, refreshed_at FROM predict_mark_series
      WHERE venue = 'triad' AND market = ANY($1)`,
    [keys],
  );
  const series: HistoryAnswer['series'] = {};
  for (const r of rows) {
    if (!r.marks.length) continue;
    series[r.market] = {
      marks: windowMarks(r.marks, window, Math.floor(now / 1000)),
      examined: r.examined,
      complete: !!r.backfilled_at,
      refreshedAt: r.refreshed_at ? new Date(r.refreshed_at).toISOString() : null,
    };
  }
  return { window, series, pending: keys.filter((k) => !series[k]), source: SOURCE };
}

async function signatures(connection: Connection, address: PublicKey, until?: string) {
  const out: { signature: string; blockTime?: number | null; err: unknown }[] = [];
  let before: string | undefined;
  while (out.length < MAX_SIGNATURES) {
    const page = await connection.getSignaturesForAddress(address, { limit: 1000, before, until }, 'confirmed');
    out.push(...page);
    if (page.length < 1000 || until) break;
    before = page.at(-1)!.signature;
  }
  return out;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
let sweeping = false;

/**
 * One tick's reading: continue the most recently wanted market's pass, or start one (a first pass, or new transactions
 * on a market read before). At most READS_PER_TICK transaction reads; a 429 ends the tick and the market waits five
 * minutes.
 */
export async function historySweep(): Promise<{ market: string | null; read: number; marks: number }> {
  if (sweeping) return { market: null, read: 0, marks: 0 };
  sweeping = true;
  let market: string | null = null;
  let read = 0;
  let found = 0;
  try {
    const due = await query<{ market: string; queue: string[] | null; newest_sig: string | null; backfilled_at: Date | null }>(
      `SELECT market, queue, newest_sig, backfilled_at FROM predict_mark_series
        WHERE venue = 'triad' AND requested_at > now() - make_interval(secs => $1)
          AND (failed_at IS NULL OR failed_at < now() - interval '5 minutes')
          AND (queue IS NOT NULL OR backfilled_at IS NULL
               OR refreshed_at IS NULL OR refreshed_at < now() - make_interval(secs => $2))
        ORDER BY (queue IS NOT NULL) DESC, (backfilled_at IS NULL) DESC, requested_at DESC
        LIMIT 1`,
      [WANTED_MS / 1000, REFRESH_MS / 1000],
    );
    const row = due[0];
    if (!row) return { market, read, marks: found };
    market = row.market;
    const connection = await mainnetConnection('TRIAD_RPC');
    let queue = row.queue;
    let newest = row.newest_sig;
    if (!queue) {
      const sigs = (await signatures(connection, marketAddress(row.market), row.backfilled_at ? (newest ?? undefined) : undefined)).filter(
        (s) => !s.err,
      );
      // First pass: an even sample through its history. Later passes: the newest transactions since the last pass.
      queue = row.backfilled_at
        ? sigs.slice(0, READS_PER_TICK * 2).map((s) => s.signature)
        : sampleIndices(sigs.length).map((i) => sigs[i]!.signature);
      newest = sigs[0]?.signature ?? newest;
    }
    const coder = eventCoder();
    const fresh: Mark[] = [];
    let refused: string | null = null;
    while (queue.length && read < READS_PER_TICK) {
      const signature = queue[0]!;
      let tx;
      try {
        tx = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
      } catch (e) {
        // A refused read (the public RPC's 429) ends this tick but keeps what was read before it.
        refused = e instanceof Error ? e.message : String(e);
        break;
      }
      read += 1;
      queue = queue.slice(1);
      const mark = tx?.blockTime ? markFromLogs(tx.meta?.logMessages ?? [], row.market, coder) : null;
      if (mark != null && tx?.blockTime) fresh.push([tx.blockTime, mark]);
      if (queue.length) await pause(READ_GAP_MS);
    }
    found = fresh.length;
    const done = queue.length === 0;
    await query(
      `UPDATE predict_mark_series
          SET marks = (SELECT COALESCE(jsonb_agg(m ORDER BY (m->>0)::bigint), '[]'::jsonb)
                         FROM (SELECT DISTINCT ON ((m->>0)::bigint) m
                                 FROM jsonb_array_elements(marks || $2::jsonb) m
                                ORDER BY (m->>0)::bigint) x),
              queue = $3::jsonb, newest_sig = $4, examined = examined + $5,
              backfilled_at = CASE WHEN $6 AND backfilled_at IS NULL THEN now() ELSE backfilled_at END,
              refreshed_at = CASE WHEN $6 THEN now() ELSE refreshed_at END,
              last_error = $7, failed_at = CASE WHEN $7::text IS NULL THEN NULL ELSE now() END
        WHERE venue = 'triad' AND market = $1`,
      [row.market, JSON.stringify(fresh), done ? null : JSON.stringify(queue), newest, read, done, refused?.slice(0, 300) ?? null],
    );
    return { market, read, marks: found };
  } catch (e) {
    if (market) {
      const message = e instanceof Error ? e.message : String(e);
      await query(`UPDATE predict_mark_series SET last_error = $2, failed_at = now() WHERE venue = 'triad' AND market = $1`, [
        market,
        message.slice(0, 300),
      ]).catch(() => undefined);
    }
    throw e;
  } finally {
    sweeping = false;
  }
}
