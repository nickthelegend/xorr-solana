import { api } from '@/data/api';
export type XorrMarket = {
  market: string;
  name: string;
  cluster: 'devnet' | 'mainnet-beta';
  symbol: string;
  strike: string;
  endTs: number;
  periodSeconds: number;
  yesCents: number;
  noCents: number;
  tradable: boolean;
  resolved: boolean;
  effectiveLiquidityUsdc: number;
  evidencePath: string;
};
export const xorrApi = {
  stats: (cluster: 'devnet' | 'mainnet-beta') =>
    api.get<{
      cluster: string;
      source: string;
      complete: boolean;
      uniqueTraderWallets: number | null;
      swaps: number | null;
      volumeUsdc: string | null;
      creatorFeesUsdc: string | null;
      setupRequired?: string;
      observedAt: string;
    }>(`/predict/stats?cluster=${cluster}`),
  markets: (cluster: 'devnet' | 'mainnet-beta' = 'devnet') =>
    api.get<{
      markets: XorrMarket[];
      mainnetCreation: string;
      oracleNotice: string;
    }>(`/predict/ours?cluster=${cluster}&includeClosed=true`),
  evidence: (market: string, cluster: string) =>
    api.get<{
      data: {
        outcome: string;
        publishTime: number;
        price: number;
        confidence: number;
        resolveTransaction: string;
        sourceUrl: string;
      }[];
    }>(`/predict/resolutions/${encodeURIComponent(market)}?cluster=${encodeURIComponent(cluster)}`),
};
