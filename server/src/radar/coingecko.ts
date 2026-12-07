// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * CoinGecko for Radar (2026-12-05, built for the Long Tail CoinGecko hackathon).
 *
 * Three ways in, picked by the environment, never silently:
 *   - `COINGECKO_API_KEY` + `COINGECKO_PLAN=pro`  → pro-api.coingecko.com (Analyst and up), header x-cg-pro-api-key
 *   - `COINGECKO_API_KEY` (plan demo, the default) → api.coingecko.com with header x-cg-demo-api-key
 *   - no key                                      → api.coingecko.com keyless (public rate limit)
 *
 * CoinGecko's `/onchain` endpoints refuse keyless callers (HTTP 401 "Requests without API key are not allowed"), so
 * without a key the onchain half reads GeckoTerminal's public API, which is CoinGecko's own DEX data product and serves
 * the same documents. `radarSource()` says which one answered, and every screen prints it.
 *
 * Reads go through `http/get.ts`: one lane per host, spacing, retries on 429/5xx with Retry-After, a short cache.
 * A failure is thrown as `CoinGeckoError` in CoinGecko's own words; nothing is filled in.
 */
import { getJson, staleValue, UpstreamUnavailable } from '../http/get.js';

export type CoinGeckoPlan = 'public' | 'demo' | 'pro';

export function coinGeckoPlan(): CoinGeckoPlan {
  if (!process.env.COINGECKO_API_KEY) return 'public';
  return process.env.COINGECKO_PLAN === 'pro' ? 'pro' : 'demo';
}

const restBase = () => (coinGeckoPlan() === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3');
const onchainBase = () => (coinGeckoPlan() === 'public' ? 'https://api.geckoterminal.com/api/v2' : `${restBase()}/onchain`);

function headers(): Record<string, string> {
  const key = process.env.COINGECKO_API_KEY;
  const h: Record<string, string> = { accept: 'application/json' };
  if (key) h[coinGeckoPlan() === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = key;
  return h;
}

export function radarSource() {
  const plan = coinGeckoPlan();
  return {
    plan,
    market: plan === 'public' ? 'CoinGecko API (keyless public tier)' : `CoinGecko API (${plan} key)`,
    onchain: plan === 'public' ? 'GeckoTerminal public API (CoinGecko onchain data)' : `CoinGecko onchain API (${plan} key)`,
    attribution: 'Data provided by CoinGecko',
    url: 'https://www.coingecko.com/en/api',
  };
}

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 502 | 503 = 502,
  ) {
    super(message);
    this.name = 'CoinGeckoError';
  }
}

/**
 * `fast`: one attempt, and the last good answer for the same URL (up to an hour old) if that attempt fails. For reads a
 * screen can draw without, so a busy public tier costs a missing chart, not a minute's wait.
 */
async function read<T>(url: string, what: string, ttlMs: number, fast = false): Promise<T> {
  try {
    return await getJson<T>(url, ttlMs, 25_000, headers(), fast ? { attempts: 1 } : {});
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    if (fast) {
      const kept = staleValue<T>(url, 60 * 60_000);
      if (kept !== undefined) return kept;
    }
    if (/\b404\b/.test(detail)) throw new CoinGeckoError(`CoinGecko has no ${what}`, 404);
    if (/\b429\b/.test(detail))
      throw new CoinGeckoError(
        coinGeckoPlan() === 'public'
          ? `CoinGecko's keyless tier is rate limiting (${what}); it frees up within a minute, or set COINGECKO_API_KEY`
          : `CoinGecko rate limit reached (${what}); try again shortly`,
        503,
      );
    if (e instanceof UpstreamUnavailable) throw new CoinGeckoError(`CoinGecko is not answering (${what}): ${detail}`, 503);
    throw new CoinGeckoError(`CoinGecko ${what} failed: ${detail}`);
  }
}

const rest = <T>(path: string, what: string, ttlMs: number, fast = false) => read<T>(`${restBase()}${path}`, what, ttlMs, fast);
const onchain = <T>(path: string, what: string, ttlMs: number) => read<T>(`${onchainBase()}${path}`, what, ttlMs);

// ── REST ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ListedCoin = { id: string; symbol: string; name: string; platforms?: Record<string, string | null> };

/**
 * Every CoinGecko coin with a Solana mint, both ways round, and which of them are native to Solana (CoinGecko lists the
 * coin's home platform first: `bonk` → solana, `render-token` → ethereum). One 4 MB read, kept for six hours.
 */
export async function solanaCoinIndex(): Promise<{ byId: Map<string, string>; byMint: Map<string, string>; native: Set<string> }> {
  const list = await rest<ListedCoin[]>('/coins/list?include_platform=true', 'coin list', 6 * 60 * 60_000);
  if (!Array.isArray(list)) throw new CoinGeckoError('CoinGecko coin list was not a list');
  const byId = new Map<string, string>();
  const byMint = new Map<string, string>();
  const native = new Set<string>();
  for (const c of list) {
    const mint = c.platforms?.solana;
    if (!mint) continue;
    byId.set(c.id, mint);
    if (!byMint.has(mint)) byMint.set(mint, c.id);
    if (Object.keys(c.platforms ?? {})[0] === 'solana') native.add(c.id);
  }
  return { byId, byMint, native };
}

