/** BULK mainnet, updated official external-wallet encoder; no keys or signing helpers. */
import { createRequire } from 'node:module';
// v0.1.32's declarations use `delete` as a parameter name and cannot be parsed by TS.
// Load only the public external-wallet preparation function with its narrow actual shape.
type OrderInput = {
  type: string;
  symbol: string;
  isBuy: boolean;
  size: number;
  price?: number;
  reduceOnly: boolean;
  triggerPrice?: number;
  slippage?: number;
  orderType?: { type: string; tif: string };
};
type Keychain = {
  prepareOrderGroup: (
    orders: OrderInput[],
    options: { account: string; signer: string; signatureDomain: 'mainnet'; nonce: string },
  ) => {
    messageBase64: string;
    actions: string;
    nonce: string;
    orderId?: string;
  };
};
/**
 * bulk-keychain, required on first use rather than at import (2026-11-19).
 *
 * It is a native addon that bundles darwin, linux-x64 and win32 builds and no linux-arm64 one, so requiring it at import
 * killed the whole server at boot on ARM Linux (the Docker image on Apple Silicon). Only order preparation needs it:
 * without it the server boots, Bulk's quotes and reads still work, and preparing a Bulk order fails with this message.
 * The outcome is cached; a missing binary does not appear while the process runs.
 */
let keychain: Keychain | Error | undefined;
export function bulkKeychain(load: () => Keychain = () => createRequire(import.meta.url)('bulk-keychain') as Keychain): Keychain {
  if (keychain === undefined) {
    try {
      keychain = load();
    } catch (e) {
      const why = (e instanceof Error ? e.message : String(e)).split('\n')[0];
      keychain = new Error(`Bulk order preparation is unavailable on ${process.platform}-${process.arch}: ${why}`);
    }
  }
  if (keychain instanceof Error) throw keychain;
  return keychain;
}
import {
  walletKey,
  slippage,
  triggers,
  type AccountInput,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
} from './shared.js';
import { publicJson, positive, fresh, bookQuote, type MessageCandidate } from './public-api.js';
export const id = 'bulk',
  label = 'Bulk',
  signing = 'message' as const;
export const API = 'https://mainnet-api1.bulk.trade/api/v1';
type Market = {
  symbol: string;
  baseAsset: string;
  status: string;
  maxLeverage: number;
  sizeIncrement: number;
  minNotional: number;
};
const info = () => publicJson<Market[]>(`${API}/exchangeInfo`, undefined, 15_000);
const account = <T>(owner: string, type: string, symbol?: string) =>
  publicJson<T>(`${API}/account`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type, user: owner, ...(symbol ? { symbol } : {}) }),
  });
async function marketOf(market: string) {
  const m = (await info()).find((m) => m.baseAsset === market || m.symbol === market);
  if (!m || m.status !== 'TRADING') throw new Error('unknown or paused Bulk market');
  return m;
}
type Ticker = { markPrice: number; fundingRate: number; timestamp: number };
const ticker = (symbol: string) =>
  publicJson<Ticker>(`${API}/ticker/${encodeURIComponent(symbol)}`);
