import { describe, expect, it } from 'vitest';
import { assertGenesis, assertMint, DEVNET_GENESIS, MINT } from '../../../keeper/guards.mjs';
import {
  TEMPLATES,
  nextEnd,
  stockEnd,
  strikeFor,
  marketIdFor,
  questionFor,
  depositAmount,
} from '../../../keeper/markets.mjs';
import { classifyOutcome } from '../../../keeper/settlement.mjs';
import { hedgeSide } from './xorr-hedge.js';
import { predictRoutes } from '../../routes/predict.js';
import { isPublicPath } from '../../../../src/data/publicPaths.js';

describe('XORR keeper boundaries and exact settlement, no API mocks', () => {
  it('publishes chain/evidence reads while retaining authenticated trade and wallet boundaries', () => {
    for (const path of [
      '/predict/ours',
      '/predict/stats?cluster=devnet',
      '/predict/resolutions',
      '/predict/resolutions/market',
    ])
      expect(isPublicPath(path)).toBe(true);
    for (const path of [
      '/predict/hedge',
      '/predict/pmamm/buy',
      '/predict/jupiter/events',
      '/predict/pmamm/positions',
      '/predict/resolutions-private',
    ])
      expect(isPublicPath(path)).toBe(false);
  });
  it('hard refuses mainnet, other genesis hashes and real USDC', () => {
    expect(() => assertGenesis(DEVNET_GENESIS)).not.toThrow();
    for (const hash of ['5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d', '', 'unknown'])
      expect(() => assertGenesis(hash)).toThrow('not Solana devnet');
    expect(() => assertMint(MINT)).not.toThrow();
    expect(() => assertMint('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toThrow('only devnet');
  });
  it('covers hourly and daily cadences for each of the six assets', () => {
    for (const symbol of ['SOL', 'BTC', 'ETH', 'NVDAx', 'TSLAx', 'AAPLx'])
      expect(TEMPLATES.filter((t) => t.symbol === symbol).map((t) => t.periodSeconds)).toEqual([
        3600, 86400,
      ]);
  });
  it('uses UTC boundaries with enough time to create and confirm', () => {
    const now = Date.parse('2026-11-12T20:00:00Z') / 1000;
    expect(nextEnd(TEMPLATES[0]!, now)).toBe(now + 3600);
    expect(nextEnd(TEMPLATES[0]!, now + 3300)).toBe(now + 7200);
    expect(nextEnd(TEMPLATES[1]!, now)).toBe(now + 14400);
  });
  it('never schedules equity expiry outside the reported open session', () => {
    const now = Date.parse('2026-11-12T20:00:00Z') / 1000;
    expect(stockEnd(TEMPLATES[7]!, { is_open: false, next_close: now + 3600 }, now)).toBeNull();
    expect(stockEnd(TEMPLATES[7]!, { is_open: true, next_close: now + 3600 }, now)).toBe(
      now + 3540,
    );
    expect(stockEnd(TEMPLATES[6]!, { is_open: true, next_close: now + 1000 }, now)).toBeNull();
    expect(stockEnd(TEMPLATES[7]!, { is_open: true, next_close: now - 1 }, now)).toBeNull();
  });
  it('keeps strikes and six-decimal funding exact', () => {
    expect(strikeFor({ rawPrice: '8529000000', exponent: -8 }, 1)).toBe('85');
    expect(strikeFor({ rawPrice: '8574900000000', exponent: -8 }, 100)).toBe('85700');
    expect(depositAmount('1.000001').raw).toBe(1000001n);
    for (const amount of ['0', '0.0000001', '1e6', '-1'])
      expect(() => depositAmount(amount)).toThrow();
    expect(() => strikeFor({ rawPrice: '1', exponent: -8 }, 1)).toThrow('zero');
  });
  it('does not resolve overlapping confidence bounds or choose a later observation', () => {
    const p = (rawPrice: string, rawConfidence: string, exponent = -2) => ({
      rawPrice,
      rawConfidence,
      exponent,
    });
    expect(classifyOutcome(p('11000', '100'), '100')).toBe('yes');
    expect(classifyOutcome(p('9000', '100'), '100')).toBe('no');
    for (const raw of ['9900', '10000', '10100'])
      expect(classifyOutcome(p(raw, '100'), '100')).toBe('unresolved');
    expect(classifyOutcome(p('10000', '0'), '100')).toBe('no');
    expect(classifyOutcome(p('10000000000000000001', '0', -17), '100')).toBe('yes');
  });
  it('binds deterministic IDs to creator, symbol, cadence and expiry', () => {
    const id = marketIdFor('creator-a', TEMPLATES[0]!, 1800000000);
    expect(id).toBe(marketIdFor('creator-a', TEMPLATES[0]!, 1800000000));
    expect(id).not.toBe(marketIdFor('creator-b', TEMPLATES[0]!, 1800000000));
    expect(id).not.toBe(marketIdFor('creator-a', TEMPLATES[1]!, 1800000000));
    expect(id).not.toBe(marketIdFor('creator-a', TEMPLATES[0]!, 1800000001));
    expect(questionFor('NVDAx', '200', 1794517200)).toContain('NVDAx ref above $200 at 2026-11-12');
  });
  it('requires a uniquely selected open position, never caller-supplied price/side', async () => {
    const response = await predictRoutes.request(
      '/predict/hedge?venue=phoenix&market=SOL&entryPrice=100&side=long',
    );
    expect(response.status).toBe(400);
    expect((await predictRoutes.request('/predict/ours?cluster=other')).status).toBe(400);
    expect((await predictRoutes.request('/predict/stats?cluster=other')).status).toBe(400);
  });
});

describe('hedge payout pairing', () => {
  const outcome = {
    symbol: 'SOL',
    strike: '100',
    cluster: 'mainnet-beta',
    tradable: true,
    endTs: 2000,
  };
  it('chooses NO for a long downside and YES for a short upside', () => {
    expect(hedgeSide({ market: 'SOL', side: 'long', entryPrice: 110 }, outcome, 1000)).toBe('no');
    expect(hedgeSide({ market: 'SOL-PERP', side: 'short', entryPrice: 90 }, outcome, 1000)).toBe(
      'yes',
    );
  });
  it('rejects nonpaying thresholds, unmatched assets and expired/illiquid markets', () => {
    expect(hedgeSide({ market: 'SOL', side: 'long', entryPrice: 90 }, outcome, 1000)).toBeNull();
    expect(hedgeSide({ market: 'SOL', side: 'short', entryPrice: 110 }, outcome, 1000)).toBeNull();
    expect(hedgeSide({ market: 'WSOL', side: 'long', entryPrice: 110 }, outcome, 1000)).toBeNull();
    for (const patch of [{ cluster: 'devnet' }, { tradable: false }, { endTs: 999 }])
      expect(
        hedgeSide({ market: 'SOL', side: 'long', entryPrice: 110 }, { ...outcome, ...patch }, 1000),
      ).toBeNull();
  });
  it('pairs xStock references with the exact underlying venue symbol', () => {
    expect(
      hedgeSide(
        { market: 'NVDA', side: 'short', entryPrice: 90 },
        { ...outcome, symbol: 'NVDAx' },
        1000,
      ),
    ).toBe('yes');
    expect(
      hedgeSide(
        { market: 'NVDAx', side: 'short', entryPrice: 90 },
        { ...outcome, symbol: 'NVDAx' },
        1000,
      ),
    ).toBe('yes');
  });
});