export type TrendingItem = {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  large?: string;
  small?: string;
  score: number;
};

/** CoinGecko's trending searches (the last 24 hours), in CoinGecko's order. */
export async function trendingCoins(): Promise<TrendingItem[]> {
  const doc = await rest<{ coins?: { item: TrendingItem }[] }>('/search/trending', 'trending list', 5 * 60_000);
  if (!Array.isArray(doc.coins)) throw new CoinGeckoError('CoinGecko trending answer had no coins');
  return doc.coins.map((c) => c.item);
}

export type MarketRow = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  ath_change_percentage: number | null;
  ath?: number | null;
  ath_date?: string | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  last_updated?: string | null;
};

const MARKET_FIELDS = 'vs_currency=usd&price_change_percentage=1h,24h,7d&sparkline=false';

/** One CoinGecko category's coins, busiest first. */
export async function categoryMarkets(category: string, perPage = 100): Promise<MarketRow[]> {
  const rows = await rest<MarketRow[]>(
    `/coins/markets?${MARKET_FIELDS}&category=${encodeURIComponent(category)}&order=volume_desc&per_page=${perPage}&page=1`,
    `${category} markets`,
    3 * 60_000,
  );
  if (!Array.isArray(rows)) throw new CoinGeckoError(`CoinGecko ${category} markets was not a list`);
  return rows;
}

/** CoinGecko's 100 largest coins by market cap (to tell a Solana copy of a major, like bridged ETH, from a native token). */
export async function topCoins(): Promise<MarketRow[]> {
  const rows = await rest<MarketRow[]>(`/coins/markets?${MARKET_FIELDS}&order=market_cap_desc&per_page=100&page=1`, 'top coins', 30 * 60_000);
  if (!Array.isArray(rows)) throw new CoinGeckoError('CoinGecko top coins was not a list');
  return rows;
}

/** Market rows for named coins (at most 250 ids per call). */
export async function marketsFor(ids: string[]): Promise<MarketRow[]> {
  if (!ids.length) return [];
  const rows = await rest<MarketRow[]>(
    `/coins/markets?${MARKET_FIELDS}&ids=${ids.slice(0, 250).map(encodeURIComponent).join(',')}&per_page=250`,
    'markets for trending coins',
    3 * 60_000,
  );
  if (!Array.isArray(rows)) throw new CoinGeckoError('CoinGecko markets was not a list');
  return rows;
}

export type CoinDetail = {
  id: string;
  symbol: string;
  name: string;
  categories?: string[];
  description?: { en?: string };
  links?: { homepage?: string[]; twitter_screen_name?: string | null };
  image?: { large?: string };
  sentiment_votes_up_percentage?: number | null;
  watchlist_portfolio_users?: number | null;
  market_cap_rank?: number | null;
  genesis_date?: string | null;
  market_data?: {
    current_price?: { usd?: number };
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
    ath_change_percentage?: { usd?: number };
    price_change_percentage_1h_in_currency?: { usd?: number };
    price_change_percentage_24h_in_currency?: { usd?: number };
    price_change_percentage_7d_in_currency?: { usd?: number };
    last_updated?: string;
  };
  tickers?: Ticker[];
};

/** One coin in one read: about, market data and its exchange tickers (the public tier rate-limits hard, so one call, not three). */
export async function coinDetail(id: string, fast = false): Promise<CoinDetail> {
  return rest<CoinDetail>(
    `/coins/${encodeURIComponent(id)}?localization=false&tickers=true&market_data=true&community_data=false&developer_data=false&sparkline=false`,
    `coin ${id}`,
    5 * 60_000,
    fast,
  );
}

/** A coin read as the market row the scan uses. */
export function marketRowOf(d: CoinDetail): MarketRow {
  const m = d.market_data ?? {};
  const v = (x?: { usd?: number }) => (typeof x?.usd === 'number' ? x.usd : null);
  return {
    id: d.id,
    symbol: d.symbol,
    name: d.name,
    image: d.image?.large ?? null,
    current_price: v(m.current_price),
    market_cap: v(m.market_cap),
    market_cap_rank: d.market_cap_rank ?? null,
    fully_diluted_valuation: v(m.fully_diluted_valuation),
    total_volume: v(m.total_volume),
    ath_change_percentage: v(m.ath_change_percentage),
    price_change_percentage_1h_in_currency: v(m.price_change_percentage_1h_in_currency),
    price_change_percentage_24h_in_currency: v(m.price_change_percentage_24h_in_currency),
    price_change_percentage_7d_in_currency: v(m.price_change_percentage_7d_in_currency),
    last_updated: m.last_updated ?? null,
  };
}

