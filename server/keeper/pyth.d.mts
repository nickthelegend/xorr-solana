export const FEEDS: Readonly<Record<string, string>>;
export const HERMES: string;
export type Price = {
  symbol: string;
  feedId: string;
  rawPrice: string;
  rawConfidence: string;
  exponent: number;
  price: number;
  confidence: number;
  publishTime: number;
  hermes: unknown;
};
export function feedInfo(
  symbol: string,
): Promise<{
  id: string;
  attributes: { symbol: string };
  market_hours?: { is_open: boolean; next_close: number };
}>;
export function fetchPrice(
  symbol: string,
  time?: number | 'latest',
): Promise<Price & { sourceUrl: string; retrievedAt: string }>;
export function parseHermes(response: unknown, symbol: string, time?: number | 'latest'): Price;
