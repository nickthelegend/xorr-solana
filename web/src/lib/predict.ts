/** Prediction markets from each source as one row shape. Pure (predict.test.ts). */
import { jupiterCents } from "./prices";
import type { JupiterEvent, PmammMarket, XorrMarket } from "./types";

export type PredictSource = "xorr" | "pmamm" | "jupiter" | "triad" | "world";
export type PredictVenueId = "pmamm" | "jupiter" | "triad" | "world";
export type PredictRow = {
  source: PredictSource;
  /** The venue an order goes to: XORR Markets trade on the pm-AMM. */
  venue: PredictVenueId;
  market: string;
  name: string;
  group: string | null;
  yes: number | null;
  no: number | null;
  tradable: boolean;
  liquidity: number | null;
  endsAt: number | null;
  resolved: boolean;
  /** Devnet markets are a preview and cannot be traded with mainnet funds. */
  devnet: boolean;
};

export function jupiterRows(events: JupiterEvent[]): PredictRow[] {
  return events.flatMap((e) =>
    (e.markets ?? []).map((m) => ({
      source: "jupiter" as const,
      venue: "jupiter" as const,
      market: m.marketId,
      name: m.title ?? m.question ?? e.title ?? m.marketId,
      group: e.title && e.title !== (m.title ?? m.question) ? e.title : null,
      yes: jupiterCents(m.pricing?.buyYesPriceUsd),
      no: jupiterCents(m.pricing?.buyNoPriceUsd),
      tradable: m.tradable === true,
      liquidity: null,
      endsAt: null,
      resolved: m.status === "resolved" || m.status === "closed",
      devnet: false,
    })),
  );
}

export function pmammRows(markets: PmammMarket[]): PredictRow[] {
  return markets.map((m) => ({
    source: "pmamm",
    venue: "pmamm",
    market: m.market,
    name: m.name,
    group: "pm-AMM",
    yes: m.yesCents,
    no: m.noCents,
    tradable: m.tradable,
    liquidity: m.effectiveLiquidityUsdc,
    endsAt: null,
    resolved: m.resolved,
    devnet: false,
  }));
}

export function xorrRows(markets: XorrMarket[]): PredictRow[] {
  return markets.map((m) => ({
    source: "xorr",
    venue: "pmamm",
    market: m.market,
    name: m.name,
    group: m.symbol ? `${m.symbol} above ${m.strike}` : null,
    yes: m.yesCents,
    no: m.noCents,
    tradable: m.tradable && m.cluster !== "devnet",
    liquidity: m.effectiveLiquidityUsdc,
    endsAt: m.endTs * 1000,
    resolved: m.resolved,
    devnet: m.cluster === "devnet",
  }));
}

export const VENUE_LABEL: Record<PredictSource, string> = {
  jupiter: "Jupiter",
  pmamm: "pm-AMM",
  triad: "Triad",
  world: "World",
  xorr: "XORR Markets",
};

/** One row of `GET /predict/markets`, the server's list across every venue. */
export type VenueMarket = {
  venue: PredictVenueId;
  market: string;
  title: string;
  yesCents: number | null;
  noCents: number | null;
  tradable: boolean;
  endTs: number | null;
};
export type VenueStatus = { venue: PredictVenueId; status: "ok" | "blocked"; error?: string; count: number };

/** `/predict/markets` rows as the grid's rows. Cents stay cents; a price the venue did not give stays null. */
export function venueRows(rows: VenueMarket[]): PredictRow[] {
  return rows.map((m) => ({
    source: m.venue,
    venue: m.venue,
    market: m.market,
    name: m.title,
    group: null,
    yes: m.yesCents == null || !Number.isFinite(m.yesCents) ? null : m.yesCents,
    no: m.noCents == null || !Number.isFinite(m.noCents) ? null : m.noCents,
    tradable: m.tradable,
    liquidity: null,
    endsAt: m.endTs == null ? null : m.endTs * 1000,
    resolved: false,
    devnet: false,
  }));
}
