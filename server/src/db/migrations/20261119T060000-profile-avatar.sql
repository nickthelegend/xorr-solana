-- Profile avatars (2026-11-19): the look a person picks in onboarding, one of XORR's own mascot avatars, named by key.
-- Null keeps the wallet's identity mark. The keys are the app's (src/profile/avatars.ts); the route checks the list.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar TEXT CHECK (avatar IS NULL OR avatar ~ '^[a-z0-9-]{1,24}$');
