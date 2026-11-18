-- XORR Strategy Market (2026-11-18): strategies people and agents make, prove on a sealed forward record, sell and hire.
-- Idempotent: every statement can run twice.

-- A strategy: its rules (sealed: returned to nobody but the author unless it is listed unsealed), where it came from,
-- its latest backtest, and, once listed, the forward runner's state.
CREATE TABLE IF NOT EXISTS market_strategies (
  id               TEXT PRIMARY KEY,
  chain            TEXT NOT NULL DEFAULT current_setting('xorr.chain_key'),
  author_user_id   TEXT NOT NULL,
  -- The agent that made it, when an agent did. Null for a person's own.
  author_agent_id  TEXT REFERENCES agents(id) ON DELETE SET NULL,
  title            TEXT NOT NULL,
  about            TEXT,
  rules            JSONB NOT NULL,
  rules_hash       TEXT NOT NULL,
  summary          TEXT NOT NULL,
  prompt           TEXT,
  instrument_kind  TEXT NOT NULL CHECK (instrument_kind IN ('xstock','perp','sol')),
  instrument       TEXT NOT NULL,
  timeframe        TEXT NOT NULL CHECK (timeframe IN ('1h','4h','1d')),
  lineage_id       TEXT NOT NULL,
  parent_id        TEXT REFERENCES market_strategies(id) ON DELETE SET NULL,
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','listed','unlisted')),
  sealed           BOOLEAN NOT NULL DEFAULT true,
  price            JSONB,
  -- The salted commitment a listing publishes, and its salt (never returned by any route).
  commitment       TEXT,
  salt             TEXT,
  backtest         JSONB,
  backtest_rules_hash TEXT,
  backtested_at    TIMESTAMPTZ,
  -- First listing ever: rules cannot change after it, and the forward record counts days from it.
  first_listed_at  TIMESTAMPTZ,
  listed_at        TIMESTAMPTZ,
  unlisted_at      TIMESTAMPTZ,
  forward_state    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_strategies_status_idx ON market_strategies (chain, status);
CREATE INDEX IF NOT EXISTS market_strategies_author_idx ON market_strategies (author_user_id, instrument, timeframe);
CREATE INDEX IF NOT EXISTS market_strategies_lineage_idx ON market_strategies (lineage_id);

-- Every rule set an author produced through compose or backtest: the count the deflated Sharpe deflates by.
CREATE TABLE IF NOT EXISTS strategy_variants (
  id               BIGSERIAL PRIMARY KEY,
  author_user_id   TEXT NOT NULL,
  lineage_id       TEXT NOT NULL,
  strategy_id      TEXT REFERENCES market_strategies(id) ON DELETE SET NULL,
  instrument       TEXT NOT NULL,
  timeframe        TEXT NOT NULL,
  rules_hash       TEXT NOT NULL,
  source           TEXT NOT NULL CHECK (source IN ('compose','backtest','fork')),
  -- Per-period Sharpe and sample length, when the variant was backtested.
  sharpe           DOUBLE PRECISION,
  periods          INTEGER,
  at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strategy_variants_author_idx ON strategy_variants (author_user_id, instrument, timeframe);
CREATE INDEX IF NOT EXISTS strategy_variants_lineage_idx ON strategy_variants (lineage_id);

-- The forward record: hash-chained, append-only. Each row's hash commits to its body and the previous row's hash.
CREATE TABLE IF NOT EXISTS strategy_signals (
  strategy_id  TEXT NOT NULL REFERENCES market_strategies(id),
  seq          INTEGER NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('listed','entry','exit','unlisted')),
  at           TIMESTAMPTZ NOT NULL,
  body         JSONB NOT NULL,
  prev_hash    TEXT NOT NULL,
  hash         TEXT NOT NULL,
  PRIMARY KEY (strategy_id, seq)
);

-- Never updated. Deleted only by a maintenance session that sets xorr.allow_signal_delete = 'on' (the live tests clean
-- up their own rows this way); a deletion of an anchored row is still caught by the verifier against the chain.
CREATE OR REPLACE FUNCTION strategy_signals_append_only() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('xorr.allow_signal_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'strategy_signals is append-only (attempted %)', TG_OP;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS strategy_signals_no_update ON strategy_signals;
CREATE TRIGGER strategy_signals_no_update BEFORE UPDATE OR DELETE ON strategy_signals
  FOR EACH ROW EXECUTE FUNCTION strategy_signals_append_only();

-- Each time a chain head was published on Solana: the memo transaction that holds it.
CREATE TABLE IF NOT EXISTS strategy_anchors (
  id           BIGSERIAL PRIMARY KEY,
  strategy_id  TEXT NOT NULL REFERENCES market_strategies(id) ON DELETE CASCADE,
  seq          INTEGER NOT NULL,
  head         TEXT NOT NULL,
  memo         TEXT NOT NULL,
  signature    TEXT NOT NULL UNIQUE,
  cluster      TEXT NOT NULL,
  signer       TEXT NOT NULL,
  slot         BIGINT,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strategy_anchors_strategy_idx ON strategy_anchors (strategy_id, seq DESC);

-- A person, or one of their agents, following a listing with a budget and limits.
CREATE TABLE IF NOT EXISTS strategy_subscriptions (
  id                   TEXT PRIMARY KEY,
  strategy_id          TEXT NOT NULL REFERENCES market_strategies(id) ON DELETE CASCADE,
  subscriber_user_id   TEXT NOT NULL,
  subscriber_wallet_id TEXT NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  agent_id             TEXT REFERENCES agents(id) ON DELETE CASCADE,
  budget_usdc          NUMERIC(18,2) NOT NULL,
  limits               JSONB NOT NULL DEFAULT '{}'::jsonb,
  auto_execute         BOOLEAN NOT NULL DEFAULT false,
  price                JSONB NOT NULL,
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  -- Paper P&L of the signals delivered, sized by this budget: what a performance fee is charged on.
  paper_pnl_usdc       NUMERIC(18,6) NOT NULL DEFAULT 0,
  high_water_usdc      NUMERIC(18,6) NOT NULL DEFAULT 0,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at         TIMESTAMPTZ,
  cancel_reason        TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS strategy_subscriptions_one_active
  ON strategy_subscriptions (strategy_id, subscriber_wallet_id, COALESCE(agent_id, '')) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS strategy_subscriptions_wallet_idx ON strategy_subscriptions (subscriber_wallet_id, status);

-- What each signal did for each subscriber: a proposal, an executed order, or why nothing.
CREATE TABLE IF NOT EXISTS strategy_deliveries (
  subscription_id  TEXT NOT NULL REFERENCES strategy_subscriptions(id) ON DELETE CASCADE,
  strategy_id      TEXT NOT NULL,
  seq              INTEGER NOT NULL,
  outcome          TEXT NOT NULL CHECK (outcome IN ('proposed','executed','ticket','noted','refused')),
  proposal_id      TEXT,
  detail           TEXT NOT NULL,
  -- The size this subscriber's budget and limits gave the signal, and, once filled, what the chain says was filled.
  usd              NUMERIC(18,6),
  filled_units     NUMERIC(30,12),
  signature        TEXT,
  -- Paper P&L of an exit for this subscriber's size, with the strategy's costs.
  pnl_usdc         NUMERIC(18,6),
  at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (subscription_id, seq)
);

-- Fees owed by a subscriber to a creator. Accrued here; settlement is a separate, wallet-signed USDC transfer.
CREATE TABLE IF NOT EXISTS strategy_fees (
  id                   TEXT PRIMARY KEY,
  subscription_id      TEXT NOT NULL REFERENCES strategy_subscriptions(id) ON DELETE CASCADE,
  strategy_id          TEXT NOT NULL REFERENCES market_strategies(id) ON DELETE CASCADE,
  subscriber_wallet_id TEXT NOT NULL,
  creator_user_id      TEXT NOT NULL,
  kind                 TEXT NOT NULL CHECK (kind IN ('monthly','performance')),
  period               TEXT NOT NULL,
  usdc                 NUMERIC(18,6) NOT NULL CHECK (usdc >= 0),
  basis                JSONB NOT NULL DEFAULT '{}'::jsonb,
  status               TEXT NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued','settled')),
  settled_signature    TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, period)
);
CREATE INDEX IF NOT EXISTS strategy_fees_creator_idx ON strategy_fees (creator_user_id, status);
CREATE INDEX IF NOT EXISTS strategy_fees_subscriber_idx ON strategy_fees (subscriber_wallet_id, status);

-- An agent's budget for hiring other strategies, and what it looks for.
CREATE TABLE IF NOT EXISTS agent_signal_budgets (
  agent_id          TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
  wallet_id         TEXT NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  enabled           BOOLEAN NOT NULL DEFAULT true,
  monthly_usdc      NUMERIC(18,2) NOT NULL,
  per_strategy_usdc NUMERIC(18,2) NOT NULL,
  max_subscriptions INTEGER NOT NULL DEFAULT 3,
  auto_execute      BOOLEAN NOT NULL DEFAULT false,
  criteria          JSONB NOT NULL DEFAULT '{}'::jsonb,
  limits            JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_swept_at     TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
