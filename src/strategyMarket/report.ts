/**
 * The Strategy Market's report words and shapes (2026-11-22): what the list's filters are, how a sparkline, a drawdown
 * strip and a histogram are laid out, and how a backtest's trade aggregates read. Pure, so every rule is tested once.
 *
 * Every figure comes from the server (`GET /market/strategies`, `/stats`, `/:id`). Nothing here invents a number: a part
 * the server did not send comes back as a dash or as nothing to draw.
 */
import type { BacktestReport, ExitKind, MarketFilters, Metrics, Timeframe, TradeStats } from './api';
import { plainPct, ratio, returnPct } from './format';

// ── The list's filters ─────────────────────────────────────────────────────────────────────────────────────────────

export type FilterKey = 'minSharpe' | 'maxDrawdown' | 'minTrades' | 'minWinRate' | 'sealed';

/** The presets each filter offers on a phone: tapping a pill beats typing a number into a field. */
export const FILTER_PRESETS: {
  minSharpe: readonly number[];
  maxDrawdown: readonly number[];
  minTrades: readonly number[];
  minWinRate: readonly number[];
} = {
  minSharpe: [0, 0.5, 1, 2],
  maxDrawdown: [5, 10, 20, 30],
  minTrades: [5, 10, 25, 50],
  minWinRate: [30, 40, 50, 60],
};

/** The filters that narrow the list, each said as a person reads it, in the sheet's order. */
export function filterChips(f: MarketFilters): { key: FilterKey; label: string }[] {
  const out: { key: FilterKey; label: string }[] = [];
  if (f.minSharpe !== undefined) out.push({ key: 'minSharpe', label: `Sharpe ≥ ${ratio(f.minSharpe, f.minSharpe % 1 ? 1 : 0)}` });
  if (f.maxDrawdown !== undefined) out.push({ key: 'maxDrawdown', label: `Drawdown ≤ ${f.maxDrawdown}%` });
  if (f.minTrades !== undefined) out.push({ key: 'minTrades', label: `${f.minTrades}+ trades` });
  if (f.minWinRate !== undefined) out.push({ key: 'minWinRate', label: `Win rate ≥ ${f.minWinRate}%` });
  if (f.sealed !== undefined) out.push({ key: 'sealed', label: f.sealed ? 'Sealed' : 'Open rules' });
  return out;
}

export function activeFilterCount(f: MarketFilters): number {
  return filterChips(f).length;
}

/** The filters without one of them, as a new object (the screens hand it straight to state). */
export function withoutFilter(f: MarketFilters, key: FilterKey): MarketFilters {
  const next = { ...f };
  delete next[key];
  return next;
}

/** A stable key for a set of filters, so a read is asked again only when one of them changed. */
export function filterKey(f: MarketFilters): string {
  return [f.minSharpe, f.maxDrawdown, f.minTrades, f.minWinRate, f.sealed].map((v) => (v === undefined ? '' : String(v))).join('|');
}

// ── Small chart geometry ───────────────────────────────────────────────────────────────────────────────────────────

/** Which way a curve went, first point to last: the colour of its sparkline. Flat is neither. */
export function curveTone(values: readonly number[] | undefined): 'up' | 'down' | 'neutral' {
  if (!values || values.length < 2) return 'neutral';
  const a = values[0]!;
  const b = values[values.length - 1]!;
  return b > a ? 'up' : b < a ? 'down' : 'neutral';
}

