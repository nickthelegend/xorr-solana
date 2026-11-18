import { describe, expect, it } from 'vitest';
import { bookLevels } from './phoenix.js';

describe('bookLevels (the web terminal order book)', () => {
  it('orders asks up from the touch and bids down from it, with running dollar totals', () => {
    const b = bookLevels({
      asks: [
        [101, 2],
        [100.5, 1],
        [103, 4],
      ],
      bids: [
        [99, 3],
        [100, 1],
        [0, 5],
        [98, 0],
      ],
    });
    expect(b.asks.map((l) => l.price)).toEqual([100.5, 101, 103]);
    expect(b.asks.map((l) => l.totalUsd)).toEqual([100.5, 302.5, 714.5]);
    expect(b.bids.map((l) => l.price)).toEqual([100, 99]);
    expect(b.bids.map((l) => l.totalUsd)).toEqual([100, 397]);
    expect(b.mid).toBe(100.25);
    expect(b.spreadBps).toBeCloseTo((0.5 / 100.25) * 10_000, 6);
  });

  it('keeps only the best levels and reports no mid for a one-sided book', () => {
    const asks: [number, number][] = Array.from({ length: 30 }, (_, i) => [200 + i, 1]);
    const b = bookLevels({ asks, bids: [] }, 5);
    expect(b.asks).toHaveLength(5);
    expect(b.asks[4]!.price).toBe(204);
    expect(b.mid).toBeNull();
    expect(b.spreadBps).toBeNull();
  });
});
