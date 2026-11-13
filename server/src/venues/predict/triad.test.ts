import { describe, expect, it } from 'vitest';
import { matchBuy, matchSell, micro, microToUsd, text, top } from './triad.js';

// Market 2688's real on-chain order book, read 2026-11-13 (one maker, F1sq5M…).
const maker = 'F1sq5Mk72BRcDore1cg6JmL5qA7UGAjv5DoYeVHS5KMP';
const order = (o: Partial<Parameters<typeof matchBuy>[0][number]>) => ({
  id: '0',
  price: '0',
  totalShares: '0',
  filledShares: '0',
  authority: maker,
  orderDirection: 'hype' as never,
  orderSide: 'ask' as never,
  userNonce: '0',
  linkedBookOrderId: '61',
  marketId: 2688,
  ...o,
});
const book = {
  hype: { bid: [], ask: [order({ price: '563071', totalShares: '2585960' })] },
  flop: {
    bid: [
      order({
        price: '436929',
        totalShares: '2585960',
        orderSide: 'bid' as never,
        linkedBookOrderId: '0',
      }),
    ],
    ask: [],
  },
};

describe('Triad normalization and matching', () => {
  it('normalizes micro-USD marks to USD 0–1 and rejects out-of-range values', () => {
    expect(microToUsd('536257')).toBe(0.536257);
    expect(microToUsd(0)).toBe(0);
    expect(microToUsd('1000000')).toBe(1);
    expect(() => microToUsd('1000001')).toThrow();
    expect(micro('648701472')).toBe('648.701472');
    expect(micro('2000000')).toBe('2');
  });
  it('trims fixed-width on-chain questions', () => {
    expect(text('600M – 900M USD        ')).toBe('600M – 900M USD');
    expect(text('Palmeiras\0\0\0')).toBe('Palmeiras');
  });
  it('reads the best resting price per side, null for an empty side', () => {
    expect(top(book)).toEqual({
      yes: { ask: 0.563071, bid: null },
      no: { ask: null, bid: 0.436929 },
    });
  });
  it('fills a buy like the SDK: fee added to the ask, whole USDC budget, never past the order', () => {
    const fills = matchBuy(book.hype.ask, 1_000_000n, 'someone-else', 500);
    expect(fills).toHaveLength(1);
    // 0.563071 × (1 + (500 + 500) bps) = 0.619378
    expect(fills[0]!.price).toBe(0.619378);
    expect(fills[0]!.shares).toBe(1_614_522n);
    expect(fills[0]!.usdc <= 1_000_000n).toBe(true);
    const capped = matchBuy(book.hype.ask, 10_000_000n, 'someone-else', 500);
    expect(capped[0]!.shares).toBe(2_585_960n);
    expect(matchBuy(book.hype.ask, 1_000_000n, maker, 500)).toEqual([]);
  });
  it('sells only into unlinked bids, fee taken from the bid', () => {
    expect(matchSell(book.flop.bid, 1_000_000n, 'x', 500)).toEqual([]);
    const unlinked = [{ ...book.flop.bid[0]!, linkedBookOrderId: '61' }];
    const fills = matchSell(unlinked, 1_000_000n, 'x', 500);
    expect(fills[0]!.shares).toBe(1_000_000n);
    expect(fills[0]!.price).toBeLessThan(0.436929);
  });
});
