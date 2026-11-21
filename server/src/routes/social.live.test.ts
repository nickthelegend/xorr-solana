/**
 * Follows and direct messages against the real database (2026-11-19): a request, accepting and declining it, messages
 * refused until a follow is accepted, threads with unread counts, and reading a conversation marking it read.
 * Run with the local Postgres: `DATABASE_URL=... npx vitest run src/routes/social.live.test.ts`.
 */
import { randomUUID } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { socialRoutes } from './social.js';

const run = randomUUID().slice(0, 6);
const users = {
  ana: `did:privy:social-test-ana-${run}`,
  ben: `did:privy:social-test-ben-${run}`,
  cy: `did:privy:social-test-cy-${run}`,
};
type Who = keyof typeof users;
const wallets: Record<Who, string> = {
  ana: Keypair.generate().publicKey.toBase58(),
  ben: Keypair.generate().publicKey.toBase58(),
  cy: Keypair.generate().publicKey.toBase58(),
};

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', socialRoutes);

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
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'social-test')`, [
      randomUUID(),
      users[who],
      wallets[who],
    ]);
  await query(`INSERT INTO user_profiles (user_id, display_name, handle) VALUES ($1, 'Ben', $2)`, [users.ben, `ben_${run}`]);
});

afterAll(async () => {
  const ids = Object.values(users);
  await query(`DELETE FROM direct_messages WHERE sender_user = ANY($1) OR recipient_user = ANY($1)`, [ids]);
  await query(`DELETE FROM follows WHERE follower_user = ANY($1) OR followee_user = ANY($1)`, [ids]);
  await query(`DELETE FROM user_profiles WHERE user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [ids]);
  await pool.end();
});

