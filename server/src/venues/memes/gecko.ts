import { knownSafety } from './safety.js';
import { cached, cachedOrLast, json, mintKey, numberOrNull } from './shared.js';

const BASE = 'https://api.geckoterminal.com/api/v2/networks/solana';
type Resource = {
  id: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, { data: { id: string } | Array<{ id: string }> }>;
};
type Document = { data: Resource[]; included?: Resource[] };
export type MemePool = {
  pool: string;
  mint: string;
  name: string;
  symbol: string;
  dex: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  createdAt: string | null;
  /** The token's logo as GeckoTerminal serves it, or null; never a placeholder. */
  imageUrl: string | null;
  change24hPct: number | null;
  volume24hUsd: number | null;
  safety: { badge: string; score: number | null };
  /**
   * GeckoTerminal's own per-window figures for the pool (2026-11-14): buys, sells, distinct buyers and sellers, USD
   * volume and price change over the last 5 minutes, hour, 6 hours and day. A window GeckoTerminal did not report is
   * absent; a figure it did not report is null.
   */
  windows: Partial<Record<MemeWindow, PoolWindow>>;
};
export const MEME_WINDOWS = ['m5', 'h1', 'h6', 'h24'] as const;
export type MemeWindow = (typeof MEME_WINDOWS)[number];
export type PoolWindow = {
  buys: number | null;
  sells: number | null;
  buyers: number | null;
  sellers: number | null;
  volumeUsd: number | null;
  changePct: number | null;
};
/** A signed percent (GeckoTerminal's price change), unlike `numberOrNull`, which refuses negatives. */
function signedOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
export function poolWindows(attributes: Record<string, unknown>): MemePool['windows'] {
  const tx = (attributes.transactions ?? {}) as Record<string, Record<string, unknown> | undefined>;
  const vol = (attributes.volume_usd ?? {}) as Record<string, unknown>;
  const chg = (attributes.price_change_percentage ?? {}) as Record<string, unknown>;
  const out: MemePool['windows'] = {};
  for (const w of MEME_WINDOWS) {
    if (tx[w] == null && vol[w] == null && chg[w] == null) continue;
    out[w] = {
      buys: numberOrNull(tx[w]?.buys),
      sells: numberOrNull(tx[w]?.sells),
      buyers: numberOrNull(tx[w]?.buyers),
      sellers: numberOrNull(tx[w]?.sellers),
      volumeUsd: numberOrNull(vol[w]),
      changePct: signedOrNull(chg[w]),
    };
  }
  return out;
}
function poolRows(doc: Document): MemePool[] {
  if (!Array.isArray(doc.data)) throw new Error('GeckoTerminal malformed pool list');
  return doc.data.map((p) => {
    const tokenId = (p.relationships?.base_token?.data as { id: string } | undefined)?.id;
    const token = doc.included?.find((x) => x.id === tokenId)?.attributes;
    const mint = String(token?.address || tokenId?.replace(/^solana_/, '') || '');
    mintKey(mint);
    return {
      pool: mintKey(String(p.attributes.address)).toBase58(),
      mint,
      name: String(token?.name ?? p.attributes.name ?? mint),
      symbol: String(token?.symbol ?? mint.slice(0, 6)),
      dex: (p.relationships?.dex?.data as { id: string } | undefined)?.id ?? 'unknown',
      priceUsd: numberOrNull(p.attributes.base_token_price_usd),
      marketCapUsd: numberOrNull(p.attributes.market_cap_usd),
      fdvUsd: numberOrNull(p.attributes.fdv_usd),
      liquidityUsd: numberOrNull(p.attributes.reserve_in_usd),
      createdAt:
        typeof p.attributes.pool_created_at === 'string' ? p.attributes.pool_created_at : null,
      imageUrl:
        typeof token?.image_url === 'string' && /^https:\/\//.test(token.image_url) ? token.image_url : null,
      change24hPct: signedOrNull(
        (p.attributes.price_change_percentage as Record<string, unknown> | undefined)?.h24,
      ),
      volume24hUsd: numberOrNull((p.attributes.volume_usd as Record<string, unknown> | undefined)?.h24),
      safety: { badge: 'Unchecked' as const, score: null },
      windows: poolWindows(p.attributes),
    };
  });
}
/**
 * The last feed each list answered with. When GeckoTerminal refuses (it limits by IP, and a busy minute can refuse every
 * read), the last real list is served again with its own `observedAt` and `stale: true` for up to fifteen minutes,
 * rather than an empty Memes tab. Never invented: only a list GeckoTerminal actually returned.
 */
