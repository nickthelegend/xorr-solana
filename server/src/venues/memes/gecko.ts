import { knownSafety } from './safety.js';
import { cached, json, mintKey, numberOrNull } from './shared.js';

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
};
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
      change24hPct: numberOrNull(
        (p.attributes.price_change_percentage as Record<string, unknown> | undefined)?.h24,
      ),
      volume24hUsd: numberOrNull((p.attributes.volume_usd as Record<string, unknown> | undefined)?.h24),
      safety: { badge: 'Unchecked' as const, score: null },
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
    pools: result.pools.map((pool) => ({ ...pool, safety: knownSafety(pool.mint) ?? pool.safety })),
  };
}
export function token(mint: string) {
  mintKey(mint);
  return cached(`gecko:token:${mint}`, 60_000, async () => {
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
      observedAt: new Date().toISOString(),
      source: 'GeckoTerminal',
    };
  });
}
export function chart(pool: string) {
  mintKey(pool);
  return cached(`gecko:chart:${pool}`, 60_000, async () => {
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
