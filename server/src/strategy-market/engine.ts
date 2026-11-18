/**
 * The Strategy Market's replay: one strategy's rules over one real series, bar by bar, with its costs (2026-11-18).
 *
 * No network and no clock in here, so the same bars always give the same answer and the tests can hold it to fixtures
 * fetched from the real sources. `backtest.ts` fetches the bars; the forward runner (`forward.ts`) evaluates the same
 * `entrySignal` and `exitCheck` on live data, so a backtest and a forward record are two readings of one rule.
 *
 * ## How a bar is read
 *
 *  - Entries are decided on a CLOSED bar: every entry condition must hold on bar i's close, and the fill is that close
 *    plus slippage. The forward runner fills at the live price just after the close.
 *  - Exits are checked inside each later bar in a fixed, conservative order: a gap through the stop at the open fills
 *    at the open; then liquidation (perps); then the stop; then the trailing stop; then the take-profit; then the time
 *    stop at the close. When a bar touches both the stop and the target, the stop is assumed to have come first.
 *  - No re-entry on the bar that exited.
 *  - On a close-only series (SOL daily) a bar's open, high and low are its close, so stops are only checked at closes.
 *
 * ## Costs, on every fill
 *
 *  - A fee on the notional at entry and at exit (`feePct`), slippage against the trader at both (`slippagePct`).
 *  - Perps: hourly funding from the venue's own history for every hour held, longs paying a positive rate; and
 *    liquidation when the adverse move reaches 90% of 100/leverage percent (a 10% maintenance margin, stated).
 */
import { ema, rsi, sma } from './stats.js';
import { TIMEFRAME_MS, type Condition, type Rules } from './rules.js';
import type { Bar } from './candles.js';

export type Costs = {
  /** Fee per fill, percent of notional. */
  feePct: number;
  /** Slippage per fill, percent of price, always against the trader. */
  slippagePct: number;
  /** Maintenance margin as a share of the initial margin, for the liquidation line. */
  maintenanceShare: number;
  /** Where the fee came from, in words. */
  feeSource: string;
  fundingSource: string | null;
};

export type ExitKind = 'stop' | 'take_profit' | 'trailing' | 'time' | 'liquidation';

export type SimTrade = {
  entryT: number;
  exitT: number;
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  exit: ExitKind;
  bars: number;
  /** Returns on the margin committed, in percent. */
  grossPct: number;
  feesPct: number;
  fundingPct: number;
  netPct: number;
};

export type SimResult = {
  /** Equity at each bar's close from `start`, after a first point at the start equity. */
  equity: number[];
  times: number[];
  trades: SimTrade[];
  barsInPosition: number;
  barsEvaluated: number;
  openAtEnd: boolean;
  /** Bars where a funding condition had no published rate to read, which therefore did not hold. */
  fundingGaps: number;
};

/** Funding over an interval: the average hourly rate (percent an hour) and the sum of hourly rates paid across it. */
export type FundingLookup = {
  average(from: number, to: number): number | null;
  sum(from: number, to: number): number;
};

