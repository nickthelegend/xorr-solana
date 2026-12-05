// MIT · Copyright (c) 2026 Nivesh Gajengi
import { describe, expect, it } from 'vitest';
import { judge, pitchLine, pitchSize, type RadarInputs } from './score.js';

const base: RadarInputs = {
  trendingRank: null,
  change1hPct: null,
  change24hPct: null,
  change7dPct: null,
  volume24hUsd: null,
  marketCapUsd: null,
  fdvUsd: null,
  liquidityUsd: 2_000_000,
  buyersH1: null,
  sellersH1: null,
  topPoolCreatedAt: null,
};
const NOW = Date.parse('2026-12-05T12:00:00Z');

describe('Radar judgement', () => {
  it('pitches a trending, rising, deep token with buyers ahead', () => {
    const j = judge({ ...base, trendingRank: 2, change1hPct: 4, change24hPct: 18, change7dPct: 22, volume24hUsd: 30e6, marketCapUsd: 120e6, buyersH1: 64, sellersH1: 40 }, NOW);
    expect(j.verdict).toBe('take');
    expect(j.score).toBeGreaterThanOrEqual(50);
    expect(j.reasons).toContain('No. 2 on CoinGecko trending');
    expect(j.reasons).toContain('1.6 buyers per seller this hour');
    expect(j.flags).toEqual([]);
    expect(pitchLine('WIF', j.verdict, 25, j)).toBe('Take this trade: buy $25 of WIF. Why: No. 2 on CoinGecko trending, +4.0% this hour, +18% today, 1.6 buyers per seller this hour.');
  });

  it('says avoid when the pool is thin, whatever else is moving', () => {
    const j = judge({ ...base, trendingRank: 1, change1hPct: 12, change24hPct: 40, liquidityUsd: 62_000 }, NOW);
    expect(j.verdict).toBe('avoid');
    expect(j.flags.map((f) => f.code)).toContain('thin');
    expect(pitchLine('NEW', j.verdict, 25, j)).toBe('Avoid NEW: thin: $62k of pool liquidity.');
  });

  it('flags a token that already ran, sellers leading, unlock overhang and a new pool', () => {
    const j = judge({ ...base, change24hPct: 140, fdvUsd: 900e6, marketCapUsd: 200e6, buyersH1: 10, sellersH1: 30, topPoolCreatedAt: '2026-12-04T12:00:00Z' }, NOW);
    expect(j.flags.map((f) => f.code).sort()).toEqual(['new-pool', 'overhang', 'ran', 'sellers']);
    expect(j.flags.find((f) => f.code === 'new-pool')?.text).toBe('Top pool is 1 day old');
    expect(j.verdict).not.toBe('take');
  });

  it('never invents a signal it has no figure for', () => {
    const j = judge({ ...base, liquidityUsd: null }, NOW);
    expect(j.reasons).toEqual([]);
    expect(j.flags.map((f) => f.code)).toEqual(['no-pool']);
    expect(j.score).toBe(0);
  });

  it('says what is holding a quiet token back', () => {
    const j = judge({ ...base, change24hPct: -8.4 }, NOW);
    expect(j.verdict).toBe('pass');
    expect(pitchLine('BONK', j.verdict, 25, j, { change24hPct: -8.4 })).toBe('Pass on BONK for now: down 8.4% today.');
  });

  it('caps the pitched size at 0.2% of pool liquidity', () => {
    expect(pitchSize(25, 2_000_000)).toBe(25);
    expect(pitchSize(25, 5_000)).toBe(10);
    expect(pitchSize(25, null)).toBe(1);
  });
});
