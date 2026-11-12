/**
 * The prediction markets for one source, read the way the Trade tab's Predict segment reads them (2026-11-13: moved
 * here from `app/(tabs)/trade.tsx` so the desktop's Predict page lists exactly the same rows).
 *
 * Three sources: XORR Markets (the keeper's hourly and daily markets on the pm-AMM, devnet preview or mainnet), every
 * live pm-AMM market, and Jupiter's events by category. A server without the keeper key answers "Setup required" for
 * XORR Markets; that failure is handed to the screen as it is, so it can say so instead of showing an empty grid.
 */
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { shellApi } from '@/shell/api';
import { eligibilityHeaders, tradeApi } from './api';
import { xorrApi } from './xorr';

export const PREDICT_CHIPS = [
  { value: 'xorr', label: 'XORR' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'sports', label: 'Sports' },
  { value: 'politics', label: 'Politics' },
  { value: 'culture', label: 'Culture' },
  { value: 'pmamm', label: 'pm-AMM' },
] as const;
export type PredictChip = (typeof PREDICT_CHIPS)[number]['value'];
export type PredictSource = 'xorr' | 'pmamm' | 'jupiter';
export type Cluster = 'devnet' | 'mainnet-beta';

export type PredictRow = {
  market: string;
  name: string;
  yes: number | null;
  no: number | null;
  tradable: boolean;
  meta: string;
  /** XORR Markets only: when it settles, and how much liquidity backs it. */
  endTs?: number;
  liquidity?: number;
  resolved?: boolean;
};

const matches = (name: string, query: string) =>
  name.toLowerCase().includes(query.trim().toLowerCase());

/** "14:05 UTC" today, "Nov 14 14:05 UTC" otherwise. */
export const endsAt = (ts: number) => {
  const d = new Date(ts * 1000);
  const hm = d.toISOString().slice(11, 16);
  return d.toDateString() === new Date().toDateString()
    ? `${hm} UTC`
    : `${d.toUTCString().slice(5, 11)} ${hm} UTC`;
};

export const sourceOf = (chip: PredictChip): PredictSource =>
  chip === 'xorr' ? 'xorr' : chip === 'pmamm' ? 'pmamm' : 'jupiter';

export function usePredictList({
  chip,
  cluster,
  search,
  accepted,
}: {
  chip: PredictChip;
  cluster: Cluster;
  search: string;
  accepted: boolean;
}) {
  const source = sourceOf(chip);
  const category = source === 'jupiter' ? chip : 'crypto';
  const compliance = useAsync(
    () => tradeApi.compliance(source === 'xorr' ? 'pmamm' : source, accepted),
    [source, accepted],
  );
  const ours = useCachedAsync(
    `predict:ours:${source}:${cluster}`,
    () => (source === 'xorr' ? xorrApi.markets(cluster) : Promise.resolve(null)),
    [],
  );
  const discoveryQuery = useDebounced(source === 'jupiter' ? search : '');
  const state = useAsync(async (): Promise<PredictRow[]> => {
    if (source === 'xorr') return [];
    if (source === 'pmamm')
      return (await shellApi.predictions()).markets.map((r) => ({
        market: r.market,
        name: r.name,
        yes: r.yesCents,
        no: r.noCents,
        tradable: r.tradable,
        meta: 'pm-AMM',
        liquidity: r.effectiveLiquidityUsdc,
      }));
    const events = await api.get<{
      data: {
        eventId: string;
        title?: string;
        markets?: {
          marketId: string;
          title?: string;
          question?: string;
          tradable?: boolean;
          pricing?: { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
        }[];
      }[];
    }>(
      `/predict/jupiter/events?category=${category}&start=0&end=10${discoveryQuery.trim() ? `&query=${encodeURIComponent(discoveryQuery.trim())}` : ''}`,
      eligibilityHeaders(accepted),
    );
    return events.data.flatMap((e) =>
      (e.markets ?? []).map((m) => ({
        market: m.marketId,
        name: m.title ?? m.question ?? e.title ?? m.marketId,
        yes: m.pricing?.buyYesPriceUsd == null ? null : m.pricing.buyYesPriceUsd * 100,
        no: m.pricing?.buyNoPriceUsd == null ? null : m.pricing.buyNoPriceUsd * 100,
        tradable: m.tradable === true,
        meta: e.title && e.title !== (m.title ?? m.question) ? e.title : 'Jupiter',
      })),
    );
  }, [source, category, accepted, discoveryQuery]);
  const rows: PredictRow[] =
    (source === 'xorr'
      ? ours.data?.markets.map((r) => ({
          market: r.market,
          name: r.name,
          yes: r.yesCents,
          no: r.noCents,
          tradable: r.tradable,
          meta: r.resolved ? 'Resolved' : `Ends ${endsAt(r.endTs)}`,
          endTs: r.endTs,
          liquidity: r.effectiveLiquidityUsdc,
          resolved: r.resolved,
        }))
      : state.data
    )?.filter((r) => matches(`${r.name} ${r.market}`, search)) ?? [];
  return {
    source,
    /** The venue a row's order goes to: XORR Markets trade on the pm-AMM. */
    venue: source === 'xorr' ? 'pmamm' : source,
    rows,
    failure: source === 'xorr' ? ours.error : state.error,
    loading: source === 'xorr' ? ours.loading : state.loading,
    reload: source === 'xorr' ? ours.reload : state.reload,
    compliance,
    ours,
    state,
  };
}
