/**
 * Pyth push-oracle price accounts on Solana mainnet (sponsored feeds, shard 0).
 *
 * Hermes now answers price reads with HTTP 401 without a key, but its public feed
 * catalog still lists feed IDs, and the sponsored push accounts are ordinary account
 * reads. Only fully verified updates no older than `MAX_AGE_SECONDS` are returned; a
 * stale or missing feed is reported as unpriced, never substituted.
 */
import { PublicKey, type Connection } from '@solana/web3.js';
import { publicJson } from './public-api.js';

export const PUSH_ORACLE = new PublicKey('pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT');
/** Push-oracle PDAs are `PriceUpdateV2` accounts owned by the Pyth Solana receiver. */
export const RECEIVER = new PublicKey('rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ');
export const HERMES_CATALOG = 'https://hermes.pyth.network/v2/price_feeds';
export const MAX_AGE_SECONDS = 60;
// Anchor discriminator of `PriceUpdateV2` (pyth-solana-receiver).
const PRICE_UPDATE_V2 = Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]);

type CatalogRow = { id: string; attributes: { symbol?: string } };
export type PushPrice = { price: bigint; conf: bigint; expo: number; publishTime: number };

/** The catalog symbols XORR accepts for a base asset, most specific first. */
export function catalogSymbols(base: string): string[] {
  return [`Crypto.${base}/USD`, `Metal.${base}/USD`, `Equity.US.${base}/USD`, `FX.${base}/USD`];
}

export async function feedIds(bases: string[]): Promise<Map<string, string>> {
  const rows = await publicJson<CatalogRow[]>(HERMES_CATALOG, undefined, 3_600_000);
  const bySymbol = new Map(rows.map((r) => [r.attributes.symbol ?? '', r.id]));
  const out = new Map<string, string>();
  for (const base of bases) {
    const id = catalogSymbols(base)
      .map((s) => bySymbol.get(s))
      .find((v) => v != null);
    if (id && /^[0-9a-f]{64}$/.test(id)) out.set(base, id);
  }
  return out;
}

export function pushAddress(feedId: string): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.alloc(2), Buffer.from(feedId, 'hex')],
    PUSH_ORACLE,
  )[0];
}

/** Decodes a `PriceUpdateV2` account; null when it is not a fully verified update for `feedId`. */
export function decodePriceUpdate(data: Buffer, feedId: string): PushPrice | null {
  if (data.length < 133 || !data.subarray(0, 8).equals(PRICE_UPDATE_V2)) return null;
  // discriminator 8, write authority 32, verification level (Partial{u8}=0 | Full=1)
  const level = data[40];
  if (level !== 1) return null;
  const o = 41;
  if (data.subarray(o, o + 32).toString('hex') !== feedId) return null;
  return {
    price: data.readBigInt64LE(o + 32),
    conf: data.readBigUInt64LE(o + 40),
    expo: data.readInt32LE(o + 48),
    publishTime: Number(data.readBigInt64LE(o + 52)),
  };
}

export function isFresh(p: PushPrice, now = Date.now() / 1000): boolean {
  const age = now - p.publishTime;
  return p.price > 0n && age <= MAX_AGE_SECONDS && age >= -10;
}

/** Fresh verified prices keyed by feed ID. Missing, unverified and stale feeds are omitted. */
export async function pushPrices(connection: Connection, ids: string[]) {
  const unique = [...new Set(ids)];
  const out = new Map<string, PushPrice>();
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const infos = await connection.getMultipleAccountsInfo(batch.map(pushAddress));
    infos.forEach((info, j) => {
      if (!info || !info.owner.equals(RECEIVER)) return;
      const p = decodePriceUpdate(Buffer.from(info.data), batch[j]!);
      if (p && isFresh(p)) out.set(batch[j]!, p);
    });
  }
  return out;
}

export function usd(p: PushPrice): number {
  return Number(p.price) * 10 ** p.expo;
}
