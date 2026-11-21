import { describe, expect, it } from 'vitest';
import type { CrewCall } from '@/crew/api';
import { clubRecord, ranked } from './record';

const buy = (market: string, entryPrice: number | null): { call: CrewCall } => ({
  call: { kind: 'stocks', market, venue: 'jupiter', side: 'buy', entryPrice },
});
const short = (market: string, entryPrice: number, leverage = 1): { call: CrewCall } => ({
  call: { kind: 'perps', market, venue: 'drift', side: 'short', leverage, entryPrice },
});

describe('a club’s record', () => {
  const prices: Record<string, number> = { NVDAx: 110, TSLAx: 90, SOL: 95 };
  const nowOf = (c: CrewCall) => prices[c.market] ?? null;

  it('prices each call in its caller’s favour, a short that falls as a gain, a perp at its leverage', () => {
    const r = clubRecord([buy('NVDAx', 100), buy('TSLAx', 100), short('SOL', 100, 2)], nowOf);
    expect(r).toMatchObject({ calls: 3, priced: 3, up: 2 });
    expect(r.hitPct).toBeCloseTo(66.67, 1);
    // +10, −10, +10 (5% × 2)
    expect(r.avgPct).toBeCloseTo(10 / 3, 5);
  });

  it('leaves out a call it cannot price, and says nothing when none can be', () => {
    expect(clubRecord([buy('NVDAx', null), buy('AAPLx', 100)], nowOf)).toEqual({
      calls: 2,
      priced: 0,
      up: 0,
      hitPct: null,
      avgPct: null,
    });
  });

  it('ranks clubs with a record by return, then the rest in the order given', () => {
    const records = { a: 2, b: null, c: 9, d: null } as Record<string, number | null>;
    const order = ranked(['a', 'b', 'c', 'd'], (k) => ({ calls: 1, priced: 1, up: 1, hitPct: 100, avgPct: records[k]! }));
    expect(order).toEqual(['c', 'a', 'b', 'd']);
  });
});
