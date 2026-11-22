/**
 * A backtest's full report, built from its trades without giving the trades away (2026-11-22).
 *
 * A sealed listing keeps its trades and tuned parameters to its author (`store.view()`), but a buyer still needs more
 * than four numbers to judge it: how much the winners make against the losers, whether the longs or the shorts carry
 * it, how the returns spread, why trades end, and how much the costs eat. Every number here is an aggregate of the
 * real simulated trades (`engine.ts`), so none of them reveals an entry, an exit or a rule.
 *
 * Returns are per trade on the margin committed, in percent, as the engine records them. Sums of those returns are
 * labelled as sums: they are not the account's return (that is `metrics.totalReturnPct`, from the equity curve).
 */
import type { ExitKind, SimTrade } from './engine.js';

type TradeLike = Pick<SimTrade, 'side' | 'bars' | 'exit' | 'grossPct' | 'feesPct' | 'fundingPct' | 'netPct'>;

export type SideStats = { trades: number; wins: number; winRatePct: number | null; netSumPct: number; avgPct: number | null };

export type TradeStats = {
  /** 'all' when every trade of the backtest was counted; 'latest' when only the most recent ones were stored. */
  basis: 'all' | 'latest';
  trades: number;
  wins: number;
  losses: number;
  /** Sum of winning returns over the sum of losing returns; null with no losing trade (nothing to divide by). */
  profitFactor: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  /** Mean return per trade: what one more trade has been worth on average. */
  expectancyPct: number | null;
  bestPct: number | null;
  worstPct: number | null;
  avgBars: number | null;
  maxWinStreak: number;
  maxLossStreak: number;
  long: SideStats;
  short: SideStats;
  exits: Record<ExitKind, number>;
  /** Where the returns went: gross move, minus fees, minus funding, gives net. Sums of per-trade returns. */
  structure: { grossSumPct: number; feesSumPct: number; fundingSumPct: number; netSumPct: number };
  /** Net returns per trade, in equal-width buckets. `fromPct` is inclusive, `toPct` exclusive (the last is inclusive). */
  distribution: { fromPct: number; toPct: number; count: number }[];
};

const round = (n: number, dp = 2) => (Number.isFinite(n) ? Number(n.toFixed(dp)) : 0);
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: readonly number[]) => (xs.length ? round(sum(xs) / xs.length) : null);

function sideStats(ts: readonly TradeLike[]): SideStats {
  const wins = ts.filter((t) => t.netPct > 0).length;
  return {
    trades: ts.length,
    wins,
    winRatePct: ts.length ? round((wins / ts.length) * 100) : null,
    netSumPct: round(sum(ts.map((t) => t.netPct))),
    avgPct: avg(ts.map((t) => t.netPct)),
  };
}

/** A step of 1, 2 or 5 times a power of ten, so bucket edges read as round numbers. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** About `target` equal buckets that cover every return, with 0 on a bucket edge. */
export function distributionOf(returns: readonly number[], target = 10): TradeStats['distribution'] {
  if (returns.length === 0) return [];
  const lo = Math.min(...returns);
  const hi = Math.max(...returns);
  if (lo === hi) return [{ fromPct: round(lo), toPct: round(hi), count: returns.length }];
  const step = niceStep((hi - lo) / target);
  const start = Math.floor(lo / step) * step;
  const n = Math.max(1, Math.floor((hi - start) / step) + 1);
  const counts = new Array<number>(n).fill(0);
  for (const r of returns) counts[Math.min(n - 1, Math.floor((r - start) / step))]! += 1;
  return counts.map((count, i) => ({ fromPct: round(start + i * step), toPct: round(start + (i + 1) * step), count }));
}

export function tradeStatsOf(trades: readonly TradeLike[], basis: TradeStats['basis']): TradeStats {
  const nets = trades.map((t) => t.netPct);
  const winners = nets.filter((r) => r > 0);
  const losers = nets.filter((r) => r <= 0);
  const lossSum = -sum(losers.filter((r) => r < 0));
  let streakW = 0;
  let streakL = 0;
  let maxW = 0;
  let maxL = 0;
  for (const r of nets) {
    if (r > 0) {
      streakW += 1;
      streakL = 0;
    } else {
      streakL += 1;
      streakW = 0;
    }
    maxW = Math.max(maxW, streakW);
    maxL = Math.max(maxL, streakL);
  }
  const exits: Record<ExitKind, number> = { stop: 0, take_profit: 0, trailing: 0, time: 0, liquidation: 0 };
  for (const t of trades) exits[t.exit] += 1;
  return {
    basis,
    trades: trades.length,
    wins: winners.length,
    losses: losers.length,
    profitFactor: lossSum > 0 ? round(sum(winners) / lossSum) : null,
    avgWinPct: avg(winners),
    avgLossPct: avg(losers),
    expectancyPct: avg(nets),
    bestPct: nets.length ? round(Math.max(...nets)) : null,
    worstPct: nets.length ? round(Math.min(...nets)) : null,
    avgBars: trades.length ? round(sum(trades.map((t) => t.bars)) / trades.length, 1) : null,
    maxWinStreak: maxW,
    maxLossStreak: maxL,
    long: sideStats(trades.filter((t) => t.side === 'long')),
    short: sideStats(trades.filter((t) => t.side === 'short')),
    exits,
    structure: {
      grossSumPct: round(sum(trades.map((t) => t.grossPct))),
      feesSumPct: round(sum(trades.map((t) => t.feesPct))),
      fundingSumPct: round(sum(trades.map((t) => t.fundingPct))),
      netSumPct: round(sum(nets)),
    },
    distribution: distributionOf(nets),
  };
}

/** The drawdown under an equity curve, in percent below its running high (0 or negative), point by point. */
export function drawdownOf(equity: readonly [number, number][]): [number, number][] {
  let peak = -Infinity;
  return equity.map(([t, v]) => {
    peak = Math.max(peak, v);
    return [t, peak > 0 ? round((v / peak - 1) * 100) : 0];
  });
}

/** About `n` values of a curve, first and last kept, for a card's sparkline. */
export function sparkOf(values: readonly number[], n = 40): number[] {
  if (values.length <= n) return values.map((v) => round(v));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(round(values[Math.round((i * (values.length - 1)) / (n - 1))]!));
  return out;
}