const lastGood = new Map<string, { at: number; value: Awaited<ReturnType<typeof readFeed>> }>();
const STALE_FOR_MS = 15 * 60_000;
function readFeed(kind: 'trending' | 'new', page: number) {
  return cached(`gecko:${kind}:${page}`, 60_000, async () => ({
    source: 'GeckoTerminal',
    chain: 'solana',
    observedAt: new Date().toISOString(),
    pools: poolRows(
      await json<Document>(
        `${BASE}/${kind === 'new' ? 'new_pools' : 'trending_pools'}?include=base_token,quote_token,dex&page=${page}`,
        'GeckoTerminal',
      ),
    ),
  }));
}
/**
 * One row per token (2026-11-19). GeckoTerminal lists pools, and a token trending on two DEXes came back twice — the
 * phone keyed its rows by mint and React dropped one with a duplicate-key error. Each token keeps the place of its first
 * pool in the list and the figures of its deepest pool, which is the one a trade routes through anyway.
 */
export function onePoolPerToken<T extends { mint: string; liquidityUsd: number | null }>(pools: readonly T[]): T[] {
  const deepest = new Map<string, T>();
  for (const p of pools) {
    const b = deepest.get(p.mint);
    if (!b || (p.liquidityUsd ?? 0) > (b.liquidityUsd ?? 0)) deepest.set(p.mint, p);
  }
  const seen = new Set<string>();
  const out: T[] = [];
  for (const p of pools) {
    if (seen.has(p.mint)) continue;
    seen.add(p.mint);
    out.push(deepest.get(p.mint)!);
  }
  return out;
}

export async function feed(kind: 'trending' | 'new', page = 1, now = Date.now) {
  const key = `${kind}:${page}`;
  let result: Awaited<ReturnType<typeof readFeed>>;
  let stale = false;
  try {
    result = await readFeed(kind, page);
    lastGood.set(key, { at: now(), value: result });
  } catch (error) {
    const last = lastGood.get(key);
    if (!last || now() - last.at > STALE_FOR_MS) throw error;
    result = last.value;
    stale = true;
  }
  return {
    ...result,
    stale,
    pools: onePoolPerToken(result.pools).map((pool) => ({ ...pool, safety: knownSafety(pool.mint) ?? pool.safety })),
  };
}
export function token(mint: string) {
  mintKey(mint);
  return cachedOrLast(`gecko:token:${mint}`, 60_000, 15 * 60_000, async () => {
    const doc = await json<{ data: Resource }>(`${BASE}/tokens/${mint}`, 'GeckoTerminal');
    const a = doc.data.attributes;
    const pools = doc.data.relationships?.top_pools?.data;
    const pool =
      Array.isArray(pools) && pools[0]
        ? mintKey(pools[0].id.replace(/^solana_/, '')).toBase58()
        : null;
    return {
      mint,
      pool,
      name: String(a.name),
      symbol: String(a.symbol),
      priceUsd: numberOrNull(a.price_usd),
      marketCapUsd: numberOrNull(a.market_cap_usd),
      fdvUsd: numberOrNull(a.fdv_usd),
      liquidityUsd: numberOrNull(a.total_reserve_in_usd),
      // The token's logo, so a meme page opened by link (not from a list row) still shows it (2026-11-20).
      imageUrl: typeof a.image_url === 'string' && /^https:\/\//.test(a.image_url) ? a.image_url : null,
      observedAt: new Date().toISOString(),
      source: 'GeckoTerminal',
    };
  });
}
export function chart(pool: string) {
  mintKey(pool);
  return cachedOrLast(`gecko:chart:${pool}`, 60_000, 15 * 60_000, async () => {
    const d = await json<{ data: { attributes: { ohlcv_list: number[][] } } }>(
      `${BASE}/pools/${pool}/ohlcv/minute?aggregate=5&limit=48`,
      'GeckoTerminal',
    );
    return {
      pool,
      candles: d.data.attributes.ohlcv_list.slice().reverse(),
      source: 'GeckoTerminal',
    };
  });
}

/** Real Pump.fun pool candidates; curve completion is verified on-chain before using one. */
export function pumpCandidates() {
  return cached('gecko:pump-candidates', 60_000, async () =>
    poolRows(
      await json<Document>(`${BASE}/dexes/pump-fun/pools?include=base_token`, 'GeckoTerminal'),
    ),
  );
}
