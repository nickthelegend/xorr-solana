import { Connection, PublicKey } from '@solana/web3.js';

export class MemeError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409 | 502 = 502,
  ) {
    super(message);
  }
}
export function mintKey(value: string): PublicKey {
  try {
    return new PublicKey(value);
  } catch {
    throw new MemeError('Invalid Solana mint', 400);
  }
}
export function ownerKey(value: string): PublicKey {
  const key = mintKey(value);
  if (!PublicKey.isOnCurve(key.toBytes())) throw new MemeError('Invalid wallet public key', 400);
  return key;
}
/**
 * The mainnet connection meme reads use: `MEMES_RPC`, else this server's RPC when it is mainnet, else the public endpoint.
 *
 * `SOLANA_RPC_URL` is the server's own chain. Off mainnet it is a local validator, the fork or devnet, and reading meme
 * mints and pools there answered 409 "Memes require Solana mainnet-beta" (found running the Docker stack against the
 * Mac's validator, 2026-11-19). It is skipped when it is not mainnet; `MEMES_RPC` pointing elsewhere still refuses.
 */
export async function connection(): Promise<Connection> {
  if (process.env.MEMES_RPC) return connectTo(process.env.MEMES_RPC);
  const own = process.env.SOLANA_RPC_URL;
  if (own) {
    try {
      return await connectTo(own);
    } catch (e) {
      if (!(e instanceof MemeError && e.status === 409)) throw e;
    }
  }
  return connectTo('https://api.mainnet-beta.solana.com');
}
/** Endpoints that answered for another chain; remembered, since a URL's chain does not change while the process runs. */
const notMainnet = new Set<string>();
async function connectTo(endpoint: string): Promise<Connection> {
  if (notMainnet.has(endpoint)) throw new MemeError('Memes require Solana mainnet-beta', 409);
  return cached(`mainnet:${endpoint}`, 300_000, async () => {
    const conn = new Connection(
      endpoint,
      {
        commitment: 'confirmed',
        disableRetryOnRateLimit: true,
        fetch: async (url, options) => {
          try {
            return await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
          } catch {
            throw new MemeError('Mainnet RPC unavailable');
          }
        },
      },
    );
    try {
      if ((await conn.getGenesisHash()) !== '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d') {
        notMainnet.add(endpoint);
        throw new MemeError('Memes require Solana mainnet-beta', 409);
      }
    } catch (e) {
      if (e instanceof MemeError) throw e;
      throw new MemeError('Mainnet RPC unavailable');
    }
    return conn;
  });
}
/**
 * Every GeckoTerminal request this process made in the last minute (2026-11-14). Its keyless API allows about ten calls a
 * minute per IP and counts refused ones too, so the background series sweep (`series.ts`) spends only what the feeds and
 * the terminal leave over, rather than pushing the Memes tab itself into 429s.
 */
const geckoCalls: number[] = [];
export const GECKO_CALLS_PER_MINUTE = 10;
export function lastGeckoCallAt(): number {
  return geckoCalls.at(-1) ?? 0;
}
export function geckoCallsInLastMinute(now = Date.now()): number {
  while (geckoCalls.length && geckoCalls[0]! <= now - 60_000) geckoCalls.shift();
  return geckoCalls.length;
}
export async function json<T>(url: string, label: string): Promise<T> {
  if (label === 'GeckoTerminal') {
    geckoCallsInLastMinute();
    geckoCalls.push(Date.now());
  }
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json;version=20230203' },
      signal: AbortSignal.timeout(15_000),
    });
    // A limiter is a wait, not a fault; said as one so the app can show it as one.
    if (response.status === 429) throw new MemeError(`${label} is limiting requests right now (HTTP 429)`);
    if (!response.ok) throw new MemeError(`${label} HTTP ${response.status}`);
    return (await response.json()) as T;
  } catch (e) {
    if (e instanceof MemeError) throw e;
    throw new MemeError(`${label} unavailable`);
  }
}
const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
/** Bounded, coalesced reads respect GeckoTerminal's minute cache. Errors are never cached. */
export async function cached<T>(key: string, ttl: number, read: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
  if (cache.size >= 200) cache.delete(cache.keys().next().value!);
  const value = read().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expires: now + ttl, value });
  return value;
}
/**
 * `cached`, and when a read fails (GeckoTerminal's per-IP minute limit is the usual cause), the last value it answered
 * for the same key if that is younger than `staleForMs`, rather than an error screen. Only a value the source really
 * returned; each carries its own `observedAt` so the screen can say how old it is.
 */
const lastGoodByKey = new Map<string, { at: number; value: unknown }>();
export async function cachedOrLast<T>(key: string, ttl: number, staleForMs: number, read: () => Promise<T>): Promise<T> {
  try {
    const value = await cached(key, ttl, read);
    lastGoodByKey.set(key, { at: Date.now(), value });
    if (lastGoodByKey.size > 500) lastGoodByKey.delete(lastGoodByKey.keys().next().value!);
    return value;
  } catch (error) {
    const last = lastGoodByKey.get(key);
    if (last && Date.now() - last.at <= staleForMs) return last.value as T;
    throw error;
  }
}
export function numberOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function rawAmount(value: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(value) || value.length > 60) throw new MemeError('Invalid amount', 400);
  const [whole = '0', fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw new MemeError('Amount has too many decimals', 400);
  const raw =
    BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0') || '0');
  if (raw <= 0n || raw > 18446744073709551615n)
    throw new MemeError('Amount outside u64 range', 400);
  return raw;
}
export function sellAmount(balance: bigint, percent: number): bigint {
  if (![25, 50, 100].includes(percent))
    throw new MemeError('Sell percent must be 25, 50 or 100', 400);
  const amount = (balance * BigInt(percent)) / 100n;
  if (amount <= 0n) throw new MemeError('Insufficient token balance', 409);
  return amount;
}