/** A polyline through `values`, scaled to its own extent inside `w × h` with `pad` on every side. Empty under two points. */
export function linePath(values: readonly number[], w: number, h: number, pad = 1): string {
  if (values.length < 2 || w <= 0 || h <= 0) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const plotW = Math.max(0, w - pad * 2);
  const plotH = Math.max(0, h - pad * 2);
  // A flat line sits in the middle, not along the top edge.
  const flat = max === min;
  return values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * plotW;
      const y = flat ? h / 2 : pad + ((max - v) / span) * plotH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

/**
 * The drawdown strip: an area hanging from a zero line at the top, as deep as the worst drawdown. `values` are percent
 * below the running high (0 or negative). Returns the area's path and the deepest point's index and value.
 */
export function drawdownArea(
  values: readonly number[],
  w: number,
  h: number,
  pad = 0,
): { d: string; deepest: { index: number; pct: number } | null } {
  if (values.length < 2 || w <= 0 || h <= 0) return { d: '', deepest: null };
  const floor = Math.min(0, ...values);
  let deepest = { index: 0, pct: 0 };
  values.forEach((v, i) => {
    if (v < deepest.pct) deepest = { index: i, pct: v };
  });
  const plotW = Math.max(0, w - pad * 2);
  const x = (i: number) => pad + (i / (values.length - 1)) * plotW;
  const y = (v: number) => (floor === 0 ? 0 : (Math.min(0, v) / floor) * h);
  const pts = values.map((v, i) => `L${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  return { d: `M${x(0).toFixed(2)},0 ${pts} L${x(values.length - 1).toFixed(2)},0 Z`, deepest: floor === 0 ? null : deepest };
}

export type HistogramBar = { fromPct: number; toPct: number; count: number; tone: 'up' | 'down' | 'neutral'; share: number };

/** The distribution as bars: red for buckets of losses, green for gains, grey for one that straddles zero. */
export function histogramBars(distribution: TradeStats['distribution'] | undefined): HistogramBar[] {
  if (!distribution || distribution.length === 0) return [];
  const most = Math.max(...distribution.map((b) => b.count), 0);
  return distribution.map((b) => ({
    ...b,
    tone: b.toPct <= 0 ? 'down' : b.fromPct >= 0 ? 'up' : 'neutral',
    share: most > 0 ? b.count / most : 0,
  }));
}

// ── The report's words ─────────────────────────────────────────────────────────────────────────────────────────────

/** A profit factor: a ratio, or "No losing trade" when there is nothing to divide by, or a dash with no trades. */
export function profitFactorText(pf: number | null | undefined, trades: number | null | undefined, short = false): string {
  if (!trades) return '—';
  if (pf === null || pf === undefined) return short ? 'No loss' : 'No losing trade';
  return ratio(pf);
}

/** "Last 100 of 240 trades" when only the newest trades were kept; null when every trade was counted. */
export function basisLine(stats: Pick<TradeStats, 'basis' | 'trades'> | null | undefined, allTrades: number): string | null {
  if (!stats || stats.basis !== 'latest') return null;
  return `Trade figures from the last ${stats.trades} of ${allTrades} trades`;
}

const BAR_HOURS: Record<Timeframe, number> = { '1h': 1, '4h': 4, '1d': 24 };

/** How long a trade was held, in bars and in time: `{ bars: '17.3 bars', time: '2.9 days' }`. */
export function holdText(avgBars: number | null | undefined, timeframe: Timeframe): { bars: string; time: string | null } {
  if (avgBars === null || avgBars === undefined || !Number.isFinite(avgBars)) return { bars: '—', time: null };
  const hours = avgBars * BAR_HOURS[timeframe];
  const time = hours < 48 ? `${Math.round(hours * 10) / 10} hours` : `${Math.round((hours / 24) * 10) / 10} days`;
  const n = Math.round(avgBars * 10) / 10;
  return { bars: `${n} bar${n === 1 ? '' : 's'}`, time };
}

export const EXIT_LABEL: Record<ExitKind, string> = {
  stop: 'Stop loss',
  take_profit: 'Take profit',
  trailing: 'Trailing stop',
  time: 'Time limit',
  liquidation: 'Liquidated',
};

/** Why trades ended, most common first; liquidations always listed, even at zero, since that is the one a buyer checks. */
export function exitRows(exits: Record<ExitKind, number> | undefined): { kind: ExitKind; label: string; count: number; share: number }[] {
  if (!exits) return [];
  const total = Object.values(exits).reduce((a, b) => a + b, 0);
  return (Object.keys(EXIT_LABEL) as ExitKind[])
    .map((kind) => ({ kind, label: EXIT_LABEL[kind], count: exits[kind] ?? 0, share: total > 0 ? (exits[kind] ?? 0) / total : 0 }))
    .filter((r) => r.count > 0 || r.kind === 'liquidation')
    .sort((a, b) => b.count - a.count || (a.kind === 'liquidation' ? 1 : b.kind === 'liquidation' ? -1 : 0));
}

/**
 * Where the returns went, as each part's effect on the net: the gross move, minus fees, minus funding paid (plus funding
 * received), giving the net. Each is a sum of per-trade returns on margin, never the account's return.
 */
export function structureRows(s: TradeStats['structure'] | undefined): { key: 'gross' | 'fees' | 'funding' | 'net'; label: string; pct: number }[] {
  if (!s) return [];
  const rows: { key: 'gross' | 'fees' | 'funding' | 'net'; label: string; pct: number }[] = [
    { key: 'gross', label: 'Sum of gross returns', pct: s.grossSumPct },
    { key: 'fees', label: 'Sum of fees', pct: -Math.abs(s.feesSumPct) },
  ];
  if (s.fundingSumPct !== 0) rows.push({ key: 'funding', label: s.fundingSumPct > 0 ? 'Sum of funding paid' : 'Sum of funding received', pct: -s.fundingSumPct });
  rows.push({ key: 'net', label: 'Sum of net returns', pct: s.netSumPct });
  return rows;
}

/** The share of history the walk-forward tuned on, from its split date: 70 for a 70/30 split. Null if it cannot tell. */
export function inSampleShare(range: { from: number; to: number } | undefined, splitAt: number | undefined): number | null {
  if (!range || splitAt === undefined || !(range.to > range.from)) return null;
  const share = (splitAt - range.from) / (range.to - range.from);
  return share > 0 && share < 1 ? Math.round(share * 100) : null;
}

/** One period of the walk-forward in a line: Sharpe, drawdown and trades. */
export function periodLine(m: Pick<Metrics, 'sharpe' | 'maxDrawdownPct' | 'trades'>): string {
  return `Sharpe ${ratio(m.sharpe)} · drawdown ${plainPct(m.maxDrawdownPct)} · ${m.trades} trade${m.trades === 1 ? '' : 's'}`;
}

/** A side's line in the Long vs Short table: trades, win rate, average and sum, each with its unit. */
export function sideCells(s: TradeStats['long'] | undefined): { trades: string; winRate: string; avg: string; sum: string } {
  if (!s || s.trades === 0) return { trades: '0', winRate: '—', avg: '—', sum: '—' };
  return {
    trades: String(s.trades),
    winRate: plainPct(s.winRatePct, 0),
    avg: returnPct(s.avgPct, 2),
    sum: returnPct(s.netSumPct, 1),
  };
}

/** The walk-forward's three periods, in the order a reader compares them. */
export function walkForwardRows(wf: BacktestReport['walkForward'] | undefined, share: number | null) {
  if (!wf) return [];
  const tuned = share === null ? 'Tuned' : `Tuned, first ${share}%`;
  const unseen = share === null ? 'Unseen' : `Unseen, last ${100 - share}%`;
  return [
    { key: 'in', label: tuned, m: wf.inSample },
    { key: 'out', label: unseen, m: wf.outOfSample },
    { key: 'written', label: 'As written, unseen', m: wf.outOfSampleAsWritten },
  ] as const;
}
