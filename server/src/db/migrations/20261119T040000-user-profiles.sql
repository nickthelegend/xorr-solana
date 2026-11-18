-- Profiles (2026-11-19): the name, handle and short bio a person chooses to be found by. One row per account, keyed by
-- the session's user id like the watchlist; the wallet a profile is shown under is the account's current wallet. The
-- handle is the public, unique part (lowercase letters, digits and underscores, 3 to 20), so a search by handle finds
-- exactly one person; a profile with no handle is still the person's own name for themselves.
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id      TEXT PRIMARY KEY,
  display_name TEXT CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 40),
  handle       TEXT CHECK (handle IS NULL OR handle ~ '^[a-z0-9_]{3,20}$'),
  bio          TEXT CHECK (bio IS NULL OR char_length(bio) <= 160),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_handle_idx ON user_profiles (handle) WHERE handle IS NOT NULL;
