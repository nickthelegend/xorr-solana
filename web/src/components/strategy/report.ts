/**
 * The Strategy Market's report and browse figures on the web (2026-11-22, v12): the shapes the server added in 5005fec
 * (a backtest's trade aggregates, its drawdown, the list's sparkline and profit factor, the market's counts) and the
 * pure helpers the browse and report pages share, so the filter parsing, the sorts and the report math are tested once
 * (report.test.ts).
 *
 * Every figure is the server's. Per-trade returns are on the margin committed, in percent; sums of them are labelled as
 * sums of trade returns, never as the account's return (that is `metrics.totalReturnPct`, from the equity curve).
 */
import type { BacktestReport, InstrumentKind, ListedStrategy, MarketList, StrategyDetail, Verdict } from "@/lib/strategies";

export type ExitKind = "stop" | "take_profit" | "trailing" | "time" | "liquidation";

export type SideStats = { trades: number; wins: number; winRatePct: number | null; netSumPct: number; avgPct: number | null };

/** `server/src/strategy-market/report.ts#TradeStats`. */
export type TradeStats = {
  /** 'all' when every backtest trade was counted; 'latest' when only the most recent ones were stored. */
  basis: "all" | "latest";
  trades: number;
  wins: number;
  losses: number;
  /** Null with no losing trade: nothing to divide by. */
  profitFactor: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  expectancyPct: number | null;
  bestPct: number | null;
  worstPct: number | null;
  avgBars: number | null;
  maxWinStreak: number;
  maxLossStreak: number;
  long: SideStats;
  short: SideStats;
  exits: Record<ExitKind, number>;
  /** Gross move, minus fees, minus funding (positive = paid, negative = received), gives net. Sums of trade returns. */
  structure: { grossSumPct: number; feesSumPct: number; fundingSumPct: number; netSumPct: number };
  distribution: { fromPct: number; toPct: number; count: number }[];
};

/** One backtest trade (`engine.ts#SimTrade`): present only where the rules are visible. */
export type BacktestTrade = {
  entryT: number;
  exitT: number;
  side: "long" | "short";
  entryPrice: number;
  exitPrice: number;
  exit: ExitKind;
  bars: number;
  grossPct: number;
  feesPct: number;
  fundingPct: number;
  netPct: number;
};

export type MarketStats = {
  listed: number;
  sealed: number;
  verdicts: { robust: number; fragile: number; likelyLuck: number };
  drafts: number;
  /** Rule sets backtested on real bars, plus the walk-forward variants swept around them. */
  backtests: number;
  variantsTried: number;
  signals: number;
  anchors: number;
  subscribers: number;
};

export type BrowseListed = ListedStrategy & {
  backtest: (NonNullable<ListedStrategy["backtest"]> & { profitFactor?: number | null; spark?: number[] }) | null;
};
export type BrowseList = MarketList & { listed?: number; strategies: BrowseListed[] };

export type ReportBacktest = BacktestReport & { tradeStats?: TradeStats | null; drawdown?: [number, number][] };
export type ReportDetail = StrategyDetail & { backtest: ReportBacktest | null; backtestTrades?: BacktestTrade[] };

// ── Browse: sorts and filters ────────────────────────────────────────────────

export type BrowseSort =
  | "deflated_sharpe"
  | "backtest_return"
  | "forward_return"
  | "sharpe"
  | "profit_factor"
  | "win_rate"
  | "trades"
  | "drawdown"
  | "newest"
  | "days_live"
  | "subscribers";

export const BROWSE_SORTS: readonly { value: BrowseSort; label: string }[] = [
  { value: "deflated_sharpe", label: "Skill score" },
  { value: "backtest_return", label: "Best backtest return" },
  { value: "forward_return", label: "Best live return" },
  { value: "sharpe", label: "Highest Sharpe" },
  { value: "profit_factor", label: "Highest profit factor" },
  { value: "win_rate", label: "Highest win rate" },
  { value: "trades", label: "Most trades" },
  { value: "drawdown", label: "Shallowest drawdown" },
  { value: "newest", label: "Newest" },
  { value: "days_live", label: "Longest live" },
  { value: "subscribers", label: "Most copied" },
];

export const DEFAULT_BROWSE_SORT: BrowseSort = "deflated_sharpe";

export function isBrowseSort(v: unknown): v is BrowseSort {
  return BROWSE_SORTS.some((s) => s.value === v);
}

