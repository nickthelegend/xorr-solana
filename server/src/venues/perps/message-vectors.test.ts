/**
 * Message-venue payloads against the venues' own documented encodings, offline.
 *
 * - Bulk: the reference wincode serializer printed in docs.bulk.trade/api-reference/signing
 *   (limit order body and transaction envelope, mainnet domain 1). The page warns that its
 *   handwritten example predates the 4 October 2026 schema upgrade and tells integrators to
 *   use the updated SDK encoder. `bulk-keychain` 0.1.32's bytes contain the documented
 *   envelope and order body unchanged, plus exactly two upgrade fields: a leading u32 tag
 *   (12) and a one-byte `None` for the optional slippage override after the iso flag.
 *   That delta is pinned here so any other encoder change fails.
 * - Pacifica: the documented `create_order` signing example sorts keys at every level with
 *   no whitespace (docs signing/implementation); XORR's canonical JSON must match it.
 */
import { createRequire } from 'node:module';
import bs58 from 'bs58';
import { describe, expect, it } from 'vitest';
import { canonicalJson } from './public-api.js';

const { prepareOrderGroup } = createRequire(import.meta.url)('bulk-keychain') as {
  prepareOrderGroup: (
    orders: unknown[],
    options: { account: string; signer: string; signatureDomain: 'mainnet'; nonce: string },
  ) => { messageBase64: string; actions: string; nonce: string };
};

// --- Bulk documented reference writers (verbatim semantics) ---
const u8 = (v: number) => Uint8Array.of(v & 0xff);
const u32 = (v: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v, true);
  return b;
};
const u64 = (v: number | bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(v), true);
  return b;
};
const str = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  return cat(u64(bytes.length), bytes);
};
const bool = (v: boolean) => u8(v ? 1 : 0);
const scaled = (v: number) => u64(BigInt(Math.round(v * 1e8)));
function cat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
const TIF: Record<string, number> = { GTC: 0, IOC: 1, ALO: 2 };
function limitOrder(
  o: { c: string; b: boolean; px: number; sz: number; tif: string; r: boolean },
  upgraded: boolean,
) {
  const body = cat(
    u32(1),
    str(o.c),
    bool(o.b),
    scaled(o.px),
    scaled(o.sz),
    u32(TIF[o.tif]!),
    bool(o.r),
    bool(false),
  );
  return upgraded ? cat(body, u8(0)) : body;
}
function transaction(actions: Uint8Array[], nonce: bigint, account: string, upgraded: boolean) {
  const documented = cat(
    u64(actions.length),
    ...actions,
    u64(nonce),
    bs58.decode(account),
    Uint8Array.of(1),
  );
  return upgraded ? cat(u32(12), documented) : documented;
}

describe('message venue encodings match the venues’ documented schemas', () => {
  const account = '9J8TUdEWrrcADK913r1Cs7DdqX63VdVU88imfDzT1ypt'; // docs example account
  it('Bulk: bulk-keychain bytes are the documented wincode layout plus the two upgrade fields', () => {
    for (const [isBuy, reduceOnly] of [
      [true, false],
      [false, true],
    ] as const) {
      const nonce = 1_794_557_600_000_000_000n;
      const prepared = prepareOrderGroup(
        [
          {
            type: 'order',
            symbol: 'SOL-USD',
            isBuy,
            size: 0.75,
            price: 80.6,
            reduceOnly,
            orderType: { type: 'limit', tif: 'IOC' },
          },
        ],
        { account, signer: account, signatureDomain: 'mainnet', nonce: nonce.toString() },
      );
      const order = { c: 'SOL-USD', b: isBuy, px: 80.6, sz: 0.75, tif: 'IOC', r: reduceOnly };
      const bytes = Buffer.from(prepared.messageBase64, 'base64');
      expect(bytes.toString('hex')).toBe(
        Buffer.from(transaction([limitOrder(order, true)], nonce, account, true)).toString('hex'),
      );
      // Every documented field is present unchanged and in order.
      const documentedBody = Buffer.from(limitOrder(order, false));
      expect(bytes.subarray(12, 12 + documentedBody.length).equals(documentedBody)).toBe(true);
      expect(
        bytes
          .subarray(-41)
          .equals(Buffer.from(cat(u64(nonce), bs58.decode(account), Uint8Array.of(1)))),
      ).toBe(true);
      expect(JSON.parse(prepared.actions)[0]).toMatchObject({
        l: { c: 'SOL-USD', b: isBuy, r: reduceOnly, tif: 'IOC' },
      });
    }
  });
  it('Pacifica: the documented create_order example signs the sorted compact JSON', () => {
    const header = { type: 'create_order', timestamp: 1748970123456, expiry_window: 5000 };
    const data = {
      symbol: 'BTC',
      price: '100000',
      amount: '0.1',
      side: 'bid',
      tif: 'GTC',
      reduce_only: false,
      client_order_id: '12345678-1234-1234-1234-123456789abc',
    };
    expect(canonicalJson({ ...header, data })).toBe(
      '{"data":{"amount":"0.1","client_order_id":"12345678-1234-1234-1234-123456789abc","price":"100000","reduce_only":false,"side":"bid","symbol":"BTC","tif":"GTC"},"expiry_window":5000,"timestamp":1748970123456,"type":"create_order"}',
    );
  });
});
