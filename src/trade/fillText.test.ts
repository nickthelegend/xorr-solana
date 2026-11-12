import { describe, expect, it } from 'vitest';
import { fillAsked, fillFee, fillGap, fillPrice, fillTitle, solAmount } from './fillText';
import type { Fill } from '@/data/me';

const base: Fill = {
  signature: 's',
  kind: 'stocks',
  market: 'NVDAx',
  venue: 'jupiter',
  side: 'buy',
  amount: '25',
  amountUnit: 'USDC',
  leverage: null,
  units: 0.137,
  price: 182.48,
  priceUnit: 'USD',
  notional: 25,
  notionalUnit: 'USD',
  xorrFee: { bps: 50, display: '0.5%' },
  networkFeeSol: 0.000005,
  slot: 1,
  landedAt: '2026-11-13T10:00:00.000Z',
  solscan: 'https://solscan.io/tx/s',
};

describe('how a booked trade reads', () => {
  it('names the side, the market and a perp’s leverage', () => {
    expect(fillTitle(base)).toBe('Bought NVDAx');
    expect(fillTitle({ ...base, kind: 'perps', side: 'short', market: 'SOL-PERP', leverage: 5 })).toBe('Opened short SOL-PERP 5×');
    expect(fillTitle({ ...base, kind: 'memes', market: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' })).toBe('Bought DezX…B263');
  });

  it('prices a stock in dollars and a meme in SOL, at four significant figures however small', () => {
    expect(fillPrice(base)).toBe('$182.48');
    expect(fillPrice({ price: 0.000000025123, priceUnit: 'SOL' })).toBe('0.00000002512 SOL');
    expect(solAmount(1.23456)).toBe('1.235 SOL');
  });

  it('says what the ticket asked for in its own unit', () => {
    expect(fillAsked(base)).toBe('$25.00');
    expect(fillAsked({ amount: '50', amountUnit: '%' })).toBe('50% of the holding');
    expect(fillAsked({ amount: '0.5', amountUnit: 'SOL' })).toBe('0.5 SOL');
  });

  it('lists the XORR fee only when one was charged, and the network fee only when it was read', () => {
    expect(fillFee(base)).toBe('XORR 0.5% + network 0.000005 SOL');
    expect(fillFee({ xorrFee: null, networkFeeSol: null })).toBe('—');
  });

  it('explains a missing price instead of showing the quote', () => {
    expect(fillGap(base)).toBeNull();
    expect(fillGap({ kind: 'perps', price: null, networkFeeSol: 0.000005 })).toMatch(/position account/);
    expect(fillGap({ kind: 'stocks', price: null, networkFeeSol: null })).toMatch(/could not be read back/);
  });
});
