/**
 * The replay, held to real history: the fixtures are candles fetched from Phoenix, GeckoTerminal and CoinGecko by
 * `scripts/fetch-strategy-fixtures.ts`, each file carrying its source and the date it was fetched.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SPOT_COSTS, replay, tuningVariants } from './backtest.js';
import { exitCheck, fundingLookup, simulate, tradeReturns, type Costs } from './engine.js';
import { RulesSchema, rulesHash } from './rules.js';
import type { Bar } from './candles.js';

const here = dirname(fileURLToPath(import.meta.url));
type Fixture = { source: string; fetchedAt: string; bars: Bar[]; closeOnly: boolean; funding?: { points: { t: number; ratePct: number }[]; source: string }; venue?: { takerFeePct: number; maxLeverage: number } };
const fixture = (name: string): Fixture => JSON.parse(readFileSync(join(here, 'fixtures', `${name}.json`), 'utf8')) as Fixture;

const perp = fixture('sol-perp-1d');
const sol = fixture('sol-1d');
const nvda = fixture('nvdax-1d');
const perpCosts: Costs = { feePct: perp.venue!.takerFeePct, slippagePct: 0.05, maintenanceShare: 0.1, feeSource: 'Phoenix taker fee', fundingSource: 'phoenix' };

const shortCross = RulesSchema.parse({
  version: 1,
  instrument: { kind: 'perp', market: 'SOL', venue: 'phoenix' },
  timeframe: '1d',
  entry: { all: [{ type: 'ma_cross', ma: 'ema', fast: 10, slow: 30, direction: 'below' }] },
  side: 'short',
  sizePct: 50,
  leverage: 2,
  exits: { stopPct: 8, takeProfitPct: 20, timeStopBars: 30 },
});
const rsiDip = RulesSchema.parse({
  version: 1,
  instrument: { kind: 'sol' },
  timeframe: '1d',
  entry: { all: [{ type: 'rsi', period: 14, op: 'below', value: 30 }] },
  side: 'long',
  sizePct: 100,
  exits: { takeProfitPct: 15, stopPct: 10, timeStopBars: 20 },
});

describe('fixtures', () => {
  it('are real series with their source and fetch date', () => {
    for (const f of [perp, sol, nvda]) {
      expect(f.source).toMatch(/Phoenix|GeckoTerminal|CoinGecko/);
      expect(Date.parse(f.fetchedAt)).toBeGreaterThan(Date.parse('2026-11-01'));
      expect(f.bars.length).toBeGreaterThan(150);
      for (let i = 1; i < f.bars.length; i++) expect(f.bars[i]!.t - f.bars[i - 1]!.t).toBe(86_400_000);
    }
    expect(perp.funding!.points.length).toBeGreaterThan(5000);
  });
});

describe('the replay on real candles', () => {
  const perpInputs = { series: perp, costs: perpCosts, funding: { lookup: fundingLookup(perp.funding!.points), source: perp.funding!.source }, variantsTried: 3, trialSharpes: [] };

  it('is deterministic', () => {
    expect(JSON.stringify(replay(shortCross, perpInputs))).toBe(JSON.stringify(replay(shortCross, perpInputs)));
  });

  it('every trade obeys its own exits and costs', () => {
    const rep = replay(shortCross, perpInputs);
    expect(rep.sealed.trades.length).toBe(rep.metrics.trades);
    expect(rep.metrics.trades).toBeGreaterThan(0);
    for (const t of rep.sealed.trades) {
      expect(t.side).toBe('short');
      expect(t.bars).toBeLessThanOrEqual(30);
      // A stop 8% away at 2x loses about 16% of margin plus costs; a gap can be worse, but never past the whole margin.
      if (t.exit === 'stop') expect(t.grossPct).toBeLessThanOrEqual(-15.9);
      if (t.exit === 'take_profit') expect(t.grossPct).toBeGreaterThan(39);
      expect(t.feesPct).toBeCloseTo(perpCosts.feePct * 2 * (1 + t.exitPrice / t.entryPrice), 6);
      expect(t.netPct).toBeCloseTo(Math.max(-100, t.grossPct - t.feesPct - t.fundingPct), 9);
      expect(t.netPct).toBeGreaterThanOrEqual(-100);
    }
  });

  it("charges the venue's funding: a short earns a positive rate, a long pays it", () => {
    const f = fundingLookup(perp.funding!.points);
    const from = perp.bars[200]!.t;
    const to = perp.bars[230]!.t;
    const sum = f.sum(from, to);
    expect(sum).not.toBe(0);
    const long = tradeReturns({ ...shortCross, side: 'long' }, 'long', 100, 100, 'time', perpCosts, sum);
    const short = tradeReturns(shortCross, 'short', 100, 100, 'time', perpCosts, sum);
    expect(long.fundingPct).toBeCloseTo(sum * 2, 12);
    expect(short.fundingPct).toBeCloseTo(-sum * 2, 12);
  });

  it('the walk-forward tunes on the first 70% only and reports the last 30% apart', () => {
    const rep = replay(shortCross, perpInputs);
    const wf = rep.walkForward;
    expect(wf.variantsSwept).toBe(27);
    expect(wf.inSample.to).toBeLessThanOrEqual(wf.splitAt + 86_400_000);
    expect(wf.outOfSample.from).toBe(wf.splitAt);
    expect(wf.outOfSampleAsWritten.from).toBe(wf.splitAt);
    expect(rep.luck.oosReturn).toBe(wf.outOfSample.totalReturnPct);
    // The OOS slice is about 30% of the bars.
    const span = rep.range.to - rep.range.from;
    expect((wf.outOfSample.to - wf.outOfSample.from) / span).toBeGreaterThan(0.25);
  });

  it('a spot strategy on close-only SOL closes says so and trades only long', () => {
    const rep = replay(rsiDip, { series: sol, costs: SPOT_COSTS, variantsTried: 1, trialSharpes: [] });
    expect(rep.closeOnly).toBe(true);
    expect(rep.costs.assumptions.some((a) => a.includes('daily closes only'))).toBe(true);
    expect(rep.luck.luckBenchmarkSharpe).toBe(0);
    for (const t of rep.sealed.trades) {
      expect(t.side).toBe('long');
      expect(t.fundingPct).toBe(0);
    }
  });

  it('an xStock series replays too', () => {
    const r = RulesSchema.parse({ ...rsiDip, instrument: { kind: 'xstock', symbol: 'NVDAx' }, entry: { all: [{ type: 'breakout', bars: 20, direction: 'high' }] }, exits: { trailingPct: 6 } });
    const rep = replay(r, { series: nvda, costs: SPOT_COSTS, variantsTried: 1, trialSharpes: [] });
    expect(rep.metrics.T).toBeGreaterThan(100);
    expect(rep.metrics.exposurePct).toBeGreaterThan(0);
  });

  it('refuses a series too short to measure rather than inventing bars', () => {
    expect(() => replay(shortCross, { ...perpInputs, series: { ...perp, bars: perp.bars.slice(0, 100) } })).toThrow(/Only 100 real 1d bars/);
  });
});

describe('inside a bar', () => {
  const pos = { side: 'long' as const, reference: 100, peak: 110, barsHeld: 0 };
  const rules = RulesSchema.parse({ ...rsiDip, exits: { stopPct: 5, takeProfitPct: 10, trailingPct: 4 } });

  it('a bar touching both the stop and the target is a stop', () => {
    expect(exitCheck(rules, pos, { o: 101, h: 111, l: 94, c: 105 }, 0.1, true)).toEqual({ exit: 'stop', price: 95 });
  });

  it('a gap through the stop fills at the open', () => {
    expect(exitCheck(rules, pos, { o: 90, h: 92, l: 89, c: 91 }, 0.1, true)).toEqual({ exit: 'stop', price: 90 });
  });

  it('the trailing stop trails the best price since entry', () => {
    expect(exitCheck(rules, pos, { o: 107, h: 108, l: 105, c: 106 }, 0.1, true)).toEqual({ exit: 'trailing', price: 105.6 });
  });

  it('liquidation comes before a stop set past it', () => {
    const lev = RulesSchema.parse({ ...shortCross, exits: { stopPct: 9 }, leverage: 10 });
    const short = { side: 'short' as const, reference: 100, peak: 100, barsHeld: 0 };
    const hit = exitCheck(lev, short, { o: 100, h: 109.5, l: 99, c: 101 }, 0.1, true);
    expect(hit?.exit).toBe('liquidation');
    expect(hit?.price).toBeCloseTo(109, 9);
  });

  it('the simulation of a constant series never trades and never moves', () => {
    const flat: Bar[] = Array.from({ length: 200 }, (_, i) => ({ t: i * 86_400_000, o: 50, h: 50, l: 50, c: 50 }));
    const sim = simulate(shortCross, flat, { start: 91, end: 200, costs: perpCosts });
    expect(sim.trades).toEqual([]);
    expect(new Set(sim.equity)).toEqual(new Set([10_000]));
  });
});

describe('the tuning sweep', () => {
  it('varies at most three knobs by a quarter either way and keeps only valid rules', () => {
    const v = tuningVariants(shortCross);
    expect(v.length).toBe(27);
    expect(v.some((r) => rulesHash(r) === rulesHash(shortCross))).toBe(true);
    expect(new Set(v.map((r) => (r.entry.all[0] as { slow: number }).slow))).toEqual(new Set([30, 23, 38]));
  });
});
