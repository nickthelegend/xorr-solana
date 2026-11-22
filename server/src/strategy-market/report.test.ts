import { describe, expect, it } from 'vitest';
import { distributionOf, drawdownOf, niceStep, sparkOf, tradeStatsOf } from './report.js';

const t = (side: 'long' | 'short', netPct: number, exit: 'stop' | 'take_profit' | 'time' = 'time', bars = 2) => ({
  side,
  bars,
  exit,
  grossPct: netPct + 0.2,
  feesPct: 0.15,
  fundingPct: 0.05,
  netPct,
});

describe('tradeStatsOf', () => {
  it('splits winners from losers and divides their sums for the profit factor', () => {
    const s = tradeStatsOf([t('long', 4), t('long', -2), t('short', 2), t('short', -1)], 'all');
    expect(s.trades).toBe(4);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(2);
    expect(s.profitFactor).toBe(2); // (4 + 2) / (2 + 1)
    expect(s.avgWinPct).toBe(3);
    expect(s.avgLossPct).toBe(-1.5);
    expect(s.expectancyPct).toBe(0.75);
    expect(s.bestPct).toBe(4);
    expect(s.worstPct).toBe(-2);
  });

  it('has no profit factor without a losing trade, rather than an infinite one', () => {
    expect(tradeStatsOf([t('long', 1), t('long', 3)], 'all').profitFactor).toBeNull();
  });

  it('reports the long and short sides apart', () => {
    const s = tradeStatsOf([t('long', 4), t('long', -2), t('short', 2)], 'all');
    expect(s.long).toEqual({ trades: 2, wins: 1, winRatePct: 50, netSumPct: 2, avgPct: 1 });
    expect(s.short).toEqual({ trades: 1, wins: 1, winRatePct: 100, netSumPct: 2, avgPct: 2 });
  });

  it('counts exits, streaks and the cost structure', () => {
    const s = tradeStatsOf([t('long', 1, 'take_profit'), t('long', -1, 'stop'), t('long', -1, 'stop'), t('long', 2, 'time', 4)], 'latest');
    expect(s.basis).toBe('latest');
    expect(s.exits).toEqual({ stop: 2, take_profit: 1, trailing: 0, time: 1, liquidation: 0 });
    expect(s.maxLossStreak).toBe(2);
    expect(s.maxWinStreak).toBe(1);
    expect(s.avgBars).toBe(2.5);
    expect(s.structure).toEqual({ grossSumPct: 1.8, feesSumPct: 0.6, fundingSumPct: 0.2, netSumPct: 1 });
  });

  it('is empty, not NaN, with no trades', () => {
    const s = tradeStatsOf([], 'all');
    expect(s.profitFactor).toBeNull();
    expect(s.avgWinPct).toBeNull();
    expect(s.distribution).toEqual([]);
    expect(s.long.winRatePct).toBeNull();
  });
});

describe('distributionOf', () => {
  it('puts every return in exactly one round-edged bucket', () => {
    const rs = [-3.3, -1.2, -0.4, 0, 0.7, 0.9, 2.8, 8.8];
    const d = distributionOf(rs);
    expect(d.reduce((a, b) => a + b.count, 0)).toBe(rs.length);
    expect(d[0]!.fromPct).toBeLessThanOrEqual(-3.3);
    expect(d[d.length - 1]!.toPct).toBeGreaterThan(8.8);
    expect(d.some((b) => b.fromPct === 0)).toBe(true);
  });

  it('uses one bucket when every return is the same', () => {
    expect(distributionOf([1.5, 1.5])).toEqual([{ fromPct: 1.5, toPct: 1.5, count: 2 }]);
  });
});

describe('helpers', () => {
  it('rounds steps to 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(0.7)).toBe(1);
    expect(niceStep(1.3)).toBe(2);
    expect(niceStep(3)).toBe(5);
    expect(niceStep(12)).toBe(20);
  });

  it('measures drawdown from the running high', () => {
    expect(drawdownOf([[1, 100], [2, 120], [3, 90], [4, 130]])).toEqual([[1, 0], [2, 0], [3, -25], [4, 0]]);
  });

  it('keeps the first and last point of a sparkline', () => {
    const xs = Array.from({ length: 200 }, (_, i) => i);
    const s = sparkOf(xs, 40);
    expect(s).toHaveLength(40);
    expect(s[0]).toBe(0);
    expect(s[39]).toBe(199);
  });
});
