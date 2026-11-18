-- Follows and direct messages (2026-11-19): Instagram's inbox, for traders. Keyed by the session's user id like the
-- profiles, so a person keeps their follows and threads when they move to another wallet; the wallet is only how a
-- screen names someone.
--
-- A follow starts as a request (pending) and becomes a follow when the person followed accepts it; declining deletes
-- it, so the requester can ask again later. A message needs an accepted follow between the two, either way round.
CREATE TABLE IF NOT EXISTS follows (
  follower_user TEXT NOT NULL,
  followee_user TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ,
  PRIMARY KEY (follower_user, followee_user),
  CHECK (follower_user <> followee_user)
);
CREATE INDEX IF NOT EXISTS follows_followee_idx ON follows (followee_user, status);

CREATE TABLE IF NOT EXISTS direct_messages (
  id             BIGSERIAL PRIMARY KEY,
  sender_user    TEXT NOT NULL,
  recipient_user TEXT NOT NULL,
  body           TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at        TIMESTAMPTZ,
  CHECK (sender_user <> recipient_user)
);
-- One conversation is both directions between two people, read newest first.
CREATE INDEX IF NOT EXISTS direct_messages_pair_idx
  ON direct_messages (LEAST(sender_user, recipient_user), GREATEST(sender_user, recipient_user), created_at DESC);
CREATE INDEX IF NOT EXISTS direct_messages_unread_idx ON direct_messages (recipient_user) WHERE read_at IS NULL;