export async function perpMarkets() {
  return (await info())
    .filter((m) => m.status === 'TRADING')
    .map((m) => ({
      market: m.baseAsset ?? m.symbol.replace(/-USD$/, ''),
      name: m.symbol,
      maxLeverage: m.maxLeverage,
      markPrice: null,
    })); // No price is invented if ticker cannot be read.
}
export async function price(market: string) {
  const m = await marketOf(market),
    p = await ticker(m.symbol);
  fresh(p.timestamp, 0.000001);
  return positive(p.markPrice);
}
export async function funding(market: string) {
  const m = await marketOf(market),
    p = await ticker(m.symbol);
  fresh(p.timestamp, 0.000001);
  if (!Number.isFinite(Number(p.fundingRate))) throw new Error('Live Bulk funding unavailable');
  return { market, rate: Number(p.fundingRate), intervalSeconds: 3600 };
}
export async function perpQuote(input: OpenInput) {
  const m = await marketOf(input.market);

  const [book, mark, fees] = await Promise.all([
    publicJson<{ levels: { px: number; sz: number }[][]; timestamp: number }>(
      `${API}/l2book?type=l2book&coin=${encodeURIComponent(m.symbol)}&nlevels=100`,
    ),
    price(input.market),
    publicJson<{
      scopes: {
        instrument: string;
        active_policy: { tiers: { threshold_volume: number; taker_bps: number }[] } | null;
      }[];
    }>(`${API}/feeState`),
  ]);
  fresh(book.timestamp, 0.000001);
  const policy =
    fees.scopes.find((s) => s.instrument === m.symbol)?.active_policy ??
    fees.scopes.find((s) => s.instrument === 'global')?.active_policy;
  const f = policy?.tiers.find((t) => t.threshold_volume === 0);
  if (!f) throw new Error('Live Bulk base fee unavailable');
  return bookQuote(input, {
    market: input.market,
    mark,
    maxLeverage: positive(m.maxLeverage),
    lot: positive(m.sizeIncrement),
    minNotional: positive(m.minNotional),
    feeRate: Number(f.taker_bps) / 10_000,
    bids: book.levels[0]!.map((l) => [l.px, l.sz]),
    asks: book.levels[1]!.map((l) => [l.px, l.sz]),
  });
}
export async function positions(owner: string, _options?: AccountInput) {
  walletKey(owner, 'BULK_AUTHORITY');
  // Bulk answers an address it has never seen with HTTP 404: no account, so no positions.
  const rows = await account<
    {
      fullAccount: {
        positions: {
          symbol: string;
          size: number;
          price: number;
          unrealizedPnl: number;
          liquidationPrice: number;
        }[];
      };
    }[]
  >(owner, 'fullAccount').catch((e: Error) => {
    if (/HTTP 404/.test(e.message)) return [];
    throw e;
  });
  return rows
    .flatMap((r) => r.fullAccount.positions)
    .filter((p) => Number(p.size) !== 0)
    .map((p) => ({
      market: p.symbol.replace(/-USD$/, ''),
      side: p.size > 0 ? 'long' : 'short',
      baseUnits: Math.abs(p.size),
      entryPrice: p.price,
      unrealizedPnlUsd: p.unrealizedPnl,
      liquidationPrice: p.liquidationPrice,
    }));
}
function candidate(
  owner: string,
  orders: OrderInput[],
  quote: MessageCandidate['quote'],
): MessageCandidate {
  const now = Date.now(),
    prepared = bulkKeychain().prepareOrderGroup(orders, {
      account: owner,
      signer: owner,
      signatureDomain: 'mainnet',
      nonce: (BigInt(now) * 1_000_000n).toString(),
    });
  return {
    signing,
    venue: id,
    signWith: owner,
    message: prepared.messageBase64,
    endpoint: `${API}/order`,
    payload: {
      actions: JSON.parse(prepared.actions),
      nonce: prepared.nonce,
      account: owner,
      signer: owner,
    },
    expiresAt: now + 30_000,
    quote,
    clientOrderId: prepared.orderId ?? prepared.nonce,
    simulation: 'unavailable',
  };
}
export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner ?? input.authority, 'BULK_AUTHORITY'),
    q = await perpQuote({ ...input, owner }),
    m = await marketOf(input.market);
  const bound =
    (await price(input.market)) *
    (1 + ((input.side === 'long' ? 1 : -1) * slippage(input.slippageBps)) / 10_000);
  return candidate(
    owner,
    [
      {
        type: 'order',
        symbol: m.symbol,
        isBuy: input.side === 'long',
        size: q.baseUnits,
        price: bound,
        reduceOnly: false,
        orderType: { type: 'limit', tif: 'IOC' },
      },
    ],
    q,
  );
}
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner ?? input.authority, 'BULK_AUTHORITY'),
    p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Bulk position');
  const m = await marketOf(input.market),
    bound =
      (await price(input.market)) *
      (1 + ((p.side === 'long' ? -1 : 1) * slippage(input.slippageBps)) / 10_000);
  return candidate(
    owner,
    [
      {
        type: 'order',
        symbol: m.symbol,
        isBuy: p.side === 'short',
        size: p.baseUnits,
        price: bound,
        reduceOnly: true,
        orderType: { type: 'limit', tif: 'IOC' },
      },
    ],
    null,
  );
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner ?? input.authority, 'BULK_AUTHORITY'),
    p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Bulk position');
  const m = await marketOf(input.market),
    ts = triggers(input, p.side as 'long' | 'short', await price(input.market));
  return candidate(
    owner,
    ts.map((t) => ({
      type: t.requestType === 'tp' ? 'takeProfit' : 'stop',
      symbol: m.symbol,
      isBuy: p.side === 'short',
      size: p.baseUnits,
      reduceOnly: true,
      triggerPrice: Number(t.triggerPrice),
      slippage: slippage(input.slippageBps) / 10_000,
    })),
    null,
  );
}
