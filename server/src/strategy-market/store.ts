/**
 * The Strategy Market's rows, and the one function that decides what a reader may see of them (2026-11-18).
 *
 * `view()` is the only place a strategy becomes a response, so the sealed-rules rule lives in exactly one spot: the
 * rules, their summary, the prompt, the backtest's trades and the walk-forward's tuned parameters are included only for
 * the author, or for anyone when the author listed it unsealed. The salt is never included for anyone.
 */
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { one, query } from '../db/index.js';
import type { BacktestReport } from './backtest.js';
import { forwardStats, type ForwardSignal, type ForwardStats } from './forward-stats.js';
import { instrumentLabel, type Rules } from './rules.js';
import type { Luck } from './luck.js';
import { marketFeePct } from './market-fee.js';
import { drawdownOf, tradeStatsOf, type TradeStats } from './report.js';

export type Price = { kind: 'monthly'; usdc: number } | { kind: 'performance'; pctOfProfit: number };

export type StrategyRow = {
  id: string;
  chain: string;
  author_user_id: string;
  author_agent_id: string | null;
  title: string;
  about: string | null;
  rules: Rules;
  rules_hash: string;
  summary: string;
  prompt: string | null;
  instrument_kind: 'xstock' | 'perp' | 'sol';
  instrument: string;
  timeframe: Rules['timeframe'];
  lineage_id: string;
  parent_id: string | null;
  status: 'draft' | 'listed' | 'unlisted';
  sealed: boolean;
  price: Price | null;
  commitment: string | null;
  salt: string | null;
  backtest: BacktestReport | null;
  backtest_rules_hash: string | null;
  backtested_at: Date | null;
  first_listed_at: Date | null;
  listed_at: Date | null;
  unlisted_at: Date | null;
  forward_state: ForwardState;
  created_at: Date;
  updated_at: Date;
};

/** What the forward runner remembers between ticks. */
export type ForwardState = {
  /** Open time of the last closed bar the entry rules were evaluated on. */
  lastBarT?: number;
  position?: { side: 'long' | 'short'; reference: number; peak: number; barsHeld: number; entrySeq: number; entryAt: string } | null;
  lastPrice?: number;
  lastPriceAt?: string;
  lastPriceSource?: string;
  lastError?: string | null;
};

export function newStrategyId(): string {
  return `ms_${randomBytes(9).toString('base64url')}`;
}

export async function strategyById(id: string, client?: pg.PoolClient): Promise<StrategyRow | undefined> {
  const sql = `SELECT * FROM market_strategies WHERE id = $1 AND chain = current_setting('xorr.chain_key')`;
  if (client) return (await client.query<StrategyRow>(sql, [id])).rows[0];
  return one<StrategyRow>(sql, [id]);
}

