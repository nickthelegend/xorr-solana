/**
 * A Strategy Market backtest: real candles, the replay, the walk-forward, the metrics (2026-11-18).
 *
 * `replay()` is pure — bars in, report out — so it is tested on saved fixtures. `backtest()` fetches the bars and the
 * venue facts it needs (Phoenix's fee and maximum leverage for a perp, its funding history) and refuses, with the
 * reason, anything it cannot read.
 */
import { perpMarkets as phoenixMarkets } from '../venues/perps/phoenix.js';
import { candles, phoenixFunding, MIN_BARS, SeriesUnavailable, type Bar, type Series } from './candles.js';
import { fundingLookup, simulate, type Costs, type FundingLookup, type SimResult, type SimTrade } from './engine.js';
import { BARS_PER_YEAR, RulesSchema, TIMEFRAME_MS, rulesHash, warmupBars, type Condition, type Rules } from './rules.js';
import { cagrPct, maxDrawdownPct, moments, periodSharpe, returnsOf, sharpe, sortino } from './stats.js';
import { luckScore, type Luck } from './luck.js';
import { tradeStatsOf, type TradeStats } from './report.js';

/** The share of bars the walk-forward tunes on. */
export const IN_SAMPLE_SHARE = 0.7;
export const START_EQUITY = 10_000;

/** Spot costs: the same 0.1% fee and 0.05% slippage the order ticket and the existing backtests charge. */
export const SPOT_COSTS: Costs = {
  feePct: 0.1,
  slippagePct: 0.05,
  maintenanceShare: 0.1,
  feeSource: '0.10% a fill, the fee the order ticket charges on a Jupiter route',
  fundingSource: null,
};
/** Slippage on a Phoenix perp fill. The fee is the venue's own taker fee, read live. */
export const PERP_SLIPPAGE_PCT = 0.05;

export type Metrics = {
  totalReturnPct: number;
  cagrPct: number;
  sharpe: number;
  sortino: number;
  maxDrawdownPct: number;
  winRatePct: number;
  trades: number;
  exposurePct: number;
  /** The inputs the luck score reads: per-period Sharpe, sample length and moments. */
  sr: number;
  T: number;
  skew: number;
  kurtosis: number;
  from: number;
  to: number;
};

const r2 = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(2)) : 0);
const r6 = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0);

export function metricsOf(sim: SimResult, rules: Rules): Metrics {
  const rets = returnsOf(sim.equity);
  const ppy = BARS_PER_YEAR[rules.timeframe];
  const first = sim.equity[0] ?? START_EQUITY;
  const last = sim.equity[sim.equity.length - 1] ?? first;
  const wins = sim.trades.filter((t) => t.netPct > 0).length;
  const m = moments(rets);
  const from = sim.times[0] ?? 0;
  const to = sim.times[sim.times.length - 1] ?? from;
  return {
    totalReturnPct: r2((last / first - 1) * 100),
    cagrPct: r2(cagrPct(first, last, to - from)),
    sharpe: r2(sharpe(rets, ppy)),
    sortino: r2(sortino(rets, ppy)),
    maxDrawdownPct: r2(maxDrawdownPct(sim.equity)),
    winRatePct: sim.trades.length ? r2((wins / sim.trades.length) * 100) : 0,
    trades: sim.trades.length,
    exposurePct: sim.barsEvaluated ? r2((sim.barsInPosition / sim.barsEvaluated) * 100) : 0,
    sr: r6(periodSharpe(rets)),
    T: rets.length,
    skew: r6(m.skew),
    kurtosis: r6(m.kurtosis),
    from,
    to,
  };
}

/** About `n` points of an equity curve, keeping the last. */
export function downsample(times: readonly number[], values: readonly number[], n = 120): [number, number][] {
  if (values.length === 0) return [];
  const stride = Math.max(1, Math.floor(values.length / n));
  const out: [number, number][] = [];
  for (let i = 0; i < values.length; i += stride) out.push([times[i]!, r2(values[i]!)]);
  const lastI = values.length - 1;
  if (out[out.length - 1]![0] !== times[lastI]) out.push([times[lastI]!, r2(values[lastI]!)]);
  return out;
}

type Knob = { get: (r: Rules) => number; set: (r: Rules, v: number) => void; int: boolean };

