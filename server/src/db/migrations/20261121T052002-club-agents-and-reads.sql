-- Clubs (2026-11-21): agents in clubs, what each member has read, and how each person keeps their chat list.
--
-- An owner or caller adds one of their own hired agents to a club. From then on each trade that agent opens or closes is
-- posted into the club as a call (`server/src/crew/agent-calls.ts`), under the owner's membership with `agent_id` set,
-- so members can copy it in the room. `club_agent_calls` names the audit row each posted call came from, so one trade
-- is one call per club however many times the sweep runs. A trail row in an agent owner's wallet that is none of the
-- club's agents' trades (the owner's own order, a rebalance) is recorded with no agent and no message, so it is read once.

CREATE TABLE IF NOT EXISTS club_agents (
  crew_id   UUID        NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
  agent_id  TEXT        NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
  added_by  TEXT        NOT NULL,
  added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, agent_id)
);
CREATE INDEX IF NOT EXISTS club_agents_agent_idx ON club_agents (agent_id);

CREATE TABLE IF NOT EXISTS club_agent_calls (
  crew_id     UUID        NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
  audit_seq   BIGINT      NOT NULL,
  agent_id    TEXT,
  message_id  BIGINT      REFERENCES crew_messages (id) ON DELETE SET NULL,
  posted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, audit_seq)
);

-- The newest message each member has read in each club, for the chat list's unread counts.
CREATE TABLE IF NOT EXISTS club_reads (
  crew_id       UUID        NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
  user_id       TEXT        NOT NULL,
  last_read_id  BIGINT      NOT NULL DEFAULT 0,
  read_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, user_id)
);
-- Nothing tracked reads before today, so every member starts with what is already in their clubs read, rather than a
-- wall of unread counts for messages they have long since seen in the room.
INSERT INTO club_reads (crew_id, user_id, last_read_id)
SELECT m.crew_id, m.user_id, coalesce((SELECT max(x.id) FROM crew_messages x WHERE x.crew_id = m.crew_id), 0)
  FROM crew_members m
ON CONFLICT DO NOTHING;

-- A person's own arrangement of their chat list: pinned rows first, muted rows without the badge. `chat` names the
-- conversation: `club:<crew id>`, `dm:<wallet>` or `agent:<agent name>`.
CREATE TABLE IF NOT EXISTS chat_prefs (
  user_id    TEXT        NOT NULL,
  chat       TEXT        NOT NULL CHECK (chat ~ '^(club|dm|agent):.{1,80}$'),
  pinned_at  TIMESTAMPTZ,
  muted      BOOLEAN     NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, chat)
);
