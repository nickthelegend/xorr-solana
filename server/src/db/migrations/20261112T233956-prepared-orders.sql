-- Prepared orders (2026-11-13): the quoted trade a person is about to sign, and the venue message they reviewed, kept in
-- the database instead of one API process's memory. With two or more API copies behind a proxy that does not pin a
-- caller to one copy, the send reached a copy that had never seen the quote and failed with "Prepared trade
-- unavailable". Any copy can now prepare an order and any copy can send it.
--
-- `body` is the exact JSON the order was prepared with, as text: the bytes the wallet signs are checked against it, and
-- a venue payload is posted back in the order it was built, which jsonb would not keep.
--
-- An order is sent once. The copy that sets `claimed_at` (UPDATE … WHERE claimed_at IS NULL) is the only one that
-- broadcasts; the others wait for `outcome`, which holds the receipt, the venue's answer or the error, so a retry on any
-- copy gets the same answer instead of a second order. `signature` is the signed transaction's, for status reads.
--
-- Rows are deleted once `expires_at` has passed.
CREATE TABLE IF NOT EXISTS prepared_orders (
  id          UUID PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('trade', 'message')),
  owner       TEXT NOT NULL,
  chain       TEXT NOT NULL DEFAULT current_setting('xorr.chain_key'),
  body        TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  claimed_at  TIMESTAMPTZ,
  signature   TEXT,
  outcome     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prepared_orders_expires_idx ON prepared_orders (expires_at);
CREATE INDEX IF NOT EXISTS prepared_orders_owner_idx ON prepared_orders (owner, kind, expires_at);
CREATE INDEX IF NOT EXISTS prepared_orders_signature_idx ON prepared_orders (owner, signature) WHERE signature IS NOT NULL;
