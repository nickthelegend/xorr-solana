// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar (2026-12-05): which Solana long-tail tokens are moving right now, and whether to take a trade on one.
 *
 * The scan, about six CoinGecko reads, cached for minutes:
 *   1. every CoinGecko coin with a Solana mint (`/coins/list?include_platform=true`)
 *   2. CoinGecko trending searches (`/search/trending`)
 *   3. the Solana Meme and Solana Ecosystem categories, busiest first (`/coins/markets?category=…`)
 *   4. market rows for the trending coins that are on Solana (`/coins/markets?ids=…`)
 *   5. onchain pools for the 30 most active candidates (`/onchain/networks/solana/tokens/multi/…?include=top_pools`)
 * then `judge()` scores each one and the list is ranked.
 *
 * "Long tail" is literal: coins in CoinGecko's top 50 by market cap, and stablecoins, are left out. The XORR desk
 * trades the majors elsewhere.
 */
import { getJson } from '../http/get.js';
import {
  CoinGeckoError,
  categoryMarkets,
  coinDetail,
  marketRowOf,
  marketsFor,
  onchainTokens,
  radarSource,
  solanaCoinIndex,
  topCoins,
  trendingCoins,
  weekChart,
  type MarketRow,
  type OnchainToken,
} from './coingecko.js';
import { judge, pitchLine, pitchSize, type Flag, type Judgement, type Verdict } from './score.js';

export const RADAR_CATEGORIES = ['solana-meme-coins', 'solana-ecosystem'] as const;
const TOP_RANK_EXCLUDED = 50;
const STABLE = /^(usdc|usdt|pyusd|usds|usde|dai|fdusd|usd1|eurc|usdg|susd|ausd)$/i;
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export type RadarRow = {
  coinId: string;
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  marketCapRank: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  trendingRank: number | null;
  liquidityUsd: number | null;
  buyersH1: number | null;
  sellersH1: number | null;
  topPool: { address: string; dex: string; createdAt: string | null } | null;
  categories: string[];
  score: number;
  verdict: Verdict;
  reasons: string[];
  flags: Flag[];
  points: Judgement['points'];
  pitch: { sizeUsd: number; line: string };
};

export type RadarScan = {
  at: string;
  source: ReturnType<typeof radarSource>;
  sizeUsd: number;
  counts: { trending: number; trendingOnSolana: number; categoryCoins: number; candidates: number; withPools: number };
  rows: RadarRow[];
};

const COPY = /\b(wrapped|bridged|wormhole|portal|allbridge|staked|restaked|liquid staking)\b/i;

/**
 * A long-tail Solana token: native to Solana, not a stablecoin, not a wrapped, bridged or staked copy, not one of
 * CoinGecko's top 50, not wearing the ticker of a top-100 coin it isn't (Solana-side ETH, ZEC or HYPE), and traded today.
 */
const longTail = (m: MarketRow, native: Set<string>, majors: Map<string, string>) =>
  native.has(m.id) &&
  !STABLE.test(m.symbol) &&
  !COPY.test(m.name) &&
  !(m.market_cap_rank != null && m.market_cap_rank <= TOP_RANK_EXCLUDED) &&
  !(majors.has(m.symbol.toLowerCase()) && majors.get(m.symbol.toLowerCase()) !== m.id) &&
  (m.total_volume ?? 0) > 0;

