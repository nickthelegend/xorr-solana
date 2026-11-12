/** Jupiter prediction markets as the app shows them: the events list rows and one market's snapshot. */
import type { Snapshot } from './assetData';
import type { Kind } from './model';
import type { PredictRow } from './predictList';

export type JupiterPricing = { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
export type JupiterMarket = {
  marketId: string;
  title?: string;
  question?: string;
  status?: string;
  tradable?: boolean;
  pricing?: JupiterPricing;
};
export type JupiterEvent = { eventId: string; title?: string; markets?: JupiterMarket[] };

/** One USD in Jupiter's price units. */
export const MICRO_USD = 1_000_000;

/**
 * A Jupiter prediction price in cents.
 *
 * Jupiter quotes `buyYesPriceUsd` and the rest in micro-USD ("850000 is $0.85", developers.jup.ag/docs/prediction),
 * and the server passes them through as they came; its own `prices()` divides by 10,000 the same way. Until 2026-11-13
 * the app multiplied them by 100 as if they were USD, so a 65¢ Yes showed as 65,000,000¢. A contract pays at most $1,
 * so anything outside 0–1 USD is not a price this app can show: it is treated as missing rather than displayed wrong.
 */
export function jupiterCents(micro: number | null | undefined): number | null {
  if (micro == null || !Number.isFinite(micro) || micro < 0 || micro > MICRO_USD) return null;
  return micro / 10_000;
}

/** The same price in USD, for the asset page's headline price. */
export function jupiterUsd(micro: number | null | undefined): number | null {
  const cents = jupiterCents(micro);
  return cents == null ? null : cents / 100;
}

export function jupiterEventRows(events: JupiterEvent[]): PredictRow[] {
  return events.flatMap((e) =>
    (e.markets ?? []).map((m) => ({
      market: m.marketId,
      name: m.title ?? m.question ?? e.title ?? m.marketId,
      yes: jupiterCents(m.pricing?.buyYesPriceUsd),
      no: jupiterCents(m.pricing?.buyNoPriceUsd),
      tradable: m.tradable === true,
      meta: e.title && e.title !== (m.title ?? m.question) ? e.title : 'Jupiter',
    })),
  );
}

export function jupiterMarketSnapshot(r: JupiterMarket & { status: string }, kind: Kind, market: string, venue: string): Snapshot {
  const yes = r.pricing?.buyYesPriceUsd,
    no = r.pricing?.buyNoPriceUsd;
  return {
    asset: { kind, market, name: r.title ?? r.question ?? r.marketId, venue },
    price: jupiterUsd(yes),
    yes: jupiterCents(yes),
    no: jupiterCents(no),
    stat: r.status,
    tradable: r.tradable === true,
  };
}
