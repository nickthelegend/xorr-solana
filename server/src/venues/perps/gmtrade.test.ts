/** Offline GMTrade checks: account layouts, unit maths and the pinned SDK's own order builder. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import {
  PROGRAM,
  STORE,
  USDC,
  decodeMarket,
  decodePosition,
  loadSdk,
  tokenSymbol,
  unitPrice,
  unitToUsd,
  usdToUnit,
  usdToValue,
  valueToUsd,
} from './gmtrade.js';
import { decodePriceUpdate, isFresh, pushAddress, catalogSymbols } from './pyth-push.js';

const disc = (n: string) => createHash('sha256').update(`account:${n}`).digest().subarray(0, 8);
// Live mainnet SOL/USD[WSOL-USDC] pool addresses (read from chain on 2026-11-13).
const SOL_POOL = {
  marketToken: 'BwN2FWixP5JyKjJNyD1YcRKN1XhgvFtnzrPrkfyb4DkW',
  index: 'So1Zu7vPQQxrguzUehKAyVLpjcc769zxgBuDAsxTUMH',
  long: 'So11111111111111111111111111111111111111112',
  short: USDC,
};
const owner = 'FuueqefENiGEW6uMqZQgmwjzgpnb85EgUcZa5Em4PQh7';

function marketBuffer(name: string, flags: number, minCollateral: bigint) {
  const b = Buffer.alloc(9176);
  disc('Market').copy(b, 0);
  b[10] = flags;
  Buffer.from(name).copy(b, 24);
  [SOL_POOL.marketToken, SOL_POOL.index, SOL_POOL.long, SOL_POOL.short].forEach((k, i) =>
    new PublicKey(k).toBuffer().copy(b, 88 + 32 * i),
  );
  b.writeBigUInt64LE(minCollateral & ((1n << 64n) - 1n), 392);
  b.writeBigUInt64LE(minCollateral >> 64n, 400);
  return b;
}

describe('GMTrade (GMX-Solana) adapter, offline', () => {
  it('decodes the zero-copy Market layout, flags and max leverage', () => {
    const m = decodeMarket('x', marketBuffer('SOL/USD[WSOL-USDC]', 17, 4n * 10n ** 17n));
    expect(m).toMatchObject({
      base: 'SOL',
      quote: 'USD',
      longSymbol: 'SOL',
      shortSymbol: 'USDC',
      enabled: true,
      closed: false,
      maxLeverage: 250,
      marketToken: SOL_POOL.marketToken,
      short: USDC,
    });
    // bit 5 = closed (US equities outside trading hours); bit 0 clear = disabled.
    const closed = decodeMarket('x', marketBuffer('AAPL/USD[USDC-USDC]', 51, 2n * 10n ** 18n));
    expect([closed.closed, closed.enabled, closed.maxLeverage]).toEqual([true, true, 50]);
    expect(decodeMarket('x', marketBuffer('X/USD[A-B]', 2, 0n)).enabled).toBe(false);
    expect(() => decodeMarket('x', Buffer.alloc(100))).toThrow('layout');
    expect(() => decodeMarket('x', marketBuffer('not a pool name', 1, 1n))).toThrow('name');
    expect([
      tokenSymbol('WSOL'),
      tokenSymbol('WGMX'),
      tokenSymbol('USDC'),
      tokenSymbol('WIF'),
    ]).toEqual(['SOL', 'GMX', 'USDC', 'WIF']);
  });
  it('converts Pyth prices and USD to 20-decimal GMX units exactly', () => {
    // $79.79500163 SOL (expo -8), 9 decimals: USD per lamport × 1e20.
    const unit = unitPrice(7_979_500_163n, -8, 9);
    expect(unit).toBe(7_979_500_163n * 10n ** 3n);
    expect(unitToUsd(unit, 9)).toBeCloseTo(79.79500163, 8);
    expect(usdToUnit(79.79500163, 9)).toBe(unit);
    expect(unitPrice(6_862_290_893_995n, -8, 8)).toBe(6_862_290_893_995n * 10n ** 4n);
    expect(usdToValue(60)).toBe(60n * 10n ** 20n);
    expect(valueToUsd(15_453_627_739n * 10n ** 14n)).toBeCloseTo(15_453.627739, 6);
    expect(() => usdToUnit(0, 9)).toThrow('price');
  });
  it('decodes Position fields at their IDL offsets', () => {
    const b = Buffer.alloc(8 + 152 + 256 + 64);
    disc('Position').copy(b, 0);
    b[42] = 2;
    new PublicKey(owner).toBuffer().copy(b, 56);
    new PublicKey(SOL_POOL.marketToken).toBuffer().copy(b, 88);
    new PublicKey(USDC).toBuffer().copy(b, 120);
    b.writeBigUInt64LE(752_169_752n, 184);
    b.writeBigUInt64LE(29_987_997n, 200);
    b.writeBigUInt64LE((6n * 10n ** 19n) & ((1n << 64n) - 1n), 216);
    b.writeBigUInt64LE((6n * 10n ** 19n) >> 64n, 224);
    expect(decodePosition(b)).toEqual({
      kind: 2,
      owner,
      marketToken: SOL_POOL.marketToken,
      collateralToken: USDC,
      sizeInTokens: 752_169_752n,
      collateralAmount: 29_987_997n,
      sizeInUsd: 6n * 10n ** 19n,
    });
    expect(() => decodePosition(Buffer.alloc(500))).toThrow('layout');
  });
  it('loads the pinned SDK wasm and builds a one-transaction, owner-only create order', async () => {
    const gm = await loadSdk();
    expect(gm.default_store_program()).toEqual({ id: PROGRAM.toBase58(), store: STORE.toBase58() });
    const group = gm.create_orders(
      'MarketIncrease',
      [
        {
          market_token: SOL_POOL.marketToken,
          is_long: true,
          size: usdToValue(60),
          amount: 30_000_000n,
          acceptable_price: usdToUnit(90, 9),
        },
      ],
      {
        recent_blockhash: PublicKey.default.toBase58(),
        payer: owner,
        collateral_or_swap_out_token: USDC,
        pay_token: USDC,
        hints: new Map([
          [SOL_POOL.marketToken, { long_token: SOL_POOL.long, short_token: SOL_POOL.short }],
        ]),
      },
    );
    const txs = group.serialize().flat();
    group.free();
    expect(txs).toHaveLength(1);
    const tx = VersionedTransaction.deserialize(Uint8Array.from(txs[0]!));
    expect(tx.message.header.numRequiredSignatures).toBe(1);
    expect(tx.message.staticAccountKeys[0]!.toBase58()).toBe(owner);
    expect(tx.signatures[0]!.every((b) => b === 0)).toBe(true);
    const programs = new Set(
      tx.message.compiledInstructions.map((ix) =>
        tx.message.staticAccountKeys[ix.programIdIndex]!.toBase58(),
      ),
    );
    expect(programs.has(PROGRAM.toBase58())).toBe(true);
  });
});

describe('Pyth push-oracle decoding', () => {
  const feed = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';
  function update(level: number, publishTime: number) {
    const b = Buffer.alloc(134);
    Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]).copy(b, 0);
    b[40] = level;
    Buffer.from(feed, 'hex').copy(b, 41);
    b.writeBigInt64LE(7_979_500_163n, 73);
    b.writeBigUInt64LE(2_634_032n, 81);
    b.writeInt32LE(-8, 89);
    b.writeBigInt64LE(BigInt(publishTime), 93);
    return b;
  }
  it('accepts only fully verified updates for the requested feed and checks freshness', () => {
    const now = 1_794_557_600;
    const p = decodePriceUpdate(update(1, now - 9), feed)!;
    expect(p).toEqual({ price: 7_979_500_163n, conf: 2_634_032n, expo: -8, publishTime: now - 9 });
    expect(isFresh(p, now)).toBe(true);
    expect(isFresh({ ...p, publishTime: now - 61 }, now)).toBe(false);
    expect(decodePriceUpdate(update(0, now), feed)).toBeNull();
    expect(decodePriceUpdate(update(1, now), '00'.repeat(32))).toBeNull();
    expect(decodePriceUpdate(Buffer.alloc(134), feed)).toBeNull();
    // Pyth's documented sponsored SOL/USD push account (shard 0).
    expect(pushAddress(feed).toBase58()).toBe('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
    expect(catalogSymbols('XAU')).toContain('Metal.XAU/USD');
  });
});