function row(m: MarketRow, mint: string, trendingRank: number | null, cats: string[], chain: OnchainToken | undefined, sizeUsd: number, now: number): RadarRow {
  const top = chain?.pools.slice().sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0] ?? null;
  const inputs = {
    trendingRank,
    change1hPct: m.price_change_percentage_1h_in_currency ?? null,
    change24hPct: m.price_change_percentage_24h_in_currency ?? null,
    change7dPct: m.price_change_percentage_7d_in_currency ?? null,
    volume24hUsd: m.total_volume,
    marketCapUsd: m.market_cap || null,
    fdvUsd: m.fully_diluted_valuation,
    liquidityUsd: chain?.liquidityUsd ?? null,
    buyersH1: top?.h1.buyers ?? null,
    sellersH1: top?.h1.sellers ?? null,
    topPoolCreatedAt: top?.createdAt ?? null,
  };
  const j = judge(inputs, now);
  const size = pitchSize(sizeUsd, inputs.liquidityUsd);
  const symbol = m.symbol.toUpperCase();
  return {
    coinId: m.id,
    mint,
    symbol,
    name: m.name,
    imageUrl: m.image ?? chain?.imageUrl ?? null,
    priceUsd: m.current_price,
    marketCapUsd: inputs.marketCapUsd,
    marketCapRank: m.market_cap_rank,
    fdvUsd: m.fully_diluted_valuation,
    volume24hUsd: m.total_volume,
    change1hPct: inputs.change1hPct,
    change24hPct: inputs.change24hPct,
    change7dPct: inputs.change7dPct,
    trendingRank,
    liquidityUsd: inputs.liquidityUsd,
    buyersH1: inputs.buyersH1,
    sellersH1: inputs.sellersH1,
    topPool: top ? { address: top.address, dex: top.dex, createdAt: top.createdAt } : null,
    categories: cats,
    score: j.score,
    verdict: j.verdict,
    reasons: j.reasons,
    flags: j.flags,
    points: j.points,
    pitch: { sizeUsd: size, line: pitchLine(symbol, j.verdict, size, j, inputs) },
  };
}

/** The scan. `sizeUsd` is the trade size the pitches start from (capped per token by its liquidity). */
export async function scan(opts: { sizeUsd?: number; limit?: number } = {}): Promise<RadarScan> {
  const sizeUsd = Math.max(1, Math.min(10_000, Math.round(opts.sizeUsd ?? 25)));
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20));
  const now = Date.now();
  const index = await solanaCoinIndex();
  const trending = await trendingCoins();
  const majors = new Map((await topCoins()).map((m) => [m.symbol.toLowerCase(), m.id]));
  const trendRank = new Map(trending.map((t, i) => [t.id, i + 1]));
  const trendingOnSolana = trending.filter((t) => index.native.has(t.id));

  const byId = new Map<string, MarketRow>();
  const cats = new Map<string, string[]>();
  for (const category of RADAR_CATEGORIES) {
    for (const m of await categoryMarkets(category)) {
      if (!index.byId.has(m.id)) continue;
      byId.set(m.id, m);
      cats.set(m.id, [...(cats.get(m.id) ?? []), category]);
    }
  }
  const categoryCoins = byId.size;
  const missing = trendingOnSolana.map((t) => t.id).filter((id) => !byId.has(id));
  for (const m of await marketsFor(missing)) byId.set(m.id, m);

  // The 30 most active long-tail candidates get the onchain read; trending ones first, then by 24h volume.
  const candidates = [...byId.values()]
    .filter((m) => longTail(m, index.native, majors))
    .sort((a, b) => (trendRank.get(a.id) ?? 99) - (trendRank.get(b.id) ?? 99) || (b.total_volume ?? 0) - (a.total_volume ?? 0))
    .slice(0, 30);
  const chain = await onchainTokens(candidates.map((m) => index.byId.get(m.id)!));

  const rows = candidates
    .map((m) => {
      const mint = index.byId.get(m.id)!;
      return row(m, mint, trendRank.get(m.id) ?? null, cats.get(m.id) ?? [], chain.get(mint), sizeUsd, now);
    })
    .sort((a, b) => b.score - a.score || (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0))
    .slice(0, limit);

  return {
    at: new Date(now).toISOString(),
    source: radarSource(),
    sizeUsd,
    counts: { trending: trending.length, trendingOnSolana: trendingOnSolana.length, categoryCoins, candidates: candidates.length, withPools: chain.size },
    rows,
  };
}

export type JupiterQuote = {
  inUsdc: number;
  outAmount: string;
  outUi: number | null;
  priceImpactPct: number | null;
  route: string[];
  slippageBps: number;
  contextSlot: number | null;
  at: string;
};