describe('follows and direct messages', () => {
  it('needs a session on every path', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', socialRoutes);
    for (const [method, path] of [
      ['POST', `/social/follow/${wallets.ben}`],
      ['GET', '/social/requests'],
      ['GET', '/social/dm'],
      ['POST', `/social/dm/${wallets.ben}`],
    ])
      expect((await guarded.request(path!, { method })).status, `${method} ${path}`).toBe(401);
  });

  it('says plainly when a wallet has no account, and refuses following yourself', async () => {
    const stranger = Keypair.generate().publicKey.toBase58();
    expect((await call('ana', 'POST', `/social/follow/${stranger}`)).status).toBe(404);
    const self = await call('ana', 'POST', `/social/follow/${wallets.ana}`);
    expect(self.status).toBe(400);
    expect(self.body.detail).toMatch(/yourself/);
  });

  it('refuses a message before any follow is accepted, with the reason', async () => {
    const res = await call('ana', 'POST', `/social/dm/${wallets.ben}`, { body: 'gm' });
    expect(res.status).toBe(403);
    expect(res.body.detail).toMatch(/Follow each other first/);
  });

  it('a follow is a request until accepted, and asking twice is one request', async () => {
    expect((await call('ana', 'POST', `/social/follow/${wallets.ben}`)).body).toMatchObject({ following: 'pending', canMessage: false });
    await call('ana', 'POST', `/social/follow/${wallets.ben}`);
    const requests = await call('ben', 'GET', '/social/requests');
    expect(requests.body.requests).toHaveLength(1);
    expect(requests.body.requests[0]).toMatchObject({ wallet: wallets.ana });
    expect((await call('ben', 'GET', `/social/relationship/${wallets.ana}`)).body).toMatchObject({ followsYou: 'pending' });
  });

  it('accepting opens messages both ways', async () => {
    expect((await call('ben', 'POST', `/social/follow/${wallets.ana}/accept`)).body).toMatchObject({ followsYou: 'accepted', canMessage: true });
    expect((await call('ben', 'GET', '/social/requests')).body.requests).toHaveLength(0);
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { body: 'gm Ben' })).status).toBe(201);
    expect((await call('ben', 'POST', `/social/dm/${wallets.ana}`, { body: 'gm, long SOL here' })).status).toBe(201);
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { body: 'same' })).status).toBe(201);
  });

  it('lists threads with the other person and the unread count, and reading one clears it', async () => {
    const before = await call('ben', 'GET', '/social/dm');
    expect(before.body.threads).toHaveLength(1);
    expect(before.body.threads[0]).toMatchObject({ with: { wallet: wallets.ana }, last: { body: 'same', fromMe: false }, unread: 2 });
    const convo = await call('ben', 'GET', `/social/dm/${wallets.ana}`);
    expect(convo.body.messages.map((m: { body: string }) => m.body)).toEqual(['gm Ben', 'gm, long SOL here', 'same']);
    expect(convo.body.with).toMatchObject({ wallet: wallets.ana });
    expect((await call('ben', 'GET', '/social/dm')).body.unread).toBe(0);
    // Ana's own view names Ben by his profile.
    expect((await call('ana', 'GET', '/social/dm')).body.threads[0].with).toMatchObject({ handle: `ben_${run}`, displayName: 'Ben' });
  });

  it('sends a sticker and a reply, and both read back with their kind and the quoted message (2026-11-21)', async () => {
    const first = await call('ana', 'POST', `/social/dm/${wallets.ben}`, { sticker: 'bonk/01' });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.message).toMatchObject({ kind: 'sticker', body: 'bonk/01', fromMe: true, replyTo: null, reactions: [] });
    const reply = await call('ben', 'POST', `/social/dm/${wallets.ana}`, { body: 'lol', replyTo: Number(first.body.message.id) });
    expect(reply.body.message.replyTo).toEqual({ id: first.body.message.id, kind: 'sticker', body: 'bonk/01', fromMe: false });
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { sticker: 'not a sticker' })).status).toBe(400);
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { sticker: 'bonk/01', body: 'both' })).status).toBe(400);
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { body: 'x', replyTo: 99999999 })).status).toBe(404);
    const list = await call('ben', 'GET', '/social/dm');
    expect(list.body.threads[0].last).toMatchObject({ kind: 'text', body: 'lol', fromMe: true });
  });

  it('reacts in a conversation, per emoji with mine, and only on its own messages (2026-11-21)', async () => {
    const convo = await call('ana', 'GET', `/social/dm/${wallets.ben}`);
    const last = convo.body.messages.at(-1);
    const path = `/social/dm/${wallets.ben}/messages/${last.id}/reactions`;
    expect((await call('ana', 'POST', path, { emoji: '😂' })).status).toBe(201);
    const both = await call('ben', 'POST', `/social/dm/${wallets.ana}/messages/${last.id}/reactions`, { emoji: '😂' });
    expect(both.body.reactions).toEqual([{ emoji: '😂', count: 2, mine: true }]);
    expect((await call('ana', 'POST', path, { emoji: 'haha' })).status).toBe(400);
    // Cy is in no conversation with Ben, so Ana and Ben's message is not hers to react to.
    expect((await call('cy', 'POST', `/social/dm/${wallets.ben}/messages/${last.id}/reactions`, { emoji: '😂' })).status).toBe(404);
    const back = await call('ana', 'DELETE', `${path}?emoji=${encodeURIComponent('😂')}`);
    expect(back.body.reactions).toEqual([{ emoji: '😂', count: 1, mine: false }]);
    const read = await call('ben', 'GET', `/social/dm/${wallets.ana}`);
    expect(read.body.messages.at(-1).reactions).toEqual([{ emoji: '😂', count: 1, mine: true }]);
  });

  it('declining deletes the request; unfollowing closes messages again', async () => {
    await call('cy', 'POST', `/social/follow/${wallets.ben}`);
    expect((await call('ben', 'POST', `/social/follow/${wallets.cy}/decline`)).body).toMatchObject({ followsYou: 'none' });
    expect((await call('ben', 'POST', `/social/follow/${wallets.cy}/decline`)).status).toBe(404);
    await call('ana', 'DELETE', `/social/follow/${wallets.ben}`);
    expect((await call('ana', 'POST', `/social/dm/${wallets.ben}`, { body: 'still there?' })).status).toBe(403);
  });
});