export type KpiKey = "minSharpe" | "maxDrawdown" | "minTrades" | "minWinRate" | "minReturn";
export type KpiFilters = Partial<Record<KpiKey, number>>;

/** The KPI fields, with the server's own bounds (`routes.ts#ListQuery`), in the order the bar shows them. */
export const KPI_FIELDS: readonly { key: KpiKey; label: string; unit?: "%"; min: number; max: number; integer?: boolean; width: number }[] = [
  { key: "minSharpe", label: "Min Sharpe", min: -100, max: 100, width: 44 },
  { key: "maxDrawdown", label: "Max DD", unit: "%", min: 0, max: 100, width: 36 },
  { key: "minTrades", label: "Min trades", min: 0, max: 100_000, integer: true, width: 40 },
  { key: "minWinRate", label: "Min win", unit: "%", min: 0, max: 100, width: 36 },
  { key: "minReturn", label: "Min return", unit: "%", min: -100, max: 1_000_000, width: 48 },
];

/** What a KPI field holds: nothing, a number inside the server's bounds, or why it is not one. */
export function parseKpi(key: KpiKey, text: string): { ok: true; value?: number } | { ok: false; reason: string } {
  const f = KPI_FIELDS.find((x) => x.key === key)!;
  const t = text.trim().replace(/[%\s,]/g, "").replace(/^−/, "-");
  if (!t || t === "-" || t === ".") return { ok: true };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, reason: `${f.label} is a number` };
  if (f.integer && !Number.isInteger(n)) return { ok: false, reason: `${f.label} is a whole number` };
  if (n < f.min || n > f.max) return { ok: false, reason: `${f.label} is between ${f.min} and ${f.max.toLocaleString("en-US")}` };
  return { ok: true, value: n };
}

/** The KPI filters a URL carries; a value that is not a number inside the bounds is ignored, never sent. */
export function kpiFromParams(params: Pick<URLSearchParams, "get">): KpiFilters {
  const out: KpiFilters = {};
  for (const f of KPI_FIELDS) {
    const raw = params.get(f.key);
    if (raw === null) continue;
    const p = parseKpi(f.key, raw);
    if (p.ok && p.value !== undefined) out[f.key] = p.value;
  }
  return out;
}

export type BrowseQuery = {
  sort: BrowseSort;
  kind?: InstrumentKind;
  verdict?: Verdict;
  sealed?: boolean;
} & KpiFilters;

/** The `GET /market/strategies` query for a browse view, in a fixed order so one view is one cache key. */
export function browseQuery(q: BrowseQuery): string {
  const p = new URLSearchParams({ sort: q.sort, limit: "100" });
  if (q.kind) p.set("kind", q.kind);
  if (q.verdict) p.set("verdict", q.verdict);
  if (q.sealed !== undefined) p.set("sealed", String(q.sealed));
  for (const f of KPI_FIELDS) {
    const v = q[f.key];
    if (v !== undefined) p.set(f.key, String(v));
  }
  return p.toString();
}

export function kpiCount(k: KpiFilters): number {
  return KPI_FIELDS.filter((f) => k[f.key] !== undefined).length;
}

// ── Report math ──────────────────────────────────────────────────────────────

