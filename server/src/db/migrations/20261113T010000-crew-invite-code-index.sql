-- Join with a code (POST /crews/redeem) finds the crew by its current invite code, so a code names one crew.
CREATE UNIQUE INDEX IF NOT EXISTS crews_invite_code_key ON crews (invite_code) WHERE invite_code IS NOT NULL;
