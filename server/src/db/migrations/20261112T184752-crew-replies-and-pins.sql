-- XORR Crew (2026-11-13): replies and a pinned message.
--
-- A reply names the message it answers, so "in at that price?" under a call reads as being about that call. A crew
-- pins one message (the owner's or a caller's choice), which the room shows above the conversation.

ALTER TABLE crew_messages ADD COLUMN IF NOT EXISTS reply_to BIGINT REFERENCES crew_messages (id) ON DELETE SET NULL;
ALTER TABLE crews ADD COLUMN IF NOT EXISTS pinned_message_id BIGINT REFERENCES crew_messages (id) ON DELETE SET NULL;
