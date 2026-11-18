import { describe, expect, it } from 'vitest';
import { chartDays, fromFill, fromVenue, heldFor, holdWindow, roiOf, type OhlcRow } from './model';

describe('fromVenue', () => {
  it('reads a Pacifica cross short: mark as given, no margin or leverage of its own', () => {
    // A real public position read on 2026-11-19 (Pacifica leaderboard wallet 38pc…HgG).
    const v = fromVenue('pacifica', {
      market: 'ETH',
      side: 'short',
      baseUnits: 176.3777,
      entryPrice: 1792.549054,
      liquidationPrice: 6692.13682,
      unrealizedPnlUsd: 6605.178,
      markPrice: 1755.1,
      openedAt: 1779098752270,
      isolated: false,
      marginUsd: null,
    });
    expect(v).toMatchObject({ side: 'short', status: 'open', entry: 1792.549054, mark: 1755.1, cross: true, marginUsd: null, leverage: null });
    expect(v.sizeUsd).toBeCloseTo(176.3777 * 1755.1, 3);
    expect(roiOf(v)?.basis).toBe('size');
    expect(roiOf(v)!.pct).toBeGreaterThan(0);
  });

  it('derives the mark from the P&L when the venue gives none, in the position’s direction', () => {
    const long = fromVenue('pacifica', { market: 'SOL', side: 'long', baseUnits: 10, entryPrice: 100, unrealizedPnlUsd: 50 });
    expect(long.mark).toBe(105);
    const short = fromVenue('pacifica', { market: 'SOL', side: 'short', baseUnits: 10, entryPrice: 100, unrealizedPnlUsd: 50 });
    expect(short.mark).toBe(95);
  });

  it('takes Jupiter’s collateral and leverage, and ROI on the margin', () => {
    const v = fromVenue('jupiter', {
      market: 'SOL',
      side: 'long',
      sizeUsd: 5000,
      collateralUsd: 500,
      entryPrice: 73.25,
      markPrice: 74,
      liquidationPrice: 65.95,
      unrealizedPnlUsd: 40,
      leverage: 10,
      positionPubkey: 'P1',
    });
    expect(v).toMatchObject({ marginUsd: 500, leverage: 10, liq: 65.95, position: 'P1', cross: false });
    expect(roiOf(v)).toEqual({ pct: 8, basis: 'margin' });
  });

  it('works leverage out from size over margin, and keeps a non-positive liquidation as none', () => {
    const v = fromVenue('x', { market: 'BTC-PERP', side: 'long', sizeUsd: 3000, collateralUsd: 1000, entryPrice: 60000, liquidationPrice: 0 });
    expect(v.leverage).toBe(3);
    expect(v.liq).toBeNull();
    expect(v.base).toBe('BTC');
  });

  it('never invents a P&L', () => {
    const v = fromVenue('adrena', { market: 'SOL', side: 'long', entryPrice: 70, sizeUsd: 700, unrealizedPnlUsd: null });
    expect(v.pnlUsd).toBeNull();
    expect(v.mark).toBeNull();
    expect(roiOf(v)).toBeNull();
  });
});

describe('fromFill', () => {
  const base = {
    signature: 'S',
    venue: 'phoenix',
    amountUnit: 'USD sizing budget',
    units: null,
    notional: null,
    notionalUnit: null,
    xorrFee: null,
    networkFeeSol: null,
    slot: 1,
    solscan: '',
  } as const;

  it('reads a perp open as the side, leverage and margin it opened with', () => {
    const v = fromFill({ ...base, kind: 'perps', market: 'SOL', side: 'long', amount: '100', leverage: 5, price: 73.2, priceUnit: 'USD', landedAt: '2026-11-18T10:00:00Z' });
    expect(v).toMatchObject({ side: 'long', status: 'filled', entry: 73.2, marginUsd: 100, leverage: 5, sizeUsd: 500, pnlUsd: null });
    expect(v.openedAt).toBe(Date.parse('2026-11-18T10:00:00Z'));
  });

  it('reads a close as an exit, and a stock buy as spot', () => {
    const c = fromFill({ ...base, kind: 'perps', market: 'SOL', side: 'close', amount: '100', leverage: null, price: 75, priceUnit: 'USD', landedAt: '2026-11-18T11:00:00Z' });
    expect(c).toMatchObject({ status: 'closed', exit: 75, entry: null });
    const s = fromFill({ ...base, kind: 'stocks', venue: 'jupiter', market: 'NVDAx', side: 'buy', amount: '25', amountUnit: 'USDC', leverage: null, price: 150, priceUnit: 'USD', notional: 25, notionalUnit: 'USD', landedAt: '2026-11-18T11:00:00Z' });
    expect(s).toMatchObject({ side: null, marginUsd: null, sizeUsd: 25, entry: 150 });
  });
});

describe('time and candles', () => {
  it('says how long, in the units that read', () => {
    expect(heldFor(20_000)).toBe('under a minute');
    expect(heldFor(3 * 60_000)).toBe('3 min');
    expect(heldFor((5 * 60 + 4) * 60_000)).toBe('5h 04m');
    expect(heldFor((183 * 24 + 2) * 3_600_000)).toBe('183d 2h');
  });

  it('picks the smallest candle window that covers the hold', () => {
    const now = Date.parse('2026-11-19T00:00:00Z');
    expect(chartDays(now - 2 * 3_600_000, null, now)).toBe(1);
    expect(chartDays(now - 3 * 86_400_000, null, now)).toBe(7);
    expect(chartDays(now - 180 * 86_400_000, null, now)).toBe(365);
    expect(chartDays(null, null, now)).toBe(7);
  });

  it('keeps the candles around the hold, or all of them when too few would be left', () => {
    const h = 3_600_000;
    const rows: OhlcRow[] = Array.from({ length: 48 }, (_, i) => [i * h, 1, 2, 0.5, 1.5]);
    const kept = holdWindow(rows, 20 * h, 24 * h, 48 * h);
    expect(kept[0]![0]).toBeLessThanOrEqual(20 * h);
    expect(kept.at(-1)![0]).toBeGreaterThanOrEqual(24 * h);
    expect(kept.length).toBeLessThan(48);
    expect(holdWindow(rows, 500 * h, null, 600 * h)).toHaveLength(48);
  });
});
