import { describe, expect, it } from 'vitest';
import { traderRecord } from './traderRecord';
import type { CrewCall } from './api';

const call = (over: Partial<CrewCall>): { call: CrewCall } => ({
  call: { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', entryPrice: 100, ...over },
});

describe('a caller’s record at today’s prices', () => {
  it('counts calls in the caller’s favour, a short that fell included, and takes the middle move', () => {
    const now = (c: CrewCall) => ({ NVDAx: 110, TSLAx: 90, AAPLx: 95 })[c.market] ?? null;
    const r = traderRecord(
      [
        call({}), // +10%
        call({ market: 'TSLAx', side: 'sell' }), // a sale that fell: +10%
        call({ market: 'AAPLx' }), // -5%
      ],
      now,
    );
    expect(r).toEqual({ priced: 3, up: 2, median: 10 });
  });

  it('leaves out calls with no entry or no live price, rather than counting them as flat', () => {
    const r = traderRecord([call({ entryPrice: null }), call({ market: 'GONEx' })], () => null);
    expect(r).toEqual({ priced: 0, up: 0, median: null });
  });

  it('applies a perp call’s leverage, as the call card does', () => {
    const r = traderRecord([call({ kind: 'perps', market: 'SOL-PERP', side: 'long', leverage: 5 })], () => 102);
    expect(r.median).toBeCloseTo(10, 9);
  });
});
