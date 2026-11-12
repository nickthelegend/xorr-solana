-- A copy of a meme call is sized in SOL, not USD, and the app does not convert it. Record no USD size rather than a guessed one.
ALTER TABLE crew_copies ALTER COLUMN size_usd DROP NOT NULL;
