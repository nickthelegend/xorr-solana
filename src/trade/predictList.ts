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
import { jupiterEventRows, type JupiterEvent } from './jupiterPrices';
import { xorrApi } from './xorr';

export const PREDICT_CHIPS = [
  { value: 'all', label: 'All' },
  { value: 'triad', label: 'Triad' },
  { value: 'world', label: 'World' },
  { value: 'xorr', label: 'XORR' },
  { value: 'jupiter', label: 'Jupiter' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'sports', label: 'Sports' },
  { value: 'politics', label: 'Politics' },
  { value: 'culture', label: 'Culture' },
  { value: 'pmamm', label: 'pm-AMM' },
] as const;
export type PredictChip = (typeof PREDICT_CHIPS)[number]['value'];
export type PredictSource = 'xorr' | 'pmamm' | 'jupiter' | VenueSource;
/**
 * Sources read through `GET /predict/markets` (2026-11-18): every venue at once, or Triad or World alone. Triad trades
 * through the shared ticket; World is read from its Solana accounts and trades on world.xyz only.
 */
type VenueSource = 'all' | 'triad' | 'world';
const VENUE_SOURCES: readonly PredictSource[] = ['all', 'triad', 'world'];
export const PREDICT_VENUE_LABEL: Record<string, string> = {
  pmamm: 'pm-AMM',
  triad: 'Triad',
  world: 'World',
  jupiter: 'Jupiter',
};
type VenueMarkets = {
  data: {
    venue: string;
    market: string;
    title: string | null;
    yesCents: number | null;
    noCents: number | null;
    tradable: boolean;
    endTs: number | null;
    event?: string | null;
    eventTitle?: string | null;
    eventSize?: number;
    image?: string | null;
    eventImage?: string | null;
    category?: string | null;
    volumeUsd?: number | null;
    startTs?: number | null;
    yesLabel?: string | null;
    noLabel?: string | null;
    trending?: boolean;
  }[];
  venues: { venue: string; status: 'ok' | 'blocked'; error?: string; count: number }[];
};
export type Cluster = 'devnet' | 'mainnet-beta';