/** The numbers a walk-forward may tune: each condition's main threshold or length, then the exits. At most three. */
function knobs(rules: Rules): Knob[] {
  const out: Knob[] = [];
  rules.entry.all.forEach((c: Condition, i) => {
    const at = (r: Rules) => r.entry.all[i] as Record<string, unknown>;
    const knob = (field: string, isInt: boolean): Knob => ({
      get: (r) => Number(at(r)[field]),
      set: (r, v) => {
        at(r)[field] = v;
      },
      int: isInt,
    });
    if (c.type === 'ma_cross') out.push(knob('slow', true));
    if (c.type === 'price_vs_ma') out.push(knob('period', true));
    if (c.type === 'rsi') out.push(knob('value', false));
    if (c.type === 'pct_move') out.push(knob('pct', false));
    if (c.type === 'breakout') out.push(knob('bars', true));
    if (c.type === 'funding' && c.ratePct !== undefined) out.push(knob('ratePct', false));
  });
  for (const field of ['stopPct', 'takeProfitPct', 'trailingPct', 'timeStopBars'] as const) {
    if (rules.exits[field] === undefined) continue;
    out.push({
      get: (r) => Number(r.exits[field]),
      set: (r, v) => {
        (r.exits as Record<string, number>)[field] = v;
      },
      int: field === 'timeStopBars',
    });
  }
  return out.slice(0, 3);
}

/** The walk-forward's sweep: each knob at 0.75x, 1x and 1.25x, every combination that is still valid rules. */
export function tuningVariants(rules: Rules): Rules[] {
  const ks = knobs(rules);
  let variants: Rules[] = [structuredClone(rules)];
  for (const k of ks) {
    const next: Rules[] = [];
    for (const v of variants) {
      for (const f of [1, 0.75, 1.25]) {
        const copy = structuredClone(v);
        const raw = k.get(v) * f;
        k.set(copy, k.int ? Math.max(1, Math.round(raw)) : Number(raw.toFixed(4)));
        next.push(copy);
      }
    }
    variants = next;
  }
  const seen = new Set<string>();
  const out: Rules[] = [];
  for (const v of variants) {
    const parsed = RulesSchema.safeParse(v);
    if (!parsed.success) continue;
    const h = rulesHash(parsed.data);
    if (seen.has(h)) continue;
    seen.add(h);
    out.push(parsed.data);
  }
  return out;
}

export type TradeRow = Omit<SimTrade, 'entryPrice' | 'exitPrice'> & { entryPrice: number; exitPrice: number };

export type BacktestReport = {
  instrument: string;
  timeframe: Rules['timeframe'];
  source: string;
  fundingSource: string | null;
  closeOnly: boolean;
  range: { from: number; to: number; bars: number; warmupBars: number };
  costs: { feePct: number; slippagePct: number; feeSource: string; fundingSource: string | null; liquidation: string | null; assumptions: string[] };
  metrics: Metrics;
  equity: [number, number][];
  walkForward: {
    splitAt: number;
    inSample: Metrics;
    /** The variant chosen on the first 70% only, run on the last 30%. */
    outOfSample: Metrics;
    /** The author's own rules on the last 30%, for comparison. */
    outOfSampleAsWritten: Metrics;
    variantsSwept: number;
    chosenIsAsWritten: boolean;
  };
  /** Aggregates of every trade (profit factor, sides, exits, distribution): public, and no trade can be read back from them. */
  tradeStats?: TradeStats;
  /** Author-only parts: the trades and the walk-forward's chosen parameters. */
  sealed: { trades: TradeRow[]; tunedRules: Rules };
  luck: Luck;
};

/** Everything a backtest needs that is not the bars. */
export type ReplayInputs = {
  series: Pick<Series, 'bars' | 'source' | 'closeOnly'>;
  costs: Costs;
  funding?: { lookup: FundingLookup; source: string };
  variantsTried: number;
  trialSharpes: readonly number[];
};

