/**
 * Profiles (2026-11-19): the name, handle and bio a person picks, and finding people by them.
 *
 *   GET  /profile           your own profile and the wallet it is shown under (nulls before you set one)
 *   PUT  /profile           save it: a display name (1–40), a handle (3–20 of a–z, 0–9, _; unique), a bio (≤160)
 *                           and an avatar (one of AVATAR_KEYS)
 *   GET  /people?q=         people whose handle starts with, or whose name contains, the words (at most 20)
 *   GET  /people/:wallet    the public profile shown under one wallet, or 404 when nobody set one there
 *
 * A profile is something a person chooses to publish, so it is readable by anyone signed in; nothing else about the
 * account is. Each route needs a session (none is in the public lists). The wallet shown beside a profile is the
 * account's current one, by the same ordering every other route uses.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { one, query } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { WALLET_ORDER } from './wallet-context.js';

export const profileRoutes = new Hono();

/** The mascot avatars a person can pick (the app's src/profile/avatars.ts keeps the art for each key). */
export const AVATAR_KEYS = ['classic', 'cap', 'shades', 'headphones', 'crown', 'beanie', 'visor', 'scarf'] as const;

const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** What a save may carry. Each field is optional; an empty string clears it. */
export const ProfileInput = z
  .object({
    displayName: z.preprocess(
      blankToNull,
      z.string().trim().min(1).max(40, 'A name is at most 40 characters').nullable().optional(),
    ),
    handle: z.preprocess(
      (v) => (typeof v === 'string' ? blankToNull(v.trim().replace(/^@/, '').toLowerCase()) : v),
      z
        .string()
        .regex(/^[a-z0-9_]{3,20}$/, 'A handle is 3 to 20 letters, digits or underscores')
        .nullable()
        .optional(),
    ),
    bio: z.preprocess(blankToNull, z.string().trim().max(160, 'A bio is at most 160 characters').nullable().optional()),
    avatar: z.preprocess(blankToNull, z.enum(AVATAR_KEYS).nullable().optional()),
  })
  .strict();
export type ProfileInput = z.infer<typeof ProfileInput>;

type ProfileRow = {
  display_name: string | null;
  handle: string | null;
  bio: string | null;
  avatar?: string | null;
  updated_at: Date | null;
};
const shape = (wallet: string | null, r: ProfileRow | undefined) => ({
  wallet,
  displayName: r?.display_name ?? null,
  handle: r?.handle ?? null,
  bio: r?.bio ?? null,
  avatar: r?.avatar ?? null,
  updatedAt: r?.updated_at ? r.updated_at.toISOString() : null,
});

const walletOf = async (userId: string) =>
  (await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id = $1 ${WALLET_ORDER} LIMIT 1`, [userId]))
    ?.address ?? null;

profileRoutes.get('/profile', async (c) => {
  const { userId } = requireUser(c);
  const row = await one<ProfileRow>(`SELECT display_name, handle, bio, avatar, updated_at FROM user_profiles WHERE user_id = $1`, [
    userId,
  ]);
  return c.json(shape(await walletOf(userId), row));
});

profileRoutes.put('/profile', async (c) => {
  const { userId } = requireUser(c);
  const body = ProfileInput.parse(await c.req.json());
  const current = await one<ProfileRow>(`SELECT display_name, handle, bio, avatar, updated_at FROM user_profiles WHERE user_id = $1`, [
    userId,
  ]);
  // A field left out keeps what was there; null (or an empty string) clears it.
  const next = {
    display_name: body.displayName === undefined ? (current?.display_name ?? null) : body.displayName,
    handle: body.handle === undefined ? (current?.handle ?? null) : body.handle,
    bio: body.bio === undefined ? (current?.bio ?? null) : body.bio,
    avatar: body.avatar === undefined ? (current?.avatar ?? null) : body.avatar,
  };
  try {
    const row = await one<ProfileRow>(
      `INSERT INTO user_profiles (user_id, display_name, handle, bio, avatar, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id) DO UPDATE
         SET display_name = EXCLUDED.display_name, handle = EXCLUDED.handle, bio = EXCLUDED.bio,
             avatar = EXCLUDED.avatar, updated_at = now()
       RETURNING display_name, handle, bio, avatar, updated_at`,
      [userId, next.display_name, next.handle, next.bio, next.avatar],
    );
    return c.json(shape(await walletOf(userId), row));
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return c.json({ error: 'handle_taken', detail: `@${next.handle} is already taken.` }, 409);
    }
    throw e;
  }
});

profileRoutes.get('/people', async (c) => {
  requireUser(c);
  const q = z
    .string()
    .trim()
    .max(40)
    .parse(c.req.query('q') ?? '')
    .replace(/^@/, '');
  if (!q) return c.json({ people: [] });
  // Escaped for LIKE, so a "_" in a handle is a literal underscore rather than "any character".
  const like = q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`);
  const rows = await query<ProfileRow & { address: string }>(
    `SELECT p.display_name, p.handle, p.bio, p.avatar, p.updated_at, w.address
       FROM user_profiles p
       JOIN LATERAL (SELECT address FROM wallets WHERE user_id = p.user_id ${WALLET_ORDER} LIMIT 1) w ON true
      WHERE p.handle LIKE $1 || '%' OR lower(p.display_name) LIKE '%' || $1 || '%'
      ORDER BY (p.handle = $2) DESC, p.handle NULLS LAST
      LIMIT 20`,
    [like, q.toLowerCase()],
  );
  return c.json({ people: rows.map((r) => shape(r.address, r)) });
});

profileRoutes.get('/people/:wallet', async (c) => {
  requireUser(c);
  const wallet = z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    .parse(c.req.param('wallet'));
  const row = await one<ProfileRow>(
    `SELECT p.display_name, p.handle, p.bio, p.avatar, p.updated_at
       FROM user_profiles p JOIN wallets w ON w.user_id = p.user_id
      WHERE w.address = $1
      LIMIT 1`,
    [wallet],
  );
  if (!row) return c.json({ error: 'not_found', detail: 'Nobody has set a profile on that wallet.' }, 404);
  return c.json(shape(wallet, row));
});
