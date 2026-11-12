import { describe, expect, it } from 'vitest';
import { basisFromFills, realisedTotals, unrealised } from './basis';
import type { Fill } from '@/data/me';

let n = 0;
const fill = (over: Partial<Fill>): Fill => ({
  signature: `s${n++}`,
  kind: 'stocks',
  market: 'NVDAx',
  venue: 'jupiter',
  side: 'buy',
  amount: '0',
  amountUnit: 'USDC',
  leverage: null,
  units: 1,
  price: 100,
  priceUnit: 'USD',
  notional: 100,
  notionalUnit: 'USD',
  xorrFee: null,
  networkFeeSol: 0.000005,
  slot: n,
  landedAt: `2026-11-1${n % 10}T00:00:00.000Z`,
  solscan: '',
  ...over,
});

describe('cost basis from your own fills', () => {
  it('averages buys and realises a sale against the average', () => {
    const [b] = basisFromFills([
      fill({ landedAt: '2026-11-10T00:00:00Z', units: 1, notional: 100 }),
      fill({ landedAt: '2026-11-11T00:00:00Z', units: 1, notional: 120 }),
      fill({ landedAt: '2026-11-12T00:00:00Z', side: 'sell', units: 1, notional: 130 }),
    ]);
    expect(b).toMatchObject({ units: 1, cost: 110, realised: 20, incomplete: false });
  });

  it('marks a sale of more than these fills bought incomplete and realises only the covered part', () => {
    const [b] = basisFromFills([
      fill({ landedAt: '2026-11-10T00:00:00Z', units: 1, notional: 100 }),
      fill({ landedAt: '2026-11-11T00:00:00Z', side: 'sell', units: 2, notional: 300 }),
    ]);
    expect(b).toMatchObject({ units: 0, cost: 0, realised: 50, incomplete: true });
  });

  it('keeps memes in SOL apart from stocks in dollars, and skips perps and predictions', () => {
    const bases = basisFromFills([
      fill({ landedAt: '2026-11-10T00:00:00Z' }),
      fill({ landedAt: '2026-11-10T00:00:01Z', kind: 'memes', market: 'BONK', units: 1000, notional: 0.5, notionalUnit: 'SOL' }),
      fill({ landedAt: '2026-11-11T00:00:00Z', kind: 'memes', market: 'BONK', side: 'sell', units: 1000, notional: 0.7, notionalUnit: 'SOL' }),
      fill({ kind: 'perps', market: 'SOL-PERP', side: 'long' }),
    ]);
    expect(bases.map((b) => b.market).sort()).toEqual(['BONK', 'NVDAx']);
    const t = realisedTotals(bases);
    expect(t.sol).toBeCloseTo(0.2, 9);
    expect(t).toMatchObject({ usd: 0, anyUsd: false, anySol: true, incomplete: false });
  });

  it('treats a fill whose transaction was not read as an unknown, not a zero', () => {
    const [b] = basisFromFills([fill({ units: null, notional: null })]);
    expect(b).toMatchObject({ units: 0, incomplete: true });
  });
});

describe('unrealised on a held stock', () => {
  const [b] = basisFromFills([fill({ units: 2, notional: 200 })]);
  it('is the live value against the cost of the held units', () => {
    expect(unrealised(b, 2, 260)).toBe(60);
    expect(unrealised(b, 1, 130)).toBe(30);
  });
  it('is unknown when the chain holds more than the fills bought', () => {
    expect(unrealised(b, 3, 390)).toBeNull();
    expect(unrealised(undefined, 1, 100)).toBeNull();
  });
});
