/** Fixed public endpoints only. Errors never expose RPC URLs or upstream bodies. */
import { feeLine } from '../../trade/fees.js';
import { slippage, type OpenInput } from './shared.js';

const cache = new Map<string, { until: number; promise: Promise<unknown> }>();
export async function publicJson<T>(url: string, init?: RequestInit, ttl = 0): Promise<T> {
  const hit = !init && cache.get(url);
  if (hit && hit.until > Date.now()) return hit.promise as Promise<T>;
  const promise = (async () => {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new Error('Live venue API unavailable');
    }
    if (!response.ok) throw new Error(`Live venue API HTTP ${response.status}`);
    return response.json() as Promise<T>;
  })();
  if (ttl && !init) {
    if (cache.size > 512) for (const [k, v] of cache) if (v.until < Date.now()) cache.delete(k);
    cache.set(url, { until: Date.now() + ttl, promise });
    void promise.catch(() => {
      if (cache.get(url)?.promise === promise) cache.delete(url);
    });
  }
  return promise;
}
export function positive(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error('invalid live venue price/size');
  return n;
}
export function fresh(timestamp: unknown, multiplier = 1) {
  const age = Date.now() - positive(timestamp) * multiplier;
  if (age > 30_000 || age < -10_000) throw new Error('Live venue data stale');
}
export type BookLevel = readonly [number | string, number | string];
/** Same collateral budget and side across venues; insufficient executable depth is rejected. */
export function bookQuote(
  input: OpenInput,
  config: {
    market: string;
    mark: number;
    maxLeverage: number;
    lot: number;
    minNotional: number;
    maxNotional?: number;
    feeRate: number;
    bids: BookLevel[];
    asks: BookLevel[];
  },
) {
  const { mark, maxLeverage, lot, feeRate } = config;
  positive(mark);
  positive(lot);
  positive(maxLeverage);
  if (!['long', 'short'].includes(input.side)) throw new Error('invalid side');
  if (!Number.isFinite(input.usd) || input.usd <= 0) throw new Error('invalid usd');
  if (!Number.isFinite(input.leverage) || input.leverage < 1 || input.leverage > maxLeverage)
    throw new Error('invalid leverage for market');
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 0.1)
    throw new Error('invalid live fee rate');
  const baseUnits = Math.floor((input.usd * input.leverage) / mark / lot + 1e-10) * lot;
  if (
    baseUnits <= 0 ||
    baseUnits * mark < config.minNotional ||
    (config.maxNotional != null && baseUnits * mark > config.maxNotional)
  )
    throw new Error('order size outside venue limits');
  const levels = (input.side === 'long' ? config.asks : config.bids)
    .map(([p, q]) => [positive(p), positive(q)] as const)
    .sort((a, b) => (input.side === 'long' ? a[0] - b[0] : b[0] - a[0]));
  let remaining = baseUnits,
    notional = 0,
    worst = 0;
  for (const [p, q] of levels) {
    const take = Math.min(remaining, q);
    notional += p * take;
    remaining -= take;
    worst = p;
    if (remaining < baseUnits * 1e-10) break;
  }
  if (remaining > baseUnits * 1e-10) throw new Error('insufficient executable book depth');
  const tolerance = slippage(input.slippageBps) / 10_000;
  if ((input.side === 'long' ? worst / mark - 1 : 1 - worst / mark) > tolerance)
    throw new Error('insufficient depth within slippage');
  return {
    market: config.market,
    side: input.side,
    collateralUsd: input.usd,
    leverage: input.leverage,
    baseUnits,
    notionalUsd: notional,
    entryPrice: notional / baseUnits,
    worstPrice: worst,
    fee: notional * feeRate,
    feeRate,
    feeBasis: 'Public base taker tier; wallet discounts excluded',
    liquidity: { kind: 'visible-orderbook', depthChecked: true },
    liquidationPrice: null,
    liquidationBasis:
      'Account-wide margin, other positions and funding required; no standalone estimate',
    collateralNote:
      'USD is a sizing budget. Fund this venue first; the order does not deposit or change account leverage.',
    platformFee: feeLine(0, '0', null, 'not_applied'),
    cluster: 'mainnet-beta' as const,
  };
}
/** Decimal text without scientific notation, rounded DOWN to the venue lot. */
export function lotText(size: number, lot: number): string {
  const decimals = Math.max(0, Math.min(12, Math.ceil(-Math.log10(lot))));
  return (Math.floor(size / lot + 1e-9) * lot).toFixed(decimals);
}
export function canonicalJson(value: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v !== null && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([k, x]) => [k, sort(x)]),
          )
        : v;
  return JSON.stringify(sort(value));
}
export type MessageCandidate = {
  signing: 'message';
  venue: string;
  signWith: string;
  message: string;
  endpoint: string;
  payload: Record<string, unknown>;
  quote: ReturnType<typeof bookQuote> | null;
  expiresAt: number;
  clientOrderId: string;
  simulation: 'unavailable';
};
