-- Closed beta (2026-11-12): invite codes, who got in with which one, and what testers tell us.
--
-- Off unless XORR_BETA_GATE=1. With the gate off these tables are only written by the ops routes and by members who
-- choose to redeem a code; nothing reads them on the request path.

CREATE TABLE IF NOT EXISTS beta_invites (
  -- Ten characters from an alphabet with no 0/O/1/I/L, stored without the dash the app shows.
  code        TEXT        PRIMARY KEY CHECK (code ~ '^[A-HJKMNP-Z2-9]{10}$'),
  -- 'operator' for a code minted by ops, otherwise the member's user id: their personal invite codes.
  created_by  TEXT        NOT NULL,
  label       TEXT        NOT NULL DEFAULT '' CHECK (char_length(label) <= 80),
  max_uses    INTEGER     NOT NULL DEFAULT 1 CHECK (max_uses BETWEEN 1 AND 100000),
  uses        INTEGER     NOT NULL DEFAULT 0 CHECK (uses >= 0),
  expires_at  TIMESTAMPTZ,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- The redeem route's conditional UPDATE keeps this true; the constraint is what makes a bug there loud.
  CHECK (uses <= max_uses)
);
CREATE INDEX IF NOT EXISTS beta_invites_created_by_idx ON beta_invites (created_by);
CREATE INDEX IF NOT EXISTS beta_invites_label_idx ON beta_invites (label);

CREATE TABLE IF NOT EXISTS beta_members (
  user_id    TEXT        PRIMARY KEY,
  -- The wallet on the account when they joined. Null when the account had none yet: a new sign-up redeems before
  -- its wallet is registered.
  wallet     TEXT,
  code       TEXT        NOT NULL REFERENCES beta_invites (code),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS beta_members_code_idx ON beta_members (code);

CREATE TABLE IF NOT EXISTS feedback (
  id           BIGSERIAL   PRIMARY KEY,
  user_id      TEXT        NOT NULL,
  wallet       TEXT,
  kind         TEXT        NOT NULL CHECK (kind IN ('bug', 'idea', 'other')),
  text         TEXT        NOT NULL CHECK (char_length(text) BETWEEN 1 AND 2000),
  screen       TEXT        CHECK (screen IS NULL OR char_length(screen) <= 200),
  app_version  TEXT        CHECK (app_version IS NULL OR char_length(app_version) <= 64),
  platform     TEXT        CHECK (platform IS NULL OR char_length(platform) <= 32),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS feedback_created_idx ON feedback (created_at DESC, id DESC);
