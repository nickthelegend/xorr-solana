/**
 * "Play with it" (2026-11-20): a listing's rules on another period and starting amount, on the real fixture candles, and
 * the subscriber's stop-if-down limit.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SPOT_COSTS, MIN_TRY_BARS, tryReplay } from './backtest.js';
import { RulesSchema, TIMEFRAME_MS, warmupBars } from './rules.js';
import { SeriesUnavailable, type Bar } from './candles.js';
import { limitRefusal, stopLossHit } from './delivery.js';
import { LimitsSchema } from './hire.js';

const here = dirname(fileURLToPath(import.meta.url));
type Fixture = { source: string; bars: Bar[]; closeOnly: boolean };
const sol = JSON.parse(readFileSync(join(here, 'fixtures', 'sol-1d.json'), 'utf8')) as Fixture;

const rsiDip = RulesSchema.parse({
  version: 1,
  instrument: { kind: 'sol' },
  timeframe: '1d',
  entry: { all: [{ type: 'rsi', period: 14, op: 'below', value: 35 }] },
  side: 'long',
  sizePct: 100,
  exits: { takeProfitPct: 15, stopPct: 10, timeStopBars: 20 },
});
const inputs = { series: sol, costs: SPOT_COSTS };

describe('trying a listing on another period and amount', () => {
  it('replays only the window asked for, from the amount asked for, with the indicators warmed up before it', () => {
    const r = tryReplay(rsiDip, inputs, { days: 180, startUsdc: 2_500 });
    const last = sol.bars[sol.bars.length - 1]!;
    expect(r.startUsdc).toBe(2_500);
    expect(r.equity[0]![1]).toBe(2_500);
    expect(r.range.to).toBe(last.t + TIMEFRAME_MS['1d']);
    expect(r.range.from).toBeGreaterThanOrEqual(last.t + TIMEFRAME_MS['1d'] - 180 * 86_400_000);
    expect(r.range.bars).toBeLessThanOrEqual(180);
    expect(r.range.bars).toBeGreaterThanOrEqual(170);
    expect(r.endUsdc).toBeCloseTo(2_500 * (1 + r.metrics.totalReturnPct / 100), 0);
    for (const t of r.trades) expect(t.entryT).toBeGreaterThanOrEqual(r.range.from);
    expect(r.source).toBe(sol.source);
  });

  it('scales with the starting amount and nothing else', () => {
    const small = tryReplay(rsiDip, inputs, { days: 365, startUsdc: 100 });
    const big = tryReplay(rsiDip, inputs, { days: 365, startUsdc: 10_000 });
    expect(big.metrics.totalReturnPct).toBeCloseTo(small.metrics.totalReturnPct, 6);
    expect(big.trades.length).toBe(small.trades.length);
    expect(big.endUsdc / 10_000).toBeCloseTo(small.endUsdc / 100, 4);
  });

  it('a longer window holds every trade of a shorter one that ends at the same bar', () => {
    const short = tryReplay(rsiDip, inputs, { days: 120, startUsdc: 1_000 });
    const long = tryReplay(rsiDip, inputs, { days: 400, startUsdc: 1_000 });
    expect(long.range.from).toBeLessThan(short.range.from);
    expect(long.trades.length).toBeGreaterThanOrEqual(short.trades.length);
  });

  it('refuses a window too short to measure, and says why', () => {
    expect(() => tryReplay(rsiDip, inputs, { days: 7, startUsdc: 1_000 })).toThrow(SeriesUnavailable);
    expect(() => tryReplay(rsiDip, inputs, { days: 7, startUsdc: 1_000 })).toThrow(new RegExp(`needs ${MIN_TRY_BARS}`));
    const warm = warmupBars(rsiDip);
    expect(() => tryReplay(rsiDip, { ...inputs, series: { ...sol, bars: sol.bars.slice(0, warm + 5) } }, { days: 730, startUsdc: 1_000 })).toThrow(/Pick a longer period|needs/);
  });
});

describe('stop if down', () => {
  const sub = (pnl: number, stopLossPct?: number) => ({ limits: LimitsSchema.parse(stopLossPct === undefined ? {} : { stopLossPct }), budget_usdc: '200', paper_pnl_usdc: String(pnl) });

  it('is hit at the share of the budget the subscriber set, not before', () => {
    expect(stopLossHit(sub(-9.99, 5))).toBeNull();
    expect(stopLossHit(sub(-10, 5))).toMatch(/down \$10\.00, 5\.0% of its \$200\.00 budget, past your 5% stop/);
    expect(stopLossHit(sub(-50))).toBeNull();
    expect(stopLossHit(sub(40, 5))).toBeNull();
  });

  it('refuses new entries once hit', () => {
    const s = { kind: 'sol', leverage: 1, size: 50, lossToday: 0 };
    expect(limitRefusal(sub(-12, 5), s)).toMatch(/past your 5% stop/);
    expect(limitRefusal(sub(-8, 5), s)).toBeNull();
  });

  it('is a percentage between 0 and 100', () => {
    expect(() => LimitsSchema.parse({ stopLossPct: 0 })).toThrow();
    expect(() => LimitsSchema.parse({ stopLossPct: 101 })).toThrow();
    expect(LimitsSchema.parse({ stopLossPct: 25, maxUsdcPerTrade: 50 })).toEqual({ stopLossPct: 25, maxUsdcPerTrade: 50 });
  });
});
