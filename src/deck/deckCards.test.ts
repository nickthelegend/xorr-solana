import { describe, expect, it } from 'vitest';
import { actionFor, interleave, memeCards, perpCards, stockCards } from './deckCards';

const stock = (symbol: string, price: number | null, change: number | null) => ({
  symbol,
  name: `${symbol} Inc. xStock`,
  address: `${symbol}-mint`,
  decimals: 8,
  sector: 'Tech',
  price,
  underlyingPrice: null,
  change24hPct: change,
  liquidityUsd: 1000,
  underlyingAt: null,
  feed: 'live' as const,
});

describe('the Discover deck', () => {
  it('leaves out a market nobody priced, and leads with the day’s biggest stock moves', () => {
    const cards = stockCards([stock('AAPLx', 200, 0.4), stock('TSLAx', 300, -5.2), stock('NOPEx', null, 9)]);
    expect(cards.map((c) => c.symbol)).toEqual(['TSLAx', 'AAPLx']);
    expect(cards[0]!.name).toBe('TSLAx Inc.');
    expect(cards[0]!.asset).toEqual({ kind: 'stocks', market: 'TSLAx', name: 'TSLAx', venue: 'jupiter' });
  });

  it('puts the perp majors first and carries the first venue and the leverage cap', () => {
    const cards = perpCards([
      { row: { market: 'DOGE-PERP', markPrice: 0.1, maxLeverage: 10 }, venues: ['bullet'] },
      { row: { market: 'SOL-PERP', markPrice: 150, maxLeverage: 50 }, venues: ['phoenix', 'jupperps'] },
      { row: { market: 'X-PERP', markPrice: null, maxLeverage: 5 }, venues: ['bulk'] },
    ]);
    expect(cards.map((c) => c.symbol)).toEqual(['SOL-PERP', 'DOGE-PERP']);
    expect(cards[0]!.asset).toMatchObject({ kind: 'perps', venue: 'phoenix', maxLeverage: 50 });
    expect(cards[0]!.change).toBeNull();
  });

  it('orders memes by volume and shows a checked safety badge only', () => {
    const pool = (symbol: string, vol: number, badge: string) => ({
      pool: `${symbol}-pool`,
      mint: `${symbol}-mint`,
      name: symbol,
      symbol,
      priceUsd: 0.01,
      marketCapUsd: 1e6,
      liquidityUsd: 1e5,
      volume24hUsd: vol,
      safety: { badge, score: null },
    });
    const cards = memeCards([pool('A', 10, 'Unchecked'), pool('B', 99, 'Good')]);
    expect(cards.map((c) => c.symbol)).toEqual(['B', 'A']);
    expect(cards[0]!.facts.some((f) => f.kind === 'safety')).toBe(true);
    expect(cards[1]!.facts.some((f) => f.kind === 'safety')).toBe(false);
  });

  it('takes the kinds in turn and drops repeats', () => {
    const a = stockCards([stock('AAPLx', 1, 1), stock('TSLAx', 1, 2)]);
    const p = perpCards([{ row: { market: 'SOL-PERP', markPrice: 1, maxLeverage: 2 }, venues: ['phoenix'] }]);
    expect(interleave(a, p, a).map((c) => c.symbol)).toEqual(['TSLAx', 'SOL-PERP', 'AAPLx']);
  });

  it('a right throw longs a perp and buys anything else', () => {
    expect(actionFor('perps')).toBe('long');
    expect(actionFor('stocks')).toBe('buy');
    expect(actionFor('memes')).toBe('buy');
  });
});
