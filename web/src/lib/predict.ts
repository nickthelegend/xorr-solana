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
  /** The event this market is one outcome of (Triad pools), with its title and its open outcomes in all. */
  event?: string | null;
  eventTitle?: string | null;
  eventSize?: number | null;
  category?: string | null;
  /** Lifetime volume in USD, where the venue reports it. */
  volume?: number | null;
  image?: string | null;
  trending?: boolean;
  startsAt?: number | null;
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
    event: m.event ?? null,
    eventTitle: m.eventTitle ?? null,
    eventSize: m.eventSize ?? null,
    category: m.category ?? null,
    volume: m.volumeUsd != null && Number.isFinite(m.volumeUsd) ? m.volumeUsd : null,
    image: m.image ?? m.eventImage ?? null,
    trending: m.trending === true,
    startsAt: m.startTs == null ? null : m.startTs * 1000,
  }));
}

/** One card on the Predict grid: a lone Yes/No market, or an event with its outcomes (the way Polymarket lists them). */
export type PredictCard =
  | { kind: "single"; key: string; row: PredictRow }
  | {
      kind: "event";
      key: string;
      source: PredictSource;
      event: string;
      title: string;
      /** Every open outcome the event has, including any this page did not carry. */
      size: number;
      /** The outcomes this page carries, the likeliest first. */
      outcomes: PredictRow[];
      volume: number | null;
      endsAt: number | null;
      category: string | null;
      trending: boolean;
      startsAt: number | null;
    };

/**
 * Rows into cards: rows that share a venue event (and whose event has more than one outcome) become one event card,
 * in the order the server ranked them; every other row stays a single Yes/No card. Volume is the sum the venue
 * reported over the outcomes carried, null when it reported none.
 */
export function groupCards(rows: PredictRow[]): PredictCard[] {
  const cards: PredictCard[] = [];
  const events = new Map<string, Extract<PredictCard, { kind: "event" }>>();
  for (const r of rows) {
    const grouped = r.event != null && (r.eventSize ?? 0) > 1;
    if (!grouped) {
      cards.push({ kind: "single", key: `${r.source}:${r.market}`, row: r });
      continue;
    }
    const key = `${r.source}:event:${r.event}`;
    let c = events.get(key);
    if (!c) {
      c = {
        kind: "event",
        key,
        source: r.source,
        event: r.event!,
        title: r.eventTitle ?? r.group ?? r.name,
        size: r.eventSize ?? 0,
        outcomes: [],
        volume: null,
        endsAt: r.endsAt,
        category: r.category ?? null,
        trending: false,
        startsAt: r.startsAt ?? null,
      };
      events.set(key, c);
      cards.push(c);
    }
    c.outcomes.push(r);
    if (r.volume != null) c.volume = (c.volume ?? 0) + r.volume;
    if (r.endsAt != null && (c.endsAt == null || r.endsAt < c.endsAt)) c.endsAt = r.endsAt;
    if (r.trending) c.trending = true;
    if (!c.category && r.category) c.category = r.category;
  }
  for (const c of events.values()) {
    c.outcomes.sort((a, b) => (b.yes ?? -1) - (a.yes ?? -1));
    c.size = Math.max(c.size, c.outcomes.length);
  }
  // An "event" that ended up carrying a single outcome reads as that market.
  return cards.map((c) => (c.kind === "event" && c.outcomes.length === 1 && c.size <= 1 ? { kind: "single", key: c.key, row: c.outcomes[0]! } : c));
}

/** The figures a card sorts and filters by, whichever kind it is. */
export function cardFacts(c: PredictCard) {
  if (c.kind === "single")
    return {
      title: c.row.name,
      source: c.row.source,
      volume: c.row.volume ?? null,
      endsAt: c.row.endsAt,
      category: c.row.category ?? null,
      trending: c.row.trending === true,
      startsAt: c.row.startsAt ?? null,
      text: `${c.row.name} ${c.row.group ?? ""}`,
    };
  return {
    title: c.title,
    source: c.source,
    volume: c.volume,
    endsAt: c.endsAt,
    category: c.category,
    trending: c.trending,
    startsAt: c.startsAt,
    text: `${c.title} ${c.outcomes.map((o) => o.name).join(" ")}`,
  };
}
