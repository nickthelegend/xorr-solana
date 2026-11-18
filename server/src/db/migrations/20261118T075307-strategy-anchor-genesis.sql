-- The genesis hash of the cluster each Strategy Market anchor landed on (2026-11-18).
--
-- A signature a cluster no longer knows means one of three things: the chain was reset since the anchor was written, the
-- validator has pruned that slot, or the anchor went to another cluster. Comparing the genesis hash recorded at anchor
-- time with the cluster's genesis now tells the first apart from the others, so the verifier can say which. NULL on rows
-- written before this column existed.
ALTER TABLE strategy_anchors ADD COLUMN IF NOT EXISTS genesis_hash TEXT;
