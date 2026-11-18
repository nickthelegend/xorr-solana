/** Read-only shell adapters. Execution stays in the existing wallet-signed screens. */
import { api } from '@/data/api';
export type PerpMarket = {
  market: string;
  name?: string;
  markPrice: number | null;
  maxLeverage: number;
};
export type PredictionMarket = {
  market: string;
  name: string;
  yesCents: number;
  noCents: number;
  tradable: boolean;
  resolved: boolean;
  effectiveLiquidityUsdc: number;
};
export type PerpPosition = { market: string; side: string; unrealizedPnlUsd: number | null };
export type PredictionPosition = PredictionMarket & {
  yesRaw: string;
  noRaw: string;
  claimableUsdcRaw: string;
};
export const shellApi = {
  perpVenues: () => api.get<{ venues: { id: string; label: string }[] }>('/perps/venues'),
  allPerps: () =>
    api.get<{
      rows: { row: PerpMarket; venues: string[]; change24hPct?: number | null }[];
      errors: { venue: string; error: string }[];
    }>('/perps/markets'),
  perps: (venue: string) =>
    api.get<{ markets: PerpMarket[] }>(`/perps/${encodeURIComponent(venue)}/markets`),
  predictions: () => api.get<{ markets: PredictionMarket[] }>('/predict/pmamm/markets'),
  perpPositions: (venue: string, owner: string) =>
    api.get<{ positions: PerpPosition[] }>(
      `/perps/${venue}/positions?owner=${encodeURIComponent(owner)}`,
    ),
  predictionPositions: (owner: string) =>
    api.get<{ data: PredictionPosition[] }>(
      `/predict/pmamm/positions?owner=${encodeURIComponent(owner)}`,
    ),
};