export function replay(rules: Rules, inputs: ReplayInputs): BacktestReport {
  const bars: readonly Bar[] = inputs.series.bars;
  const warm = warmupBars(rules);
  if (bars.length < Math.max(MIN_BARS, warm + 40)) {
    throw new SeriesUnavailable(
      `Only ${bars.length} real ${rules.timeframe} bars exist for this instrument, and this strategy needs ${Math.max(MIN_BARS, warm + 40)} (including ${warm} of indicator warm-up) to be measured.`,
    );
  }
  const span = TIMEFRAME_MS[rules.timeframe];
  const run = (r: Rules, start: number, end: number) =>
    simulate(r, bars, { start, end, costs: inputs.costs, funding: inputs.funding?.lookup, startEquity: START_EQUITY, timeframeMs: span });

  const n = bars.length;
  const full = run(rules, warm, n);
  const split = Math.max(warm + 1, Math.floor(n * IN_SAMPLE_SHARE));

  // The walk-forward: choose on the first 70% only, by per-period Sharpe; the author's rules win a tie.
  const variants = tuningVariants(rules);
  let best = { rules, score: -Infinity };
  for (const v of variants) {
    const score = periodSharpe(returnsOf(run(v, warm, split).equity));
    if (score > best.score + 1e-12) best = { rules: v, score };
  }
  const inSample = run(rules, warm, split);
  const oosChosen = run(best.rules, split, n);
  const oosWritten = run(rules, split, n);

  const metrics = metricsOf(full, rules);
  const outOfSample = metricsOf(oosChosen, best.rules);
  const luck = luckScore({
    sr: metrics.sr,
    T: metrics.T,
    skew: metrics.skew,
    kurtosis: metrics.kurtosis,
    trades: metrics.trades,
    variantsTried: inputs.variantsTried,
    trialSharpes: inputs.trialSharpes,
    oosReturn: outOfSample.totalReturnPct,
  });

  const perp = rules.instrument.kind === 'perp';
  const assumptions = [
    `Entries fill at the close of the bar whose close met every condition, plus ${inputs.costs.slippagePct}% slippage; exits pay the same slippage.`,
    `${inputs.costs.feeSource}, charged on the notional at entry and at exit.`,
    'Inside a bar the stop is assumed to come before the target; a gap through a level fills at the open.',
    'No re-entry on the bar that exited. An open position at the end is marked at the last close and not counted as a trade.',
    `Equity starts at ${START_EQUITY.toLocaleString('en-US')} USDC; each entry commits ${rules.sizePct}% of it as margin.`,
  ];
  if (inputs.series.closeOnly) assumptions.push('This series has daily closes only, so stops and targets are checked at closes.');
  if (perp) {
    assumptions.push(`Funding: every hour held pays (long) or receives (short) the venue's published hourly rate on the notional.`);
    if (full.fundingGaps > 0) assumptions.push(`${full.fundingGaps} bars had no published funding rate, and a funding condition did not hold on them.`);
  }

  return {
    instrument: rules.instrument.kind === 'xstock' ? rules.instrument.symbol : rules.instrument.kind === 'perp' ? `${rules.instrument.market}-PERP` : 'SOL',
    timeframe: rules.timeframe,
    source: inputs.series.source,
    fundingSource: inputs.funding?.source ?? null,
    closeOnly: inputs.series.closeOnly,
    range: { from: bars[warm]!.t, to: bars[n - 1]!.t + span, bars: n - warm, warmupBars: warm },
    costs: {
      feePct: inputs.costs.feePct,
      slippagePct: inputs.costs.slippagePct,
      feeSource: inputs.costs.feeSource,
      fundingSource: inputs.funding?.source ?? null,
      liquidation:
        rules.leverage > 1
          ? `Liquidated (the whole margin lost) when price moves ${((100 / rules.leverage) * (1 - inputs.costs.maintenanceShare)).toFixed(2)}% against the position: a ${inputs.costs.maintenanceShare * 100}% maintenance margin at ${rules.leverage}x.`
          : null,
      assumptions,
    },
    metrics,
    equity: downsample(full.times, full.equity),
    walkForward: {
      splitAt: bars[split]!.t,
      inSample: metricsOf(inSample, rules),
      outOfSample,
      outOfSampleAsWritten: metricsOf(oosWritten, rules),
      variantsSwept: variants.length,
      chosenIsAsWritten: rulesHash(best.rules) === rulesHash(rules),
    },
    tradeStats: tradeStatsOf(full.trades, 'all'),
    sealed: { trades: full.trades.slice(-100), tunedRules: best.rules },
    luck,
  };
}

/** A perp's venue facts from Phoenix, live: the taker fee and the most leverage it allows. */
export async function phoenixFacts(market: string): Promise<{ takerFeePct: number; maxLeverage: number }> {
  let rows: Awaited<ReturnType<typeof phoenixMarkets>>;
  try {
    rows = await phoenixMarkets();
  } catch (e) {
    throw new SeriesUnavailable(`Phoenix's market list could not be read, so the fee and the leverage cap are unknown: ${e instanceof Error ? e.message : String(e)}`);
  }
  const m = rows.find((r) => r.market === market);
  if (!m) throw new SeriesUnavailable(`Phoenix lists no ${market} perp market.`);
  const fee = Number(m.takerFeeRate);
  if (!(fee >= 0 && fee < 0.05)) throw new SeriesUnavailable(`Phoenix reported an unreadable taker fee for ${market}.`);
  return { takerFeePct: fee * 100, maxLeverage: m.maxLeverage };
}

export class LeverageTooHigh extends Error {
  readonly status = 422;
}

/** The costs a fill pays on this instrument: spot's fixed fee, or Phoenix's live taker fee for a perp. */
async function costsFor(rules: Rules): Promise<Costs> {
  if (rules.instrument.kind !== 'perp') return SPOT_COSTS;
  const facts = await phoenixFacts(rules.instrument.market);
  if (rules.leverage > facts.maxLeverage) {
    throw new LeverageTooHigh(`Phoenix allows at most ${facts.maxLeverage}x on ${rules.instrument.market}; these rules ask for ${rules.leverage}x.`);
  }
  return {
    feePct: Number(facts.takerFeePct.toFixed(4)),
    slippagePct: PERP_SLIPPAGE_PCT,
    maintenanceShare: 0.1,
    feeSource: `${facts.takerFeePct.toFixed(3)}% a fill, Phoenix's taker fee for ${rules.instrument.market}`,
    fundingSource: 'phoenix',
  };
}

