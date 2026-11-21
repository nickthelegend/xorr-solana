-- Clubs (2026-11-21): stickers, reactions, agents and presence in a crew room, and stickers, reactions and replies in a
-- direct conversation.
--
-- A sticker is a message whose text is the sticker's id (`perps/01`, `pack/slot`); the art ships with the app, so the
-- server stores the name and never an image. A reaction is one person's emoji on one message; the same person may put
-- up to three different ones on a message, never the same one twice. `reactions_seq` on a message takes the next value
-- of one sequence whenever its reactions change, so a held read can hand back the messages whose reactions moved since
-- the number the reader last saw (deletes included, which a reactions table alone cannot show).

ALTER TABLE crew_messages DROP CONSTRAINT IF EXISTS crew_messages_kind_check;
ALTER TABLE crew_messages ADD CONSTRAINT crew_messages_kind_check CHECK (kind IN ('text', 'call', 'system', 'sticker'));

-- A message an agent posted in a club (its owner's agent, posting under the owner's membership). Null for people.
ALTER TABLE crew_messages ADD COLUMN IF NOT EXISTS agent_id TEXT REFERENCES agents (id) ON DELETE SET NULL;
CREATE SEQUENCE IF NOT EXISTS crew_reactions_seq;
ALTER TABLE crew_messages ADD COLUMN IF NOT EXISTS reactions_seq BIGINT;
CREATE INDEX IF NOT EXISTS crew_messages_reactions_idx ON crew_messages (crew_id, reactions_seq) WHERE reactions_seq IS NOT NULL;

CREATE TABLE IF NOT EXISTS crew_reactions (
  message_id  BIGINT      NOT NULL REFERENCES crew_messages (id) ON DELETE CASCADE,
  user_id     TEXT        NOT NULL,
  emoji       TEXT        NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id, emoji)
);

-- Who has the room open: stamped by their reads (a held read renews it every 25 s), so "online" is people in the room
-- in the last minute, not a guess.
ALTER TABLE crew_members ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;

ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'text';
ALTER TABLE direct_messages DROP CONSTRAINT IF EXISTS direct_messages_kind_check;
ALTER TABLE direct_messages ADD CONSTRAINT direct_messages_kind_check CHECK (kind IN ('text', 'sticker'));
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS reply_to BIGINT REFERENCES direct_messages (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS dm_reactions (
  message_id  BIGINT      NOT NULL REFERENCES direct_messages (id) ON DELETE CASCADE,
  user_id     TEXT        NOT NULL,
  emoji       TEXT        NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id, emoji)
);