export async function insertStrategy(row: {
  id: string;
  authorUserId: string;
  authorAgentId?: string | null;
  title: string;
  rules: Rules;
  rulesHash: string;
  summary: string;
  prompt?: string | null;
  lineageId: string;
  parentId?: string | null;
}): Promise<StrategyRow> {
  return (await one<StrategyRow>(
    `INSERT INTO market_strategies (id, author_user_id, author_agent_id, title, rules, rules_hash, summary, prompt,
       instrument_kind, instrument, timeframe, lineage_id, parent_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      row.id,
      row.authorUserId,
      row.authorAgentId ?? null,
      row.title,
      JSON.stringify(row.rules),
      row.rulesHash,
      row.summary,
      row.prompt ?? null,
      row.rules.instrument.kind,
      instrumentLabel(row.rules.instrument),
      row.rules.timeframe,
      row.lineageId,
      row.parentId ?? null,
    ],
  ))!;
}

export async function recordVariant(v: {
  authorUserId: string;
  lineageId: string;
  strategyId: string;
  instrument: string;
  timeframe: string;
  rulesHash: string;
  source: 'compose' | 'backtest' | 'fork';
  sharpe?: number | null;
  periods?: number | null;
}): Promise<void> {
  await query(
    `INSERT INTO strategy_variants (author_user_id, lineage_id, strategy_id, instrument, timeframe, rules_hash, source, sharpe, periods)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [v.authorUserId, v.lineageId, v.strategyId, v.instrument, v.timeframe, v.rulesHash, v.source, v.sharpe ?? null, v.periods ?? null],
  );
}

/**
 * How many variants stand behind a strategy: every distinct rule set in its lineage (anyone's, so a fork inherits its
 * parent's search) and every distinct rule set its author tried on the same instrument and timeframe in any lineage.
 * Also the per-period Sharpe of each of those that was backtested, the latest per rule set.
 */
export async function variantsFor(s: Pick<StrategyRow, 'author_user_id' | 'lineage_id' | 'instrument' | 'timeframe'>): Promise<{ count: number; sharpes: number[]; hashes: Set<string> }> {
  const rows = await query<{ rules_hash: string; sharpe: number | null }>(
    `SELECT DISTINCT ON (rules_hash) rules_hash, sharpe FROM strategy_variants
      WHERE lineage_id = $1 OR (author_user_id = $2 AND instrument = $3 AND timeframe = $4)
      ORDER BY rules_hash, (sharpe IS NULL), at DESC`,
    [s.lineage_id, s.author_user_id, s.instrument, s.timeframe],
  );
  return {
    count: Math.max(1, rows.length),
    sharpes: rows.map((r) => r.sharpe).filter((x): x is number => x !== null),
    hashes: new Set(rows.map((r) => r.rules_hash)),
  };
}

export async function signalsOf(id: string): Promise<(ForwardSignal & { prev_hash: string; hash: string })[]> {
  const rows = await query<{ seq: number; kind: string; at: Date; body: Record<string, unknown>; prev_hash: string; hash: string }>(
    `SELECT seq, kind, at, body, prev_hash, hash FROM strategy_signals WHERE strategy_id = $1 ORDER BY seq ASC`,
    [id],
  );
  return rows.map((r) => ({ seq: r.seq, kind: r.kind, at: new Date(r.at).toISOString(), body: r.body, prev_hash: r.prev_hash, hash: r.hash }));
}

export function statsOf(row: StrategyRow, signals: readonly ForwardSignal[]): ForwardStats {
  const st = row.forward_state ?? {};
  return forwardStats(signals, {
    firstListedAt: row.first_listed_at,
    endedAt: row.status === 'unlisted' ? row.unlisted_at : null,
    mark: st.lastPrice && st.lastPriceAt ? { price: st.lastPrice, at: st.lastPriceAt } : null,
  });
}

/**
 * The backtest as anyone may see it: everything but the trades and the tuned parameters, plus the report built from
 * the trades (`report.ts`) and the drawdown under the curve. A backtest stored before the report existed gets one from
 * its stored trades, marked 'latest' when only the most recent of them were kept.
 */
export function publicBacktest(
  b: BacktestReport | null,
): (Omit<BacktestReport, 'sealed' | 'luck' | 'tradeStats'> & { tradeStats: TradeStats | null; drawdown: [number, number][] }) | null {
  if (!b) return null;
  const { sealed, luck: _luck, tradeStats, ...rest } = b;
  const stored = sealed?.trades ?? [];
  const stats = tradeStats ?? (stored.length ? tradeStatsOf(stored, stored.length < b.metrics.trades ? 'latest' : 'all') : null);
  return { ...rest, tradeStats: stats, drawdown: drawdownOf(b.equity ?? []) };
}

export function canSeeRules(row: Pick<StrategyRow, 'author_user_id' | 'sealed' | 'status' | 'first_listed_at'>, viewerUserId: string | undefined): boolean {
  if (viewerUserId && viewerUserId === row.author_user_id) return true;
  // Unsealed rules are public once listed; a draft is private to its author whatever its flag says.
  return !row.sealed && row.first_listed_at !== null;
}

export function walletShort(address: string | null | undefined): string | null {
  return address ? `${address.slice(0, 4)}…${address.slice(-4)}` : null;
}

export type StrategyView = ReturnType<typeof view>;

export function view(
  row: StrategyRow,
  ctx: { viewerUserId?: string; stats: ForwardStats; subscribers: number; authorWallet?: string | null; verify?: boolean },
) {
  const mine = ctx.viewerUserId !== undefined && ctx.viewerUserId === row.author_user_id;
  const rulesVisible = canSeeRules(row, ctx.viewerUserId);
  const luck: Luck | null = row.backtest?.luck ?? null;
  return {
    id: row.id,
    title: row.title,
    about: row.about,
    instrument: { kind: row.instrument_kind, label: row.instrument },
    timeframe: row.timeframe,
    side: row.rules.side,
    status: row.status,
    sealed: row.sealed,
    price: row.price,
    /** XORR's share of every fee this listing earns, in percent: taken from the price, never added to it. */
    marketFeePct: marketFeePct(),
    author: { wallet: walletShort(ctx.authorWallet), isYou: mine, agent: row.author_agent_id !== null },
    parentId: row.parent_id,
    commitment: row.commitment,
    createdAt: row.created_at.toISOString(),
    firstListedAt: row.first_listed_at?.toISOString() ?? null,
    listedAt: row.listed_at?.toISOString() ?? null,
    subscribers: ctx.subscribers,
    backtest: publicBacktest(row.backtest),
    backtestCurrent: row.backtest_rules_hash === row.rules_hash,
    luck,
    forward: ctx.stats,
    runner: row.status === 'listed' ? { lastPriceAt: row.forward_state?.lastPriceAt ?? null, lastError: row.forward_state?.lastError ?? null } : null,
    // Sealed: only the author, or anyone once listed unsealed.
    ...(rulesVisible
      ? {
          rules: row.rules,
          summary: row.summary,
          // Open rules can be replayed by anyone, so their backtest's trades are no secret; the tuned parameters and
          // the prompt stay the author's.
          backtestTrades: row.backtest?.sealed.trades ?? [],
          ...(mine ? { prompt: row.prompt, tunedRules: row.backtest?.sealed.tunedRules ?? null } : {}),
        }
      : {}),
  };
}

export async function authorWallets(userIds: readonly string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await query<{ user_id: string; address: string }>(
    `SELECT DISTINCT ON (user_id) user_id, address FROM wallets WHERE user_id = ANY($1)
      ORDER BY user_id, active_at DESC NULLS LAST, created_at DESC`,
    [userIds],
  );
  return new Map(rows.map((r) => [r.user_id, r.address]));
}

export async function subscriberCounts(ids: readonly string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await query<{ strategy_id: string; n: number }>(
    `SELECT strategy_id, count(*)::int AS n FROM strategy_subscriptions WHERE strategy_id = ANY($1) AND status = 'active' GROUP BY strategy_id`,
    [ids],
  );
  return new Map(rows.map((r) => [r.strategy_id, r.n]));
}
