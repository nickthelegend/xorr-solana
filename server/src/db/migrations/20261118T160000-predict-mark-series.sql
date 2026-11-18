-- Prediction market chance history (2026-11-18): Triad's mark after each fill, read from Solana, for the market page's
-- chance chart.
--
-- Triad publishes no price history (its app draws no chance chart), but every market order its program fills logs the
-- market's new mark (`MarketOrderEvent`, or `PriceEvent` on older versions). The public RPC allows about one
-- transaction read a second, so the scheduler's leader reads a sample of each wanted market's transactions a few at a
-- time and keeps the marks here, where every API copy and every viewer reads the same rows. History does not change, so
-- a market is read once, then only its new transactions.
--
-- `marks` is `[[unix seconds, yes cents], ...]`, oldest first. `queue` is the signatures this pass still has to read,
-- so a pass survives a restart; null when the pass is done. `requested_at` is the wanted queue, as in meme_pool_series.
CREATE TABLE IF NOT EXISTS predict_mark_series (
  venue          TEXT NOT NULL,
  market         TEXT NOT NULL,
  marks          JSONB NOT NULL DEFAULT '[]'::jsonb,
  queue          JSONB,
  newest_sig     TEXT,
  examined       INTEGER NOT NULL DEFAULT 0,
  backfilled_at  TIMESTAMPTZ,
  refreshed_at   TIMESTAMPTZ,
  requested_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error     TEXT,
  failed_at      TIMESTAMPTZ,
  PRIMARY KEY (venue, market)
);
CREATE INDEX IF NOT EXISTS predict_mark_series_requested_idx ON predict_mark_series (requested_at DESC);
