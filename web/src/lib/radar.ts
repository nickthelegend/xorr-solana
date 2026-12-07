// MIT · Copyright (c) 2026 Nivesh Gajengi
/** Radar (2026-12-05): the executor's CoinGecko scan of Solana long-tail tokens (server/src/radar), typed. */
import { api } from "./api";

export type RadarVerdict = "take" | "watch" | "pass" | "avoid";
export type RadarFlag = { code: string; severe: boolean; text: string };
export type RadarSource = { plan: "public" | "demo" | "pro"; market: string; onchain: string; attribution: string; url: string };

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
  verdict: RadarVerdict;
  reasons: string[];
  flags: RadarFlag[];
  points: Record<string, number>;
  pitch: { sizeUsd: number; line: string };
};

export type RadarScan = {
  at: string;
  source: RadarSource;
  sizeUsd: number;
  solUsd: number | null;
  counts: { trending: number; trendingOnSolana: number; categoryCoins: number; candidates: number; withPools: number };
  rows: RadarRow[];
};

export type RadarPool = {
  address: string;
  name: string;
  dex: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  change1hPct: number | null;
  change24hPct: number | null;
  h1: { buys: number | null; sells: number | null; buyers: number | null; sellers: number | null };
  h24: { buys: number | null; sells: number | null; buyers: number | null; sellers: number | null };
};

export type RadarQuote =
  | { inUsdc: number; outAmount: string; outUi: number | null; priceImpactPct: number | null; route: string[]; slippageBps: number; contextSlot: number | null; at: string }
  | { error: string };

export type RadarDetail = {
  at: string;
  source: RadarSource;
  solUsd: number | null;
  row: RadarRow;
  about: { categories: string[]; homepage: string | null; twitter: string | null; sentimentUpPct: number | null; watchlists: number | null; description: string | null };
  chart: [number, number][];
  venues: { market: string; pair: string; volumeUsd: number | null; trust: string | null; spreadPct: number | null }[];
  pools: RadarPool[];
  quote: RadarQuote;
  /** Parts CoinGecko did not answer this time, in its words. */
  notes: string[];
};

/** The pitched buy built by Jupiter and simulated on Solana mainnet as a public wallet; nothing signed or sent. */
export type RadarSimulation = {
  ok: boolean;
  error: string | null;
  slot: number;
  unitsConsumed: number | null;
  programs: string[];
  wallet: string;
  inUsdc: number;
  outAmount: string;
  route: string[];
  txSha256: string;
  logsTail: string[];
  rpc: string;
  at: string;
};

export type RadarToolCall = { name: string; input: Record<string, unknown>; ok: boolean; summary: string };
export type RadarAnswer = { answer: string; toolCalls: RadarToolCall[]; model: string };

const enc = encodeURIComponent;

export const radar = {
  scan: (sizeUsd: number) => api.get<RadarScan>(`/market/radar?size=${sizeUsd}&limit=20`),
  token: (mint: string, sizeUsd: number) => api.get<RadarDetail>(`/market/radar/${enc(mint)}?size=${sizeUsd}`),
  simulate: (mint: string, sizeUsd: number) => api.post<RadarSimulation>(`/market/radar/${enc(mint)}/simulate`, { size: sizeUsd }),
  ask: (question: string, history: { role: "user" | "assistant"; text: string }[]) =>
    api.post<RadarAnswer>("/market/radar/ask", { question, history }),
};

export const VERDICT_LABEL: Record<RadarVerdict, string> = { take: "Take", watch: "Watch", pass: "Pass", avoid: "Avoid" };
export const VERDICT_TONE: Record<RadarVerdict, "up" | "ink" | "mute" | "down"> = { take: "up", watch: "ink", pass: "mute", avoid: "down" };

/** The XORR ticket is priced in SOL: a dollar pitch as SOL, three decimals, or null when SOL's price is unknown. */
export function pitchInSol(usd: number, solUsd: number | null): string | null {
  if (!solUsd || solUsd <= 0) return null;
  return (usd / solUsd).toFixed(3);
}

/** Thin a long price series to about `n` points for a sparkline. */
export function thin(points: [number, number][], n = 120): number[] {
  if (points.length <= n) return points.map((p) => p[1]);
  return Array.from({ length: n }, (_, i) => points[Math.round((i * (points.length - 1)) / (n - 1))]![1]);
}
