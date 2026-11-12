/** Public chain proof transport: no token getter, auth SDK or keeper signer. */
import { API_BASE } from '@/data/apiBase';
import type { ChainStats } from '../../server/keeper/stats.mjs';
export type StatsCluster = 'mainnet-beta' | 'devnet';
export type PublicStats = ChainStats & {
  creator: string;
  program: string;
  collateralMint: string;
  commitment: 'confirmed';
  scope: string;
  mainnetCreation: string;
};
export function isPublicStatsPage(path: string): boolean {
  return ['/stats', '/predict/stats'].includes(path.replace(/\/$/, ''));
}
export function statsCluster(value: unknown): StatsCluster {
  return value === 'devnet' ? 'devnet' : 'mainnet-beta';
}
export const statsPath = (cluster: StatsCluster) => `/predict/stats?cluster=${cluster}`;
export const statsUrl = (cluster: StatsCluster) => `${API_BASE}${statsPath(cluster)}`;
export function explorerUrl(kind: 'address' | 'tx', address: string, cluster: StatsCluster) {
  return `https://explorer.solana.com/${kind}/${encodeURIComponent(address)}${cluster === 'devnet' ? '?cluster=devnet' : ''}`;
}
/** Preserve all six collateral decimals without converting monetary totals to floating point. */
export function collateralAmount(amount: string | null): string {
  if (amount === null) return 'Unavailable';
  if (!/^\d+\.\d{6}$/.test(amount)) return 'Unavailable';
  const [whole, fraction] = amount.split('.');
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}
export async function readPublicStats(
  cluster: StatsCluster,
  signal: AbortSignal,
): Promise<PublicStats> {
  const response = await fetch(statsUrl(cluster), { signal, credentials: 'omit' });
  const body = await response.json();
  if (!response.ok) {
    // Server errors are deliberately curated; never surface arbitrary transport URLs or config.
    if (body?.status === 'blocked' && typeof body.error === 'string') throw new Error(body.error);
    throw new Error(`Chain stats unavailable (HTTP ${response.status}). Try refreshing.`);
  }
  if (
    body.cluster !== cluster ||
    typeof body.complete !== 'boolean' ||
    !Array.isArray(body.perMarket) ||
    !Array.isArray(body.history?.sampleSignatures) ||
    typeof body.creator !== 'string' ||
    typeof body.program !== 'string' ||
    typeof body.collateralMint !== 'string' ||
    typeof body.scope !== 'string' ||
    !Number.isFinite(Date.parse(body.observedAt))
  ) {
    throw new Error('Chain stats response is incompatible. Update the executor and refresh.');
  }
  return body as PublicStats;
}
