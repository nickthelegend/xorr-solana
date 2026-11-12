-- XORR Crew (2026-11-12): an off-chain social layer over each member's own wallet.
--
-- A crew is a chat with a role list. Callers post trade calls, everyone chats, and a member who copies a call records
-- the signature of a trade they already sent from their own wallet through /trade. The server never signs or moves
-- anything for a crew: these tables hold words and receipts, not money.

CREATE TABLE IF NOT EXISTS crews (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  handle         TEXT        NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,20}$'),
  name           TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32),
  about          TEXT        NOT NULL DEFAULT '' CHECK (char_length(about) <= 140),
  privacy        TEXT        NOT NULL CHECK (privacy IN ('public', 'invite')),
  owner_user_id  TEXT        NOT NULL,
  -- Only an invite-only crew has a code, and it always has one.
  invite_code    TEXT        CHECK (invite_code IS NULL OR invite_code ~ '^[a-z0-9]{10}$'),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((privacy = 'invite') = (invite_code IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS crews_privacy_idx ON crews (privacy);

CREATE TABLE IF NOT EXISTS crew_members (
  crew_id    UUID        NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
  user_id    TEXT        NOT NULL,
  wallet     TEXT        NOT NULL,
  role       TEXT        NOT NULL CHECK (role IN ('owner', 'caller', 'member')),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, user_id)
);
CREATE INDEX IF NOT EXISTS crew_members_user_idx ON crew_members (user_id);
-- One owner per crew, held by the database rather than by every route remembering to check.
CREATE UNIQUE INDEX IF NOT EXISTS crew_members_one_owner ON crew_members (crew_id) WHERE role = 'owner';

CREATE TABLE IF NOT EXISTS crew_messages (
  id              BIGSERIAL   PRIMARY KEY,
  crew_id         UUID        NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
  author_user_id  TEXT        NOT NULL,
  author_wallet   TEXT        NOT NULL,
  kind            TEXT        NOT NULL CHECK (kind IN ('text', 'call', 'system')),
  text            TEXT        NOT NULL DEFAULT '' CHECK (char_length(text) <= 500),
  call            JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'call') = (call IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS crew_messages_crew_idx ON crew_messages (crew_id, id);
CREATE INDEX IF NOT EXISTS crew_messages_calls_idx ON crew_messages (author_user_id) WHERE kind = 'call';

CREATE TABLE IF NOT EXISTS crew_copies (
  message_id  BIGINT        NOT NULL REFERENCES crew_messages (id) ON DELETE CASCADE,
  user_id     TEXT          NOT NULL,
  wallet      TEXT          NOT NULL,
  -- One trade is one copy: the same signature cannot be claimed against two calls.
  signature   TEXT          NOT NULL UNIQUE,
  size_usd    NUMERIC(20,2) NOT NULL CHECK (size_usd > 0),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);
