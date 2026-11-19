/** What `/api/live` answers: each number read from the XORR executor, or the reason it could not be. */
export type LiveNumber = { ok: true; value: number } | { ok: false; reason: string };

export type LiveSummary = {
  /** When this site read the executor (ISO). */
  readAt: string;
  /** Which network the executor's market reads are for, as it reports it. */
  cluster: string | null;
  perpsMarkets: LiveNumber;
  perpsVenues: LiveNumber;
  stocks: LiveNumber;
  predictVenues: LiveNumber;
  strategies: LiveNumber;
};

/** One listing from `GET /market/strategies` (server/src/strategy-market), trimmed to what the site shows. */
export type StrategyListing = {
  id: string;
  title: string;
  about: string;
  instrument: { kind: string; label: string };
  timeframe: string;
  side: "long" | "short";
  sealed: boolean;
  price: { kind: "monthly"; usdc: number } | { kind: "performance"; pctOfProfit: number };
  author: { wallet: string; agent: boolean };
  commitment: string | null;
  firstListedAt: string | null;
  subscribers: number;
  backtest: { metrics: { totalReturnPct: number; sharpe: number; maxDrawdownPct: number; trades: number }; source: string } | null;
  luck: { verdict: "robust" | "fragile" | "likely luck"; deflatedSharpe: number; variantsTried: number; oosReturn: number; why: string } | null;
  forward: { daysLive: number; returnPct: number; closedTrades: number; maxDrawdownPct: number } | null;
};

export type StrategiesAnswer = { readAt: string; total: number; strategies: StrategyListing[] } | { error: string };

/** `GET /market/strategies/:id/verify`, trimmed. */
export type VerifyAnswer =
  | {
      ok: boolean;
      anchorState: "none" | "verified" | "unfindable" | "mismatch";
      verdict: string;
      cluster: string | null;
      chain: { ok: boolean; length: number; head: string };
      anchors: { seq: number; status: string; signature: string; slot: number | null; explorerUrl: string | null }[];
      readAt: string;
    }
  | { error: string };

/** One price on the ticker: a perps market's mark across its venues, or a tokenized stock's pool price. */
export type Ticker = { symbol: string; kind: "perp" | "stock"; price: number; changePct: number | null; venues: number | null };
export type TickersAnswer = { readAt: string; tickers: Ticker[] } | { error: string };