async function fundingFor(rules: Rules, bars: readonly Bar[]): Promise<ReplayInputs['funding']> {
  if (rules.instrument.kind !== 'perp' || bars.length === 0) return undefined;
  const f = await phoenixFunding(rules.instrument.market, bars[0]!.t, bars[bars.length - 1]!.t + TIMEFRAME_MS[rules.timeframe]);
  return { lookup: fundingLookup(f.points), source: f.source };
}

/** Fetch the real series and the venue facts, then replay. */
export async function backtest(rules: Rules, ctx: { variantsTried: number; trialSharpes: readonly number[]; now?: number }): Promise<BacktestReport> {
  const costs = await costsFor(rules);
  const series = await candles(rules.instrument, rules.timeframe, ctx.now);
  const funding = await fundingFor(rules, series.bars);
  return replay(rules, { series, costs, funding, variantsTried: ctx.variantsTried, trialSharpes: ctx.trialSharpes });
}

/** The shortest window a try may ask for, in bars evaluated: fewer and the numbers would be noise. */
export const MIN_TRY_BARS = 20;

export type TryReport = {
  instrument: string;
  timeframe: Rules['timeframe'];
  source: string;
  closeOnly: boolean;
  days: number;
  startUsdc: number;
  endUsdc: number;
  range: { from: number; to: number; bars: number };
  costs: { feePct: number; slippagePct: number; feeSource: string; fundingSource: string | null };
  metrics: Metrics;
  equity: [number, number][];
  trades: TradeRow[];
  openAtEnd: boolean;
};

/**
 * "Play with it": the listing's own rules on the last `days` of real bars, from `startUsdc`. The indicators warm up on
 * the bars before the window, so the first trade is one the rules could really have taken. Pure once the bars are in.
 */
export function tryReplay(rules: Rules, inputs: Omit<ReplayInputs, 'variantsTried' | 'trialSharpes'>, opts: { days: number; startUsdc: number }): TryReport {
  const bars: readonly Bar[] = inputs.series.bars;
  const span = TIMEFRAME_MS[rules.timeframe];
  const warm = warmupBars(rules);
  const n = bars.length;
  const last = bars[n - 1];
  if (!last) throw new SeriesUnavailable('No real bars came back for this instrument.');
  const cutoff = last.t + span - opts.days * 86_400_000;
  let start = bars.findIndex((b) => b.t >= cutoff);
  if (start < 0) start = n;
  start = Math.max(start, warm);
  if (n - start < MIN_TRY_BARS) {
    throw new SeriesUnavailable(
      `Only ${Math.max(0, n - start)} real ${rules.timeframe} bars fall in that window after ${warm} bars of indicator warm-up, and a try needs ${MIN_TRY_BARS}. Pick a longer period.`,
    );
  }
  const sim = simulate(rules, bars, { start, end: n, costs: inputs.costs, funding: inputs.funding?.lookup, startEquity: opts.startUsdc, timeframeMs: span });
  const metrics = metricsOf(sim, rules);
  return {
    instrument: rules.instrument.kind === 'xstock' ? rules.instrument.symbol : rules.instrument.kind === 'perp' ? `${rules.instrument.market}-PERP` : 'SOL',
    timeframe: rules.timeframe,
    source: inputs.series.source,
    closeOnly: inputs.series.closeOnly,
    days: opts.days,
    startUsdc: opts.startUsdc,
    endUsdc: r2(sim.equity[sim.equity.length - 1] ?? opts.startUsdc),
    range: { from: bars[start]!.t, to: last.t + span, bars: n - start },
    costs: { feePct: inputs.costs.feePct, slippagePct: inputs.costs.slippagePct, feeSource: inputs.costs.feeSource, fundingSource: inputs.funding?.source ?? null },
    metrics,
    equity: downsample(sim.times, sim.equity),
    trades: sim.trades.slice(-100),
    openAtEnd: sim.openAtEnd,
  };
}

/** Fetch the real series and venue facts, then `tryReplay`. */
export async function tryRun(rules: Rules, opts: { days: number; startUsdc: number; now?: number }): Promise<TryReport> {
  const costs = await costsFor(rules);
  const series = await candles(rules.instrument, rules.timeframe, opts.now);
  const funding = await fundingFor(rules, series.bars);
  return tryReplay(rules, { series, costs, funding }, opts);
}
