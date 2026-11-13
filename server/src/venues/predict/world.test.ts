import { describe, expect, it } from 'vitest';
import { CASH, MARKET_SIZE, decodeMarket, rank, tokenAmount, units, vaultSlice } from './world.js';

// Real account 1KmckW7aiYqSgpnKNzrkXTR6GyXdYF1DmUurw96ncMs (CPI above 5.5% in 2026), read from
// mainnet on 2026-11-13. Its mints' Token-2022 metadata names are "Above 5.5% (Yes)" / "(No)".
const market = '1KmckW7aiYqSgpnKNzrkXTR6GyXdYF1DmUurw96ncMs';
const account = Buffer.from(
  [
    'dbbed53700e3c69ab59ab5a566b033521f4a7ec5556d9558f1112a13068258d46237a09f36049b53a5db61aaf1569da7',
    '1234cc001c123012e983116784ef9ed958eb525f19fa8896c90b3d326856dd0b1a8b60bf3eeecada42d02d446ed1685b',
    '13f3269b3cbbc88b59ff79d991569808db2e1d509ee092ab4207405b7e56daa6ae5a433704ad6f2bd91bf8925b26c4d6',
    'cd2f616301a007edafb5a595cc51761ba26eb9e78dd7861f28b09704199a087100000000000000000000ffffff000000',
    '86983d00000000002c0100000000000000000000000000000000000000000000050013451e8694c62a68dc829789856f',
    '63c8004156c80a5a6db59f46db356e386b14000000000000000000000000000000000000000000000000000000000000',
    '0000000000000000000000000000000000000000000000000000000000000000',
  ].join(''),
  'hex',
);

describe('World account parsing', () => {
  it('decodes the verified Market fields', () => {
    expect(account.length).toBe(MARKET_SIZE);
    expect(decodeMarket(market, account)).toEqual({
      market,
      authority: 'DDucv2DeUsTsg1rfAcWAnUSUVpqfdHEzxX66ARB2JYVg',
      collateralMint: CASH.toBase58(),
      yesMint: 'EXntTHNmsPq6PU24cMxgo4CzcAwxWA9VP4gpdpKbUDVk',
      noMint: '74KEJXm5vFGEuRSoMkoncv2zCYnXR4ciPJKWS9JFwVWz',
      vault: 'FcWD52YkEX5STiqozoNsG9DLAz7MnMPvvgVAGZeWRNge',
    });
  });
  it('rejects other accounts, sizes and collateral', () => {
    expect(() => decodeMarket(market, account.subarray(0, 319))).toThrow('Not a World market');
    const other = Buffer.from(account);
    other[0] = 0x93;
    expect(() => decodeMarket(market, other)).toThrow('Not a World market');
    const usdc = Buffer.from(account);
    usdc.fill(1, 40, 72);
    expect(() => decodeMarket(market, usdc)).toThrow('CASH');
  });
  it('formats 6-decimal token units exactly', () => {
    expect(units(4_036_742n)).toBe('4.036742');
    expect(units(155_644_557n)).toBe('155.644557');
    expect(units(2_000_000n)).toBe('2');
    expect(units(0n)).toBe('0');
  });
  it('reads the u64 amount of a token account', () => {
    const data = Buffer.alloc(165);
    data.writeBigUInt64LE(4_036_742n, 64);
    expect(tokenAmount(data)).toBe(4_036_742n);
    expect(() => tokenAmount(Buffer.alloc(40))).toThrow();
  });
  it('reads owner and amount from a vault slice (bytes 32..72)', () => {
    const slice = Buffer.alloc(40);
    // A real public key (the market's authority bytes) as the vault owner.
    account.subarray(8, 40).copy(slice, 0);
    slice.writeBigUInt64LE(16_316_936_242n, 32);
    expect(vaultSlice(slice)).toEqual({
      owner: 'DDucv2DeUsTsg1rfAcWAnUSUVpqfdHEzxX66ARB2JYVg',
      amount: 16_316_936_242n,
    });
  });
  it('ranks by CASH locked, unknown vaults last, ties by address', () => {
    const m = decodeMarket(market, account);
    const a = { ...m, market: 'A' },
      b = { ...m, market: 'B' },
      c = { ...m, market: 'C' };
    const v = (amount: bigint) => ({ owner: market, amount });
    expect(rank([a, b, c], [v(5n), null, v(9n)]).map((r) => r.m.market)).toEqual(['C', 'A', 'B']);
    expect(rank([b, a], [v(1n), v(1n)]).map((r) => r.m.market)).toEqual(['A', 'B']);
  });
});