export type PredictRow = {
  market: string;
  name: string;
  yes: number | null;
  no: number | null;
  tradable: boolean;
  meta: string;
  /** The venue this row trades on, where a source lists more than one. */
  venue?: string;
  /** World: read from chain, traded on world.xyz only, so there is no Yes or No to press here. */
  readOnly?: boolean;
  /** XORR Markets only: when it settles, and how much liquidity backs it. */
  endTs?: number;
  liquidity?: number;
  resolved?: boolean;
  /** The venue's event this market is one outcome of (Triad's pools), and how many open outcomes it has in all. */
  event?: string | null;
  eventTitle?: string | null;
  eventSize?: number;
  image?: string | null;
  eventImage?: string | null;
  /** One of the browse categories, where the venue labels it. */
  category?: string | null;
  volumeUsd?: number | null;
  startTs?: number | null;
  /** The venue's own names for the two sides ("Bitcoin" / "Ibovespa"); null keeps Yes / No. */
  yesLabel?: string | null;
  noLabel?: string | null;
  trending?: boolean;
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
  chip === 'xorr' || chip === 'pmamm' || chip === 'all' || chip === 'triad' || chip === 'world' ? chip : 'jupiter';

export function usePredictList({
  chip,
  cluster,
  search,
  accepted,
  category: onlyCategory,
  limit = 30,
}: {
  chip: PredictChip;
  cluster: Cluster;
  search: string;
  accepted: boolean;
  /** Keep only rows the venue labels with this category (the phone's category rail); the venue sources only. */
  category?: string | null;
  /** Events per venue for the venue sources (Triad counts whole events). */
  limit?: number;
}) {
  const source = sourceOf(chip);
  const category = source === 'jupiter' && chip !== 'jupiter' ? chip : undefined;
  const viaVenues = VENUE_SOURCES.includes(source);
  const compliance = useAsync(
    () => tradeApi.compliance(source === 'xorr' || source === 'all' ? 'pmamm' : source, accepted),
    [source, accepted],
  );
  const ours = useCachedAsync(
    `predict:ours:${source}:${cluster}`,
    () => (source === 'xorr' ? xorrApi.markets(cluster) : Promise.resolve(null)),
    [],
  );
  const venueList = useCachedAsync(
    `predict:markets:${source}:${accepted}:${limit}`,
    () =>
      viaVenues
        ? api.get<VenueMarkets>(`/predict/markets?limit=${limit}`, eligibilityHeaders(accepted))
        : Promise.resolve(null),
    [],
  );
  const venueStatus = venueList.data?.venues.find((v) => v.venue === source);
  /** Venues that answered with a refusal, for the All list to name once above its rows. */
  const blocked = source === 'all' ? (venueList.data?.venues.filter((v) => v.status === 'blocked') ?? []) : [];
  const venueFailure =
    venueList.error ??
    (venueStatus?.status === 'blocked'
      ? new Error(venueStatus.error ?? `${PREDICT_VENUE_LABEL[source] ?? source} is not answering.`)
      : source === 'all' && venueList.data && venueList.data.venues.every((v) => v.status === 'blocked')
        ? new Error('No prediction venue is answering right now.')
        : null);
  const discoveryQuery = useDebounced(source === 'jupiter' ? search : '');
  const state = useAsync(async (): Promise<PredictRow[]> => {
    if (source === 'xorr' || viaVenues) return [];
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
    const events = await api.get<{ data: JupiterEvent[] }>(
      `/predict/jupiter/events?start=0&end=10${category ? `&category=${category}` : ''}${discoveryQuery.trim() ? `&query=${encodeURIComponent(discoveryQuery.trim())}` : ''}`,
      eligibilityHeaders(accepted),
    );
    return jupiterEventRows(events.data);
  }, [source, category, accepted, discoveryQuery]);
  const venueRows: PredictRow[] | undefined = venueList.data?.data
    .filter((r) => source === 'all' || r.venue === source)
    .filter((r) => !onlyCategory || r.category === onlyCategory)
    .map((r) => ({
      market: r.market,
      name: r.title ?? r.market,
      yes: r.yesCents,
      no: r.noCents,
      tradable: r.tradable,
      venue: r.venue,
      readOnly: r.venue === 'world',
      meta:
        r.venue === 'world'
          ? 'World · trades on world.xyz'
          : `${PREDICT_VENUE_LABEL[r.venue] ?? r.venue}${r.endTs ? ` · Ends ${endsAt(r.endTs)}` : ''}`,
      ...(r.endTs ? { endTs: r.endTs } : {}),
      event: r.event ?? null,
      eventTitle: r.eventTitle ?? null,
      eventSize: r.eventSize ?? 1,
      image: r.image ?? null,
      eventImage: r.eventImage ?? null,
      category: r.category ?? null,
      volumeUsd: r.volumeUsd ?? null,
      startTs: r.startTs ?? null,
      yesLabel: r.yesLabel ?? null,
      noLabel: r.noLabel ?? null,
      trending: !!r.trending,
    }));
  const rows: PredictRow[] =
    (viaVenues
      ? venueRows
      : source === 'xorr'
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
    )?.filter((r) => matches(`${r.name} ${(r as PredictRow).eventTitle ?? ''} ${r.market}`, search)) ?? [];
  return {
    source,
    /** The venue a row's order goes to: XORR Markets trade on the pm-AMM. */
    venue: source === 'xorr' || source === 'all' ? 'pmamm' : source,
    rows,
    blocked,
    failure: viaVenues ? venueFailure : source === 'xorr' ? ours.error : state.error,
    loading: viaVenues ? venueList.loading : source === 'xorr' ? ours.loading : state.loading,
    reload: viaVenues ? venueList.reload : source === 'xorr' ? ours.reload : state.reload,
    venueList,
    compliance,
    ours,
    state,
  };
}
