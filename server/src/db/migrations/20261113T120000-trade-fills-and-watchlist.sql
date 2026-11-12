-- Trade history (2026-11-13): one row per order the app sent and the chain confirmed, written by POST /trade/send.
-- Keyed by the transaction signature, so a retried send can never book the same fill twice. The executed price and the
-- network fee are read back from the confirmed transaction itself; a row whose transaction could not be read keeps them
-- null rather than a guess.
CREATE TABLE IF NOT EXISTS trade_fills (
  signature            TEXT PRIMARY KEY,
  wallet               TEXT NOT NULL,
  kind                 TEXT NOT NULL CHECK (kind IN ('stocks', 'memes', 'perps', 'predict')),
  market               TEXT NOT NULL,
  venue                TEXT NOT NULL,
  side                 TEXT NOT NULL,
  amount               TEXT NOT NULL,
  amount_unit          TEXT NOT NULL,
  leverage             NUMERIC,
  price                NUMERIC,
  price_unit           TEXT,
  units                NUMERIC,
  notional             NUMERIC,
  notional_unit        TEXT,
  xorr_fee_bps         INTEGER NOT NULL DEFAULT 0,
  xorr_fee_display     TEXT,
  network_fee_lamports BIGINT,
  slot                 BIGINT NOT NULL,
  landed_at            TIMESTAMPTZ NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_fills_wallet_idx ON trade_fills (wallet, landed_at DESC);

-- The watchlist (2026-11-13): the markets a person starred, in their order, on every device they sign in on. Any market
-- kind, so a meme's mint fits where the old symbol-only `watchlist_order` (12 characters) could not.
CREATE TABLE IF NOT EXISTS watchlist_items (
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('stocks', 'memes', 'perps')),
  market     TEXT NOT NULL,
  venue      TEXT NOT NULL,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, market)
);
CREATE INDEX IF NOT EXISTS watchlist_items_order_idx ON watchlist_items (user_id, position);
