-- Per-agent history (2026-11-14). The leaderboard computes each agent's 30-day record from the wallet's real fills when
-- it is asked, and kept nothing, so the arena could show where an agent stands but never how it got there. The
-- scheduler's leader now writes each agent's record here every 15 minutes for every wallet with an agent hired or on
-- the board: its 30-day P&L, trades and win rate exactly as `/agents/leaderboard` reports them, and the USDC in the
-- agent's own wallet when it has one (null when it has none or the chain could not be read; never a guess).
CREATE TABLE IF NOT EXISTS agent_snapshots (
  id           BIGSERIAL PRIMARY KEY,
  wallet_id    TEXT NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  chain        TEXT NOT NULL DEFAULT current_setting('xorr.chain_key'),
  agent        TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  pnl_usd      NUMERIC(18,2) NOT NULL,
  trades       INTEGER NOT NULL,
  win_pct      INTEGER NOT NULL,
  wallet_usdc  NUMERIC(18,6)
);
CREATE INDEX IF NOT EXISTS agent_snapshots_wallet_agent_at_idx ON agent_snapshots (wallet_id, chain, agent, at);
