-- Meme pool price series (2026-11-14): the 5-minute closes of each GeckoTerminal pool the app shows, for the sparklines
-- on Discover and Trenches. GeckoTerminal's keyless API allows about ten calls a minute per IP and answers one pool per
-- OHLCV call, so the scheduler's leader fetches them within a spare budget and keeps them here, where every API copy
-- and every viewer reads the same rows: many viewers cost one upstream call per pool per refresh.
--
-- `requested_at` is the queue: a route that is asked for a pool it has no fresh series for marks it, and the sweep
-- fetches the most recently asked first. `closes` is `[[unix seconds, close usd], ...]`, oldest first, exactly as
-- GeckoTerminal answered (its newest-first list reversed); null until the first fetch succeeds.
CREATE TABLE IF NOT EXISTS meme_pool_series (
  pool          TEXT PRIMARY KEY,
  closes        JSONB,
  fetched_at    TIMESTAMPTZ,
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error    TEXT,
  failed_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS meme_pool_series_requested_idx ON meme_pool_series (requested_at DESC);
