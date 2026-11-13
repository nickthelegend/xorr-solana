-- Venue co-signed transactions (2026-11-13). Jupiter Perps `/v2` order transactions and Phoenix trader registration
-- each need a second signature from the venue itself: the wallet signs the exact bytes the venue built, and the venue's
-- own endpoint (Jupiter `transaction/execute`, Phoenix `exchange/send-register-ixs`) adds its signature and broadcasts.
-- Those reviews are stored like venue messages, as kind 'cosigned', with the same one-time claim and outcome.
ALTER TABLE prepared_orders DROP CONSTRAINT IF EXISTS prepared_orders_kind_check;
ALTER TABLE prepared_orders ADD CONSTRAINT prepared_orders_kind_check
  CHECK (kind IN ('trade', 'message', 'cosigned'));
