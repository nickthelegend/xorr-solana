/**
 * Profiles against the real database (2026-11-19): saving, the unique handle, finding people, and the public read by
 * wallet. Run with the local Postgres: `DATABASE_URL=... npx vitest run src/routes/profiles.live.test.ts`.
 */
import { randomUUID } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { profileRoutes } from './profiles.js';

const run = randomUUID().slice(0, 6);
const users = { ana: `did:privy:profile-test-ana-${run}`, ben: `did:privy:profile-test-ben-${run}` };
type Who = keyof typeof users;
const wallets: Record<Who, string> = {
  ana: Keypair.generate().publicKey.toBase58(),
  ben: Keypair.generate().publicKey.toBase58(),
};

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', profileRoutes);

async function call(who: Who, method: string, path: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': who },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

beforeAll(async () => {
  for (const who of Object.keys(users) as Who[])
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'profile-test')`, [
      randomUUID(),
      users[who],
      wallets[who],
    ]);
});

afterAll(async () => {
  const ids = Object.values(users);
  await query(`DELETE FROM user_profiles WHERE user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [ids]);
  await pool.end();
});

describe('profiles', () => {
  const anaHandle = `ana_${run}`;

  it('needs a session on every path', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', profileRoutes);
    for (const [method, path] of [
      ['GET', '/profile'],
      ['PUT', '/profile'],
      ['GET', '/people?q=a'],
      ['GET', `/people/${wallets.ana}`],
    ])
      expect((await guarded.request(path!, { method })).status, `${method} ${path}`).toBe(401);
  });

  it('starts empty, saves, and keeps fields a later save leaves out', async () => {
    expect((await call('ana', 'GET', '/profile')).body).toMatchObject({ wallet: wallets.ana, handle: null, displayName: null });
    const saved = await call('ana', 'PUT', '/profile', { displayName: 'Ana', handle: `@${anaHandle.toUpperCase()}`, bio: 'Perps.' });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ wallet: wallets.ana, displayName: 'Ana', handle: anaHandle, bio: 'Perps.' });
    const again = await call('ana', 'PUT', '/profile', { bio: '' });
    expect(again.body).toMatchObject({ displayName: 'Ana', handle: anaHandle, bio: null });
  });

  it('refuses a taken handle with 409 and a bad one with 400', async () => {
    const taken = await call('ben', 'PUT', '/profile', { handle: anaHandle });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ error: 'handle_taken' });
    const bad = await call('ben', 'PUT', '/profile', { handle: 'no spaces' });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ error: 'invalid_request' });
  });

  it('finds people by handle prefix or name, with their wallet', async () => {
    const byHandle = await call('ben', 'GET', `/people?q=${encodeURIComponent(`@${anaHandle.slice(0, 6)}`)}`);
    expect(byHandle.body.people).toEqual(expect.arrayContaining([expect.objectContaining({ handle: anaHandle, wallet: wallets.ana })]));
    expect((await call('ben', 'GET', '/people?q=')).body.people).toEqual([]);
  });

  it('reads a public profile by wallet, and 404s where none is set', async () => {
    expect((await call('ben', 'GET', `/people/${wallets.ana}`)).body).toMatchObject({ handle: anaHandle, displayName: 'Ana' });
    expect((await call('ana', 'GET', `/people/${wallets.ben}`)).status).toBe(404);
    expect((await call('ana', 'GET', '/people/0xnotsolana')).status).toBe(400);
  });
});
