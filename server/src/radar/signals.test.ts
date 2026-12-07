// MIT · Copyright (c) 2026 Nivesh Gajengi
/** The pure parts of the watchlist rules and the track-record grading: no network. */
import { describe, expect, it } from 'vitest';
import { fired, type WatchState } from './alerts.js';
import { closeBy } from './history.js';

const H = 3_600_000;
const state = (o: Partial<WatchState> = {}): Omit<WatchState, 'alerts'> => ({
  mint: 'M',
  coinId: 'm',
  symbol: 'MET',
  name: 'Meteora',
  imageUrl: null,
  priceUsd: 0.17,
  change1hPct: 0,
  change24hPct: 0,
  liquidityUsd: 2_000_000,
  volumeH1Usd: 10_000,
  volume24hUsd: 240_000,
  athUsd: 2,
  athDate: '2025-01-01T00:00:00Z',
  athChangePct: -90,
  ...o,
});

describe('watchlist rules', () => {
  it('stays quiet on an ordinary hour', () => {
    expect(fired(state(), { mint: 'M', liquidityAtSave: 2_000_000 })).toEqual([]);
  });
  it('fires a volume spike at 3x the 24h hourly pace, not below $5k', () => {
    expect(fired(state({ volumeH1Usd: 30_000 }), { mint: 'M' }).map((a) => a.rule)).toEqual(['volume']);
    expect(fired(state({ volumeH1Usd: 4_000, volume24hUsd: 24_000 }), { mint: 'M' })).toEqual([]);
  });
  it('fires a liquidity drop of 20% from the saved baseline, and needs a baseline', () => {
    expect(fired(state({ liquidityUsd: 1_500_000 }), { mint: 'M', liquidityAtSave: 2_000_000 })[0]?.text).toContain('down 25%');
    expect(fired(state({ liquidityUsd: 1_500_000 }), { mint: 'M' })).toEqual([]);
  });
  it('fires at or within 1% of the all-time high, or a high set in the last day', () => {
    expect(fired(state({ athChangePct: -0.4 }), { mint: 'M' }).map((a) => a.rule)).toEqual(['ath']);
    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(fired(state({ athDate: '2026-12-07T02:00:00Z' }), { mint: 'M' }, now).map((a) => a.rule)).toEqual(['ath']);
  });
  it('only checks the rules asked for', () => {
    expect(fired(state({ volumeH1Usd: 30_000, athChangePct: 0 }), { mint: 'M', rules: ['ath'] }).map((a) => a.rule)).toEqual(['ath']);
  });
});

describe('track-record prices', () => {
  const t0 = Date.parse('2026-12-07T10:00:00Z');
  const c = (start: number, close: number) => [start / 1000, 0, 0, 0, close, 0] as [number, number, number, number, number, number];
  const candles = [c(t0 + 2 * H, 3), c(t0, 1), c(t0 + H, 2)];
  it('uses the close of the last candle finished by the moment, never one still open', () => {
    expect(closeBy(candles, t0 + H + 30 * 60_000)).toBe(1);
    expect(closeBy(candles, t0 + 2 * H)).toBe(2);
    expect(closeBy(candles, t0 + 3 * H)).toBe(3);
  });
  it('leaves a moment ungraded when the pool has no candle within 6 hours before it', () => {
    expect(closeBy(candles, t0 + 10 * H)).toBeNull();
    expect(closeBy(candles, t0 + 30 * 60_000)).toBeNull();
  });
});
