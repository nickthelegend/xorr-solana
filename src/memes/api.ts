import { api } from '@/data/api';
export type MemePool = {
  pool: string;
  mint: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  /** Price times total supply; GeckoTerminal gives this where it gives no market cap (unverified tokens). */
  fdvUsd?: number | null;
  liquidityUsd: number | null;
  imageUrl?: string | null;
  change24hPct?: number | null;
  volume24hUsd?: number | null;
  createdAt?: string | null;
  safety: { badge: string; score: number | null };
};
export type TokenPage = {
  mint: string;
  unavailable: string[];
  market: {
    pool: string | null;
    name: string;
    symbol: string;
    priceUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    liquidityUsd: number | null;
    /** The token's logo from GeckoTerminal, or null. */
    imageUrl?: string | null;
    observedAt: string;
  } | null;
  safety: {
    score: number;
    badge: string;
    incomplete: boolean;
    mintAuthority: string | null;
    freezeAuthority: string | null;
    top10AccountPct: number | null;
    holders: number | null;
    lpStatus: string;
    warning: string;
    rugcheck: { normalizedRisk: number | null } | null;
  } | null;
};
export type PreparedMeme = {
  tradeId: string;
  transaction: string;
  signWith: string;
  mint: string;
  action: 'buy' | 'sell';
  venue: string;
  slippageBps: number;
  buildMs: number;
  priorityFeeLamports: number;
  tipLamports: number;
  inputDecimals: number;
  outputDecimals: number;
  quote: { inAmount: string; outAmount: string; minimumOutRaw: string; venueFees: string };
  fee: { display: string; amount: string | null; mint: string | null };
};
export type MemeReceipt = {
  signature: string;
  timeToLandedMs: number;
  transport: string;
  fee: { display: string };
  priorityFeeLamports: number;
  tipLamports: number;
};
export const memes = {
  feed: (kind: 'trending' | 'new') =>
    api.get<{ pools: MemePool[]; observedAt: string; stale?: boolean }>(`/memes/feed?kind=${kind}`),
  token: (mint: string) => api.get<TokenPage>(`/memes/tokens/${encodeURIComponent(mint)}`),
  /** What this wallet holds of a meme, read from its token account on the chain. */
  balance: (mint: string) =>
    api.get<{ balanceRaw: string; decimals: number }>(`/memes/tokens/${encodeURIComponent(mint)}/balance`),
  chart: (pool: string) =>
    api.get<{ candles: number[][] }>(`/memes/pools/${encodeURIComponent(pool)}/chart`),
  prepare: (
    body:
      | { mint: string; action: 'buy'; sol: string; slippageBps: number }
      | { mint: string; action: 'sell'; percent: 25 | 50 | 100; slippageBps: number },
  ) => api.post<PreparedMeme>('/memes/prepare', body),
  send: (tradeId: string, transaction: string) =>
    api.post<MemeReceipt>('/memes/send', { tradeId, transaction }),
  status: (signature: string) =>
    api.get<{ status: 'pending' | 'failed' | 'confirmed'; receipt: MemeReceipt | null }>(
      `/memes/status/${encodeURIComponent(signature)}`,
    ),
};
export function units(raw: string, decimals: number): string {
  const n = BigInt(raw),
    d = 10n ** BigInt(decimals),
    fraction = (n % d).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${n / d}${fraction ? `.${fraction}` : ''}`;
}