function finite(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** A profit factor in words: a ratio, "No losing trade" for null with trades, a dash with none. */
export function profitFactorText(pf: number | null | undefined, trades: number): string {
  if (finite(pf)) return pf.toFixed(2);
  return trades > 0 ? "No losing trade" : "—";
}

/** `1.29`, `No loss` (null with trades), `—` (no trades): a profit factor where room is short. */
export function pfShort(pf: number | null | undefined, trades: number | null | undefined): string {
  if (finite(pf)) return pf.toFixed(2);
  return finite(trades) && trades > 0 ? "No loss" : "—";
}

/** `1.29 / 6`, `No loss / 3`: a card's PF and trade count. */
export function pfTrades(pf: number | null | undefined, trades: number | null | undefined): string {
  return `${pfShort(pf, trades)} / ${finite(trades) ? String(trades) : "—"}`;
}

/** The sparkline's direction: up when it ended above where it began, down below, flat when equal or missing. */
export function sparkTone(spark: readonly number[] | null | undefined): "up" | "down" | "flat" {
  const s = (spark ?? []).filter(Number.isFinite);
  if (s.length < 2) return "flat";
  const d = s[s.length - 1]! - s[0]!;
  return d > 0 ? "up" : d < 0 ? "down" : "flat";
}

/** An SVG path for a sparkline across `w`×`h`, padded so the stroke is never clipped; null under two points. */
export function sparkPath(spark: readonly number[] | null | undefined, w: number, h: number, pad = 2): { line: string; area: string; base: number } | null {
  const s = (spark ?? []).filter(Number.isFinite);
  if (s.length < 2) return null;
  const lo = Math.min(...s);
  const hi = Math.max(...s);
  const span = hi - lo || 1;
  const y = (v: number) => (hi === lo ? h / 2 : pad + (1 - (v - lo) / span) * (h - pad * 2));
  const pts = s.map((v, i) => [(i / (s.length - 1)) * w, y(v)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  return { line, area: `${line}L${w},${h}L0,${h}Z`, base: Number(y(s[0]!).toFixed(1)) };
}

/** The All column of the returns table, from the same aggregates the long and short columns come from. */
export function allSide(t: TradeStats): SideStats {
  return {
    trades: t.trades,
    wins: t.wins,
    winRatePct: t.trades ? Number(((t.wins / t.trades) * 100).toFixed(2)) : null,
    netSumPct: t.structure.netSumPct,
    avgPct: t.expectancyPct,
  };
}

/**
 * The profit structure as signed rows: the gross move, fees as a cost, funding as paid (a cost) or received, and net.
 * `fundingSumPct` is what was paid, so a negative sum was received.
 */
export function structureRows(s: TradeStats["structure"], hasFunding: boolean): { key: string; label: string; value: number }[] {
  const rows = [
    { key: "gross", label: "Gross move", value: s.grossSumPct },
    { key: "fees", label: "Fees", value: -Math.abs(s.feesSumPct) },
  ];
  if (hasFunding || s.fundingSumPct !== 0) rows.push({ key: "funding", label: s.fundingSumPct > 0 ? "Funding paid" : "Funding received", value: -s.fundingSumPct });
  rows.push({ key: "net", label: "Net", value: s.netSumPct });
  return rows;
}

/** A bar's share of the widest value in a set, 0 to 1. */
export function shareOf(v: number, all: readonly number[]): number {
  const max = Math.max(0, ...all.map((x) => Math.abs(x)).filter(Number.isFinite));
  return max > 0 ? Math.min(1, Math.abs(v) / max) : 0;
}

export const EXIT_LABEL: Record<ExitKind, string> = {
  stop: "Stop loss",
  take_profit: "Take profit",
  trailing: "Trailing stop",
  time: "Time exit",
  liquidation: "Liquidation",
};

/** Exit reasons in a fixed order, with the share of trades each ended. */
export function exitRows(exits: Record<ExitKind, number> | null | undefined): { key: ExitKind; label: string; count: number; share: number }[] {
  const keys: ExitKind[] = ["take_profit", "stop", "trailing", "time", "liquidation"];
  const total = keys.reduce((a, k) => a + (exits?.[k] ?? 0), 0);
  return keys.map((k) => ({ key: k, label: EXIT_LABEL[k], count: exits?.[k] ?? 0, share: total ? (exits?.[k] ?? 0) / total : 0 }));
}

/** `-20` / `+40`: a bucket edge, signed, no trailing zeros. */
export function edge(n: number): string {
  const v = Number(n.toFixed(2));
  return v > 0 ? `+${v}` : String(v);
}

/** A bucket's tone: all above zero, all below, or straddling it. */
export function bucketTone(b: { fromPct: number; toPct: number }): "up" | "down" | "flat" {
  if (b.fromPct >= 0 && b.toPct > 0) return "up";
  if (b.toPct <= 0) return "down";
  return "flat";
}

export type TradeSortKey = "entryT" | "bars" | "grossPct" | "netPct";

/** The trade list in a column's order, ties broken by entry time so the order is stable. */
export function sortTrades(trades: readonly BacktestTrade[], key: TradeSortKey, dir: "asc" | "desc"): BacktestTrade[] {
  const k = dir === "asc" ? 1 : -1;
  return [...trades].sort((a, b) => (a[key] - b[key]) * k || a.entryT - b.entryT);
}

/** The equity the backtest started from, read from its own curve. */
export function startEquity(equity: readonly [number, number][] | null | undefined): number | null {
  const v = equity?.[0]?.[1];
  return finite(v) && v > 0 ? v : null;
}

/** Where the skill score sits between 0 and 1 (it is a probability), and the server's verdict lines (`luck.ts`). */
export const SKILL_LINES = { luck: 0.5, robust: 0.95 } as const;

export function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}
