/** Prediction markets from each source as one row shape. Pure (predict.test.ts). */
import { jupiterCents } from "./prices";
import type { JupiterEvent, PmammMarket, XorrMarket } from "./types";

export type PredictSource = "xorr" | "pmamm" | "jupiter";
export type PredictRow = {
  source: PredictSource;
  /** The venue an order goes to: XORR Markets trade on the pm-AMM. */
  venue: "pmamm" | "jupiter";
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