export type Ticker = {
  base: string;
  target: string;
  market: { name: string; identifier: string };
  converted_volume?: { usd?: number };
  trust_score?: string | null;
  bid_ask_spread_percentage?: number | null;
  is_stale?: boolean;
};

/** Hourly prices for the last week (CoinGecko picks hourly granularity for 2 to 90 days). */
export async function weekChart(id: string, fast = false): Promise<[number, number][]> {
  const doc = await rest<{ prices?: [number, number][] }>(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=7`, `price chart for ${id}`, 10 * 60_000, fast);
  if (!Array.isArray(doc.prices)) throw new CoinGeckoError(`CoinGecko price chart for ${id} was empty`);
  return doc.prices;
}

// ── Onchain ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Resource = { id: string; type: string; attributes: Record<string, unknown>; relationships?: Record<string, { data: unknown }> };
type OnchainDoc = { data: Resource[] | Resource; included?: Resource[] };

export type OnchainWindow = { buys: number | null; sells: number | null; buyers: number | null; sellers: number | null };
export type OnchainPool = {
  address: string;
  name: string;
  dex: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  volumeH1Usd: number | null;
  createdAt: string | null;
  change1hPct: number | null;
  change24hPct: number | null;
  h1: OnchainWindow;
  h24: OnchainWindow;
};
export type OnchainToken = {
  mint: string;
  coinId: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  imageUrl: string | null;
  pools: OnchainPool[];
};

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const txWindow = (w: unknown): OnchainWindow => {
  const o = (w ?? {}) as Record<string, unknown>;
  return { buys: num(o.buys), sells: num(o.sells), buyers: num(o.buyers), sellers: num(o.sellers) };
};

function pool(r: Resource): OnchainPool {
  const a = r.attributes;
  const tx = (a.transactions ?? {}) as Record<string, unknown>;
  const chg = (a.price_change_percentage ?? {}) as Record<string, unknown>;
  const vol = (a.volume_usd ?? {}) as Record<string, unknown>;
  const dex = (r.relationships?.dex?.data as { id?: string } | undefined)?.id ?? 'unknown';
  return {
    address: String(a.address ?? r.id.replace(/^solana_/, '')),
    name: String(a.name ?? ''),
    dex,
    liquidityUsd: num(a.reserve_in_usd),
    volume24hUsd: num(vol.h24),
    volumeH1Usd: num(vol.h1),
    createdAt: typeof a.pool_created_at === 'string' ? a.pool_created_at : null,
    change1hPct: num(chg.h1),
    change24hPct: num(chg.h24),
    h1: txWindow(tx.h1),
    h24: txWindow(tx.h24),
  };
}

/** Up to 30 Solana tokens in one read, each with its top pools (liquidity, flow, age). */
export async function onchainTokens(mints: string[]): Promise<Map<string, OnchainToken>> {
  const out = new Map<string, OnchainToken>();
  const unique = [...new Set(mints)].slice(0, 30);
  if (!unique.length) return out;
  const doc = await onchain<OnchainDoc>(`/networks/solana/tokens/multi/${unique.join(',')}?include=top_pools`, 'onchain token data', 2 * 60_000);
  const tokens = Array.isArray(doc.data) ? doc.data : [doc.data];
  const pools = new Map((doc.included ?? []).filter((r) => r.type === 'pool').map((r) => [r.id, pool(r)]));
  for (const t of tokens) {
    const a = t.attributes;
    const ids = ((t.relationships?.top_pools?.data ?? []) as { id: string }[]).map((p) => p.id);
    const mint = String(a.address);
    out.set(mint, {
      mint,
      coinId: typeof a.coingecko_coin_id === 'string' ? a.coingecko_coin_id : null,
      priceUsd: num(a.price_usd),
      liquidityUsd: num(a.total_reserve_in_usd),
      volume24hUsd: num((a.volume_usd as Record<string, unknown> | undefined)?.h24),
      imageUrl: typeof a.image_url === 'string' && a.image_url !== 'missing.png' ? a.image_url : null,
      pools: ids.map((id) => pools.get(id)).filter((p): p is OnchainPool => Boolean(p)),
    });
  }
  return out;
}

/**
 * Up to 1,000 hourly candles (about 41 days) for one Solana pool, priced in `mint` (the pool's base or quote token):
 * `[unix seconds, open, high, low, close, volume]`, newest first as CoinGecko sends them.
 */
export async function poolOhlcvHourly(pool: string, mint: string): Promise<[number, number, number, number, number, number][]> {
  const doc = await onchain<{ data?: { attributes?: { ohlcv_list?: [number, number, number, number, number, number][] } } }>(
    `/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/hour?aggregate=1&limit=1000&currency=usd&token=${encodeURIComponent(mint)}`,
    `hourly OHLCV for pool ${pool.slice(0, 6)}…`,
    30 * 60_000,
  );
  const list = doc.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new CoinGeckoError(`CoinGecko sent no OHLCV for pool ${pool}`);
  return list;
}
