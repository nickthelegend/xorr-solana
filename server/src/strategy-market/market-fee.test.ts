import { Keypair } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MARKET_FEE_PCT, SetupRequired, marketFeePct, pctOf, splitFee, treasuryAddress } from './market-fee.js';
import { SettlementBlocked, settlementLegs } from './fees.js';

describe('the marketplace fee share', () => {
  it('defaults to 10% and clamps the setting to 0–50', () => {
    expect(marketFeePct({})).toBe(DEFAULT_MARKET_FEE_PCT);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: '' })).toBe(10);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: 'ten' })).toBe(10);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: '12.5' })).toBe(12.5);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: '80' })).toBe(50);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: '-3' })).toBe(0);
    expect(marketFeePct({ XORR_MARKET_FEE_PCT: '0' })).toBe(0);
  });

  it('splits a creator fee so the parts add back to what the subscriber pays', () => {
    expect(splitFee(5, 10)).toEqual({ gross: 5, marketFee: 0.5, net: 4.5, marketFeePct: 10 });
    expect(splitFee(6, 0)).toEqual({ gross: 6, marketFee: 0, net: 6, marketFeePct: 0 });
    const odd = splitFee(0.333333, 12.5);
    expect(odd.marketFee + odd.net).toBeCloseTo(odd.gross, 9);
    expect(splitFee(-1, 10).gross).toBe(0);
  });

  it('keeps the share a fee accrued under, and uses today’s only for a row that never recorded one', () => {
    expect(pctOf({ marketFeePct: 7 }, 10)).toBe(7);
    expect(pctOf({ marketFeePct: 0 }, 10)).toBe(0);
    expect(pctOf({ usdcPerMonth: 5 }, 10)).toBe(10);
    expect(pctOf(null, 15)).toBe(15);
  });
});

describe('the treasury', () => {
  it('is Setup required, by name, while unset or not a Solana address', () => {
    expect(() => treasuryAddress({})).toThrow(SetupRequired);
    expect(() => treasuryAddress({})).toThrow(/^Setup required: XORR_TREASURY_ADDRESS/);
    expect(() => treasuryAddress({ XORR_TREASURY_ADDRESS: '   ' })).toThrow(/Setup required: XORR_TREASURY_ADDRESS/);
    expect(() => treasuryAddress({ XORR_TREASURY_ADDRESS: 'not-an-address' })).toThrow(/not a Solana address/);
    const key = Keypair.generate().publicKey.toBase58();
    expect(treasuryAddress({ XORR_TREASURY_ADDRESS: ` ${key} ` })).toBe(key);
  });
});

describe('a settlement’s transfers', () => {
  const creator = Keypair.generate().publicKey.toBase58();
  const treasury = Keypair.generate().publicKey.toBase58();

  it('pays the creator the net and the treasury the fee', () => {
    expect(settlementLegs(splitFee(5, 10), creator, treasury)).toEqual([
      { role: 'creator', to: creator, usdc: 4.5 },
      { role: 'treasury', to: treasury, usdc: 0.5 },
    ]);
  });

  it('has no treasury leg when the share is zero', () => {
    expect(settlementLegs(splitFee(5, 0), creator, null)).toEqual([{ role: 'creator', to: creator, usdc: 5 }]);
  });

  it('refuses a fee with nowhere to go rather than paying it to the creator', () => {
    expect(() => settlementLegs(splitFee(5, 10), creator, null)).toThrow(SettlementBlocked);
  });
});