/** A live Jupiter quote on Solana mainnet: what `usd` USDC buys of `mint` right now. A read; nothing is signed. */
export async function jupiterQuote(mint: string, usd: number, decimals: number | null): Promise<JupiterQuote> {
  const amount = Math.round(usd * 1e6);
  const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${USDC_MINT}&outputMint=${mint}&amount=${amount}&slippageBps=100&restrictIntermediateTokens=true`;
  const q = await getJson<{ outAmount?: string; priceImpactPct?: string; routePlan?: { swapInfo?: { label?: string } }[]; contextSlot?: number; error?: string }>(url, 20_000, 15_000);
  if (!q.outAmount) throw new CoinGeckoError(`Jupiter has no route for $${usd} USDC into this token${q.error ? `: ${q.error}` : ''}`, 404);
  return {
    inUsdc: usd,
    outAmount: q.outAmount,
    outUi: decimals == null ? null : Number(q.outAmount) / 10 ** decimals,
    priceImpactPct: q.priceImpactPct == null ? null : Number(q.priceImpactPct) * 100,
    route: (q.routePlan ?? []).map((r) => r.swapInfo?.label ?? '?'),
    slippageBps: 100,
    contextSlot: q.contextSlot ?? null,
    at: new Date().toISOString(),
  };
}

export type RadarDetail = {
  at: string;
  source: ReturnType<typeof radarSource>;
  row: RadarRow;
  about: { categories: string[]; homepage: string | null; twitter: string | null; sentimentUpPct: number | null; watchlists: number | null; description: string | null };
  chart: [number, number][];
  venues: { market: string; pair: string; volumeUsd: number | null; trust: string | null; spreadPct: number | null }[];
  pools: OnchainToken['pools'];
  quote: JupiterQuote | { error: string };
};

/** Everything Radar knows about one token, by mint or CoinGecko id, plus a live Jupiter quote for its pitch size. */
export async function detail(idOrMint: string, opts: { sizeUsd?: number } = {}): Promise<RadarDetail> {
  const index = await solanaCoinIndex();
  const coinId = index.byId.has(idOrMint) ? idOrMint : index.byMint.get(idOrMint);
  if (!coinId) throw new CoinGeckoError(`CoinGecko lists no Solana token for ${idOrMint}`, 404);
  const mint = index.byId.get(coinId)!;
  const sizeUsd = Math.max(1, Math.min(10_000, Math.round(opts.sizeUsd ?? 25)));
  const trending = await trendingCoins();
  const trendRank = trending.findIndex((t) => t.id === coinId);
  const info = await coinDetail(coinId);
  const m = marketRowOf(info);
  if (m.current_price == null) throw new CoinGeckoError(`CoinGecko has no market data for ${coinId}`, 404);
  const chain = (await onchainTokens([mint])).get(mint);
  const r = row(m, mint, trendRank >= 0 ? trendRank + 1 : null, info.categories ?? [], chain, sizeUsd, Date.now());
  const chart = await weekChart(coinId);
  const tickers = (info.tickers ?? []).slice().sort((a, b) => (b.converted_volume?.usd ?? 0) - (a.converted_volume?.usd ?? 0));
  const decimals = await mintDecimals(mint);
  let quote: RadarDetail['quote'];
  try {
    quote = await jupiterQuote(mint, r.pitch.sizeUsd, decimals);
  } catch (e) {
    quote = { error: e instanceof Error ? e.message : String(e) };
  }
  return {
    at: new Date().toISOString(),
    source: radarSource(),
    row: r,
    about: {
      categories: info.categories ?? [],
      homepage: info.links?.homepage?.find(Boolean) ?? null,
      twitter: info.links?.twitter_screen_name || null,
      sentimentUpPct: info.sentiment_votes_up_percentage ?? null,
      watchlists: info.watchlist_portfolio_users ?? null,
      description: info.description?.en?.split(/\r?\n/)[0]?.slice(0, 400) || null,
    },
    chart,
    venues: tickers
      .filter((t) => !t.is_stale)
      .slice(0, 8)
      .map((t) => ({ market: t.market.name, pair: `${t.base.length > 12 ? r.symbol : t.base}/${t.target.length > 12 ? 'SOL' : t.target}`, volumeUsd: t.converted_volume?.usd ?? null, trust: t.trust_score ?? null, spreadPct: t.bid_ask_spread_percentage ?? null })),
    pools: chain?.pools ?? [],
    quote,
  };
}

/** The mint's decimals from Solana (the token account layout), so a Jupiter quote reads in whole tokens. */
async function mintDecimals(mint: string): Promise<number | null> {
  const rpc = process.env.MAINNET_RPC || process.env.SOLANA_MAINNET_RPC_URL || 'https://api.mainnet-beta.solana.com';
  try {
    const res = await fetch(rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenSupply', params: [mint] }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { result?: { value?: { decimals?: number } } };
    return j.result?.value?.decimals ?? null;
  } catch {
    return null;
  }
}
