import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  basisLine,
  curveTone,
  drawdownArea,
  exitRows,
  filterChips,
  filterKey,
  histogramBars,
  holdText,
  inSampleShare,
  linePath,
  profitFactorText,
  sideCells,
  structureRows,
  withoutFilter,
} from './report';

describe('the list filters', () => {
  it('says each filter that is on, in the sheet order, and counts them', () => {
    const f = { minSharpe: 0.5, maxDrawdown: 20, minTrades: 10, minWinRate: 40, sealed: false };
    expect(filterChips(f).map((c) => c.label)).toEqual(['Sharpe ≥ 0.5', 'Drawdown ≤ 20%', '10+ trades', 'Win rate ≥ 40%', 'Open rules']);
    expect(activeFilterCount(f)).toBe(5);
    expect(activeFilterCount({})).toBe(0);
    expect(filterChips({ minSharpe: 1 })[0]!.label).toBe('Sharpe ≥ 1');
  });

  it('a Sharpe floor of zero is a filter, not an absent one', () => {
    expect(activeFilterCount({ minSharpe: 0 })).toBe(1);
    expect(filterKey({ minSharpe: 0 })).not.toBe(filterKey({}));
  });

  it('drops one filter without touching the others or the original', () => {
    const f = { minSharpe: 1, sealed: true };
    const g = withoutFilter(f, 'sealed');
    expect(g).toEqual({ minSharpe: 1 });
    expect(f).toEqual({ minSharpe: 1, sealed: true });
  });
});

describe('small chart geometry', () => {
  it('colours a curve by where it ended against where it began', () => {
    expect(curveTone([10_000, 9_000, 10_400])).toBe('up');
    expect(curveTone([10_000, 10_500, 9_843])).toBe('down');
    expect(curveTone([10_000, 10_000])).toBe('neutral');
    expect(curveTone([10_000])).toBe('neutral');
    expect(curveTone(undefined)).toBe('neutral');
  });

  it('draws a line inside its box, and nothing for under two points', () => {
    const d = linePath([0, 10, 5], 100, 20, 0);
    expect(d).toBe('M0.00,20.00 L50.00,0.00 L100.00,10.00');
    expect(linePath([1], 100, 20)).toBe('');
    // A flat line sits in the middle of the box.
    expect(linePath([3, 3], 10, 20, 0)).toBe('M0.00,10.00 L10.00,10.00');
  });

  it('hangs the drawdown from the top and finds its deepest point', () => {
    const { d, deepest } = drawdownArea([0, -5, -10, -2], 30, 10, 0);
    expect(deepest).toEqual({ index: 2, pct: -10 });
    expect(d.startsWith('M0.00,0 ')).toBe(true);
    expect(d).toContain('L20.00,10.00');
    expect(drawdownArea([0, 0, 0], 30, 10).deepest).toBeNull();
  });

  it('colours a histogram bucket by which side of zero it is on', () => {
    const bars = histogramBars([
      { fromPct: -10, toPct: 0, count: 14 },
      { fromPct: 0, toPct: 10, count: 3 },
      { fromPct: 50, toPct: 60, count: 1 },
    ]);
    expect(bars.map((b) => b.tone)).toEqual(['down', 'up', 'up']);
    expect(bars[0]!.share).toBe(1);
    expect(histogramBars([{ fromPct: -2, toPct: 3, count: 1 }])[0]!.tone).toBe('neutral');
    expect(histogramBars([])).toEqual([]);
  });
});

describe('the report words', () => {
  it('a null profit factor means no losing trade, unless there were no trades', () => {
    expect(profitFactorText(null, 4)).toBe('No losing trade');
    expect(profitFactorText(null, 4, true)).toBe('No loss');
    expect(profitFactorText(null, 0)).toBe('—');
    expect(profitFactorText(0.57, 18)).toBe('0.57');
    expect(profitFactorText(0, 1)).toBe('0.00');
  });

  it('says when the trade figures are from the latest trades only', () => {
    expect(basisLine({ basis: 'latest', trades: 100 }, 240)).toBe('Trade figures from the last 100 of 240 trades');
    expect(basisLine({ basis: 'all', trades: 18 }, 18)).toBeNull();
    expect(basisLine(null, 18)).toBeNull();
  });

  it('says a hold in bars and in time', () => {
    expect(holdText(17.3, '4h')).toEqual({ bars: '17.3 bars', time: '2.9 days' });
    expect(holdText(6, '1h')).toEqual({ bars: '6 bars', time: '6 hours' });
    expect(holdText(1, '1d')).toEqual({ bars: '1 bar', time: '24 hours' });
    expect(holdText(null, '1d')).toEqual({ bars: '—', time: null });
  });

  it('lists why trades ended, most common first, and always says how many were liquidated', () => {
    const rows = exitRows({ stop: 10, take_profit: 0, trailing: 8, time: 0, liquidation: 0 });
    expect(rows.map((r) => [r.label, r.count])).toEqual([
      ['Stop loss', 10],
      ['Trailing stop', 8],
      ['Liquidated', 0],
    ]);
    expect(rows[0]!.share).toBeCloseTo(10 / 18);
  });

  it('splits the returns into gross, fees, funding and net that add up', () => {
    const rows = structureRows({ grossSumPct: -52.48, feesSumPct: 3.76, fundingSumPct: -4.43, netSumPct: -51.81 });
    expect(rows.map((r) => r.label)).toEqual(['Sum of gross returns', 'Sum of fees', 'Sum of funding received', 'Sum of net returns']);
    const [gross, fees, funding, net] = rows.map((r) => r.pct);
    expect(gross! + fees! + funding!).toBeCloseTo(net!, 2);
    // Spot has no funding row at all.
    expect(structureRows({ grossSumPct: 5, feesSumPct: 1, fundingSumPct: 0, netSumPct: 4 }).map((r) => r.key)).toEqual(['gross', 'fees', 'net']);
  });

  it('reads the walk-forward split from its date', () => {
    expect(inSampleShare({ from: 0, to: 100 }, 70)).toBe(70);
    expect(inSampleShare({ from: 0, to: 100 }, 0)).toBeNull();
    expect(inSampleShare(undefined, 70)).toBeNull();
  });

  it('says a side with no trades as empty, never as a zero return', () => {
    expect(sideCells({ trades: 0, wins: 0, winRatePct: null, netSumPct: 0, avgPct: null })).toEqual({ trades: '0', winRate: '—', avg: '—', sum: '—' });
    expect(sideCells({ trades: 18, wins: 4, winRatePct: 22.22, netSumPct: -51.81, avgPct: -2.88 })).toEqual({
      trades: '18',
      winRate: '22%',
      avg: '−2.88%',
      sum: '−51.8%',
    });
  });
});
