import { describe, expect, it } from 'vitest';
import type { PredictRow } from '@/trade/predictList';
import { chanceText, elapsed, endsText, groupEvents, initials, payoutMultiple } from './events';
import { chanceAt, chartDomain, placeLabels, seriesToNow, stepPath } from './chanceGeometry';

const row = (p: Partial<PredictRow> & { market: string }): PredictRow => ({
  name: p.market,
  yes: null,
  no: null,
  tradable: true,
  meta: '',
  venue: 'triad',
  ...p,
});

describe('groupEvents', () => {
  it('keeps a venue event as one block with its outcomes likeliest first', () => {
    const events = groupEvents([
      row({ market: '1', name: 'Lula', yes: 54, event: '52', eventTitle: 'Brazil 2026', eventSize: 9, volumeUsd: 100 }),
      row({ market: '2', name: 'Bolsonaro', yes: 28, event: '52', eventTitle: 'Brazil 2026', eventSize: 9, volumeUsd: 20 }),
      row({ market: '3', name: 'Ratinho', yes: 46, event: '52', eventTitle: 'Brazil 2026', eventSize: 9, volumeUsd: 15 }),
      row({ market: '9', name: 'Bitcoin vs Ibovespa', yes: 40, no: 60, yesLabel: 'Bitcoin', noLabel: 'Ibovespa' }),
    ]);
    expect(events).toHaveLength(2);
    expect(events[0]!.title).toBe('Brazil 2026');
    expect(events[0]!.outcomes.map((o) => o.label)).toEqual(['Lula', 'Ratinho', 'Bolsonaro']);
    expect(events[0]!.size).toBe(9);
    expect(events[0]!.volumeUsd).toBe(135);
    expect(events[1]!.binary).toBe(true);
    expect(events[1]!.outcomes.map((o) => [o.label, o.chance, o.side])).toEqual([
      ['Bitcoin', 40, 'yes'],
      ['Ibovespa', 60, 'no'],
    ]);
  });

  it('never merges markets from different venues that share an event id', () => {
    const events = groupEvents([
      row({ market: '1', event: '7', eventTitle: 'A' }),
      row({ market: '2', event: '7', eventTitle: 'B', venue: 'world' }),
    ]);
    expect(events).toHaveLength(2);
  });

  it('leaves volume unknown when no row reports one', () => {
    expect(groupEvents([row({ market: '1' })])[0]!.volumeUsd).toBeNull();
  });
});

describe('figures', () => {
  it('prints the payout multiple the way Polymarket does', () => {
    expect(payoutMultiple(38)).toBe('2.6x');
    expect(payoutMultiple(62)).toBe('1.6x');
    expect(payoutMultiple(5)).toBe('20x');
    expect(payoutMultiple(0.5)).toBeNull();
    expect(payoutMultiple(null)).toBeNull();
  });
  it('prints chance with the ends folded', () => {
    expect(chanceText(54.07)).toBe('54%');
    expect(chanceText(0.4)).toBe('<1%');
    expect(chanceText(99.6)).toBe('>99%');
    expect(chanceText(null)).toBe('—');
  });
  it('initials skip the joining words', () => {
    expect(initials('Luiz Inácio Lula da Silva')).toBe('LS');
    expect(initials('Palmeiras')).toBe('PA');
    expect(initials('< 600M USD')).toBe('6U');
  });
  it('time elapsed is clamped and needs both ends', () => {
    expect(elapsed(100, 200, 150)).toBe(0.5);
    expect(elapsed(100, 200, 500)).toBe(1);
    expect(elapsed(null, 200, 150)).toBeNull();
  });
  it('says when an event ends in UTC', () => {
    expect(endsText(Date.UTC(2027, 9, 4, 23, 59) / 1000, 0)).toBe('Ends 4 Oct 2027');
    expect(endsText(10, 20)).toBe('Ended');
  });
});

describe('chance chart', () => {
  it('ends the line now at the live chance, or holds the last mark', () => {
    expect(seriesToNow([[10, 50], [20, 55]], 54, 30)).toEqual([[10, 50], [20, 55], [30, 54]]);
    expect(seriesToNow([[10, 50]], null, 30)).toEqual([[10, 50], [30, 50]]);
  });
  it('pads a flat line to at least 20 points and stays inside 0–100', () => {
    const d = chartDomain([[[0, 54], [10, 54]]])!;
    expect(d.hi - d.lo).toBeGreaterThanOrEqual(20);
    const low = chartDomain([[[0, 1], [10, 3]]])!;
    expect(low.lo).toBe(0);
    const high = chartDomain([[[0, 99], [10, 97]]])!;
    expect(high.hi).toBe(100);
  });
  it('draws steps, never slopes between fills', () => {
    const d = { t0: 0, t1: 10, lo: 0, hi: 100 };
    expect(stepPath([[0, 50], [10, 100]], d, 100, 100)).toBe('M0,50H100V0');
  });
  it('pushes overlapping labels apart and keeps them in the box', () => {
    const tops = placeLabels([50, 52], 40, 200);
    expect(Math.abs(tops[1]! - tops[0]!)).toBeGreaterThanOrEqual(40);
    const edge = placeLabels([195, 198], 40, 200);
    expect(Math.max(...edge) + 40).toBeLessThanOrEqual(200);
    expect(Math.min(...edge)).toBeGreaterThanOrEqual(0);
  });
});

describe('chance chart scrub', () => {
  it('reads the step the finger is on: the last mark at or before it', () => {
    const s: [number, number][] = [
      [100, 40],
      [200, 55],
      [300, 52],
    ];
    expect(chanceAt(s, 50)).toBe(40);
    expect(chanceAt(s, 100)).toBe(40);
    expect(chanceAt(s, 250)).toBe(55);
    expect(chanceAt(s, 999)).toBe(52);
    expect(chanceAt([], 10)).toBeNull();
  });
});