export function fundingLookup(points: readonly { t: number; ratePct: number }[]): FundingLookup {
  const ts = points.map((p) => p.t);
  const prefix = [0];
  for (const p of points) prefix.push(prefix[prefix.length - 1]! + p.ratePct);
  const lowerBound = (x: number) => {
    let lo = 0;
    let hi = ts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ts[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const range = (from: number, to: number) => {
    const a = lowerBound(from);
    const b = lowerBound(to);
    return { n: b - a, total: prefix[b]! - prefix[a]! };
  };
  return {
    average(from, to) {
      const r = range(from, to);
      return r.n > 0 ? r.total / r.n : null;
    },
    sum(from, to) {
      return range(from, to).total;
    },
  };
}

/** Indicator arrays the conditions read, computed once per series. */
export type Prepared = { closes: number[]; highs: number[]; lows: number[]; cache: Map<string, number[]> };

export function prepare(bars: readonly Bar[]): Prepared {
  return { closes: bars.map((b) => b.c), highs: bars.map((b) => b.h), lows: bars.map((b) => b.l), cache: new Map() };
}

function series(p: Prepared, key: string, make: () => number[]): number[] {
  let s = p.cache.get(key);
  if (!s) {
    s = make();
    p.cache.set(key, s);
  }
  return s;
}

function ma(p: Prepared, kind: 'sma' | 'ema', period: number): number[] {
  return series(p, `${kind}:${period}`, () => (kind === 'sma' ? sma(p.closes, period) : ema(p.closes, period)));
}

/**
 * Whether one condition holds on bar i's close. `fundingAvg` is the average hourly funding over the bar, or null when
 * none was published; `undefined` means the instrument has no funding at all.
 */
export function conditionHolds(c: Condition, p: Prepared, i: number, fundingAvg?: number | null): boolean {
  const close = p.closes[i]!;
  switch (c.type) {
    case 'ma_cross': {
      if (i < 1) return false;
      const f = ma(p, c.ma, c.fast);
      const s = ma(p, c.ma, c.slow);
      const [f0, f1, s0, s1] = [f[i - 1]!, f[i]!, s[i - 1]!, s[i]!];
      if ([f0, f1, s0, s1].some((v) => !Number.isFinite(v))) return false;
      return c.direction === 'above' ? f1 > s1 && f0 <= s0 : f1 < s1 && f0 >= s0;
    }
    case 'price_vs_ma': {
      const m = ma(p, c.ma, c.period)[i]!;
      if (!Number.isFinite(m)) return false;
      return c.relation === 'above' ? close > m : close < m;
    }
    case 'rsi': {
      const r = series(p, `rsi:${c.period}`, () => rsi(p.closes, c.period))[i]!;
      if (!Number.isFinite(r)) return false;
      return c.op === 'above' ? r > c.value : r < c.value;
    }
    case 'pct_move': {
      if (i < c.bars) return false;
      const move = (close / p.closes[i - c.bars]! - 1) * 100;
      return c.op === 'above' ? move >= c.pct : move <= c.pct;
    }
    case 'breakout': {
      if (i < c.bars) return false;
      if (c.direction === 'high') {
        let hi = -Infinity;
        for (let k = i - c.bars; k < i; k++) hi = Math.max(hi, p.highs[k]!);
        return close > hi;
      }
      let lo = Infinity;
      for (let k = i - c.bars; k < i; k++) lo = Math.min(lo, p.lows[k]!);
      return close < lo;
    }
    case 'funding': {
      if (fundingAvg === undefined || fundingAvg === null) return false;
      if (c.op === 'positive') return fundingAvg > 0;
      if (c.op === 'negative') return fundingAvg < 0;
      return c.op === 'above' ? fundingAvg > (c.ratePct ?? 0) : fundingAvg < (c.ratePct ?? 0);
    }
  }
}

/** Every entry condition on bar i. */
export function entrySignal(rules: Rules, p: Prepared, i: number, fundingAvg?: number | null): boolean {
  return rules.entry.all.every((c) => conditionHolds(c, p, i, fundingAvg));
}

export type OpenPosition = {
  side: 'long' | 'short';
  /** The raw price the entry was decided at, before slippage: the reference every exit level is measured from. */
  reference: number;
  /** The best price since entry, from bars before the one being checked. */
  peak: number;
  barsHeld: number;
};

/** The exit levels of a position, in price. */
export function exitLevels(rules: Rules, pos: OpenPosition, maintenanceShare: number) {
  const dir = pos.side === 'long' ? 1 : -1;
  const e = rules.exits;
  const L = rules.leverage;
  return {
    stop: e.stopPct !== undefined ? pos.reference * (1 - (dir * e.stopPct) / 100) : null,
    take: e.takeProfitPct !== undefined ? pos.reference * (1 + (dir * e.takeProfitPct) / 100) : null,
    trail: e.trailingPct !== undefined ? pos.peak * (1 - (dir * e.trailingPct) / 100) : null,
    liquidation: L > 1 ? pos.reference * (1 - (dir * (100 / L) * (1 - maintenanceShare)) / 100) : null,
  };
}

/**
 * Whether a bar closes the position, and at what raw price. `bar` is the one after the position's history; the same
 * function serves the forward runner with a one-price "bar" built from a live read (o = h = l = c = the price).
 */
export function exitCheck(
  rules: Rules,
  pos: OpenPosition,
  bar: Pick<Bar, 'o' | 'h' | 'l' | 'c'>,
  maintenanceShare: number,
  barClosed: boolean,
): { exit: ExitKind; price: number } | null {
  const lv = exitLevels(rules, pos, maintenanceShare);
  const long = pos.side === 'long';
  const worse = (a: number, b: number) => (long ? Math.min(a, b) : Math.max(a, b));
  const adverseExtreme = long ? bar.l : bar.h;
  const favourableExtreme = long ? bar.h : bar.l;
  const beyond = (level: number, price: number) => (long ? price <= level : price >= level);
  const reached = (level: number, price: number) => (long ? price >= level : price <= level);

  if (lv.liquidation !== null && beyond(lv.liquidation, adverseExtreme) && (lv.stop === null || beyond(lv.liquidation, lv.stop))) {
    return { exit: 'liquidation', price: lv.liquidation };
  }
  if (lv.stop !== null && beyond(lv.stop, bar.o)) return { exit: 'stop', price: bar.o };
  if (lv.stop !== null && beyond(lv.stop, adverseExtreme)) return { exit: 'stop', price: lv.stop };
  if (lv.trail !== null && beyond(lv.trail, adverseExtreme)) return { exit: 'trailing', price: worse(lv.trail, bar.o) };
  if (lv.take !== null && reached(lv.take, bar.o)) return { exit: 'take_profit', price: bar.o };
  if (lv.take !== null && reached(lv.take, favourableExtreme)) return { exit: 'take_profit', price: lv.take };
  if (barClosed && rules.exits.timeStopBars !== undefined && pos.barsHeld + 1 >= rules.exits.timeStopBars) {
    return { exit: 'time', price: bar.c };
  }
  return null;
}

/** A closed trade's returns on margin, with every cost, from the raw decision prices. */
export function tradeReturns(
  rules: Rules,
  side: 'long' | 'short',
  rawEntry: number,
  rawExit: number,
  exit: ExitKind,
  costs: Costs,
  fundingSumPct: number,
): Pick<SimTrade, 'entryPrice' | 'exitPrice' | 'grossPct' | 'feesPct' | 'fundingPct' | 'netPct'> {
  const dir = side === 'long' ? 1 : -1;
  const L = rules.leverage;
  const entryPrice = rawEntry * (1 + (dir * costs.slippagePct) / 100);
  const exitPrice = rawExit * (1 - (dir * costs.slippagePct) / 100);
  const grossPct = dir * (exitPrice / entryPrice - 1) * L * 100;
  const feesPct = (costs.feePct / 100) * L * (1 + exitPrice / entryPrice) * 100;
  // A positive rate is paid by longs and received by shorts, on the notional, every hour held.
  const fundingPct = dir * fundingSumPct * L;
  const netPct = exit === 'liquidation' ? -100 : Math.max(-100, grossPct - feesPct - fundingPct);
  return { entryPrice, exitPrice, grossPct, feesPct, fundingPct, netPct };
}

export type SimOptions = {
  /** First bar index on which an entry may be decided; earlier bars are indicator warm-up. */
  start: number;
  /** One past the last bar index replayed. */
  end: number;
  costs: Costs;
  funding?: FundingLookup;
  startEquity?: number;
  timeframeMs?: number;
};

export function simulate(rules: Rules, bars: readonly Bar[], opts: SimOptions): SimResult {
  const p = prepare(bars);
  const span = opts.timeframeMs ?? TIMEFRAME_MS[rules.timeframe];
  const perp = rules.instrument.kind === 'perp';
  const start = Math.max(0, opts.start);
  const end = Math.min(bars.length, opts.end);
  let equity = opts.startEquity ?? 10_000;
  const curve: number[] = [equity];
  const times: number[] = [bars[start]?.t ?? 0];
  const trades: SimTrade[] = [];
  let pos: (OpenPosition & { entryIndex: number; entryT: number; margin: number }) | null = null;
  let inPosition = 0;
  let fundingGaps = 0;

  for (let i = start; i < end; i++) {
    const bar = bars[i]!;
    const closeT = bar.t + span;
    let exitedNow = false;

    if (pos) {
      const hit = exitCheck(rules, pos, bar, opts.costs.maintenanceShare, true);
      if (hit) {
        const fundingSum = perp && opts.funding ? opts.funding.sum(pos.entryT, closeT) : 0;
        const r = tradeReturns(rules, pos.side, pos.reference, hit.price, hit.exit, opts.costs, fundingSum);
        equity += pos.margin * (r.netPct / 100);
        trades.push({ entryT: pos.entryT, exitT: closeT, side: pos.side, exit: hit.exit, bars: pos.barsHeld + 1, ...r });
        pos = null;
        exitedNow = true;
      } else {
        pos.barsHeld += 1;
        pos.peak = pos.side === 'long' ? Math.max(pos.peak, bar.h) : Math.min(pos.peak, bar.l);
      }
    }

    if (!pos && !exitedNow) {
      let fundingAvg: number | null | undefined;
      if (perp) {
        fundingAvg = opts.funding ? opts.funding.average(bar.t, closeT) : null;
        if (fundingAvg === null && rules.entry.all.some((c) => c.type === 'funding')) fundingGaps += 1;
      }
      if (entrySignal(rules, p, i, fundingAvg)) {
        pos = { side: rules.side, reference: bar.c, peak: bar.c, barsHeld: 0, entryIndex: i, entryT: closeT, margin: equity * (rules.sizePct / 100) };
      }
    }

    if (pos) inPosition += 1;
    // Marked at the close, net of the entry fee already paid; exit costs are taken when it closes.
    let mark = equity;
    if (pos) {
      const dir = pos.side === 'long' ? 1 : -1;
      const entryFill = pos.reference * (1 + (dir * opts.costs.slippagePct) / 100);
      const gross = dir * (bar.c / entryFill - 1) * rules.leverage * 100;
      const entryFee = opts.costs.feePct * rules.leverage;
      mark = equity + pos.margin * (Math.max(-100, gross - entryFee) / 100);
    }
    curve.push(mark);
    times.push(closeT);
  }

  return { equity: curve, times, trades, barsInPosition: inPosition, barsEvaluated: Math.max(0, end - start), openAtEnd: pos !== null, fundingGaps };
}
