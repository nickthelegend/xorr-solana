/**
 * XORR Crew — the routes, against a real Postgres with `20261112T160555-crews.sql` applied.
 *
 * LIVE because it writes to the database at DATABASE_URL. Nothing is mocked: the rows are real, the transactions are
 * real, and the session is the one the auth middleware would set (`c.set('user')`, as the other route tests do). Every
 * user id is generated per run and every row this file makes is deleted afterwards.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null npx vitest run src/routes/crews.live.test.ts
 */
import { randomBytes, randomUUID } from 'node:crypto';
import bs58 from 'bs58';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { stopListener } from '../crew/live.js';
import { crewRoutes, MAX_MEMBERS, MESSAGE_LIMIT, resetCrewRateLimit, walletShort } from './crews.js';

const run = randomUUID().slice(0, 8);
const users = {
  owner: `did:privy:crew-test-owner-${run}`,
  bob: `did:privy:crew-test-bob-${run}`,
  carol: `did:privy:crew-test-carol-${run}`,
  dave: `did:privy:crew-test-dave-${run}`,
  nowallet: `did:privy:crew-test-nowallet-${run}`,
};
type Who = keyof typeof users;
const wallets: Record<Exclude<Who, 'nowallet'>, string> = {
  owner: Keypair.generate().publicKey.toBase58(),
  bob: Keypair.generate().publicKey.toBase58(),
  carol: Keypair.generate().publicKey.toBase58(),
  dave: Keypair.generate().publicKey.toBase58(),
};
/** Filler members for the cap test: user ids only, inserted straight into the table. */
const fillerPrefix = `did:privy:crew-test-filler-${run}-`;

/** The routes as the server mounts them, with the session the auth middleware would have set. */
const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', crewRoutes);

type Reply = { status: number; body: any; headers: Headers };
async function call(who: Who, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': who },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
}
const get = (who: Who, path: string) => call(who, 'GET', path);
const post = (who: Who, path: string, body: unknown = {}) => call(who, 'POST', path, body);

const sig = () => bs58.encode(randomBytes(64));
const handle = (name: string) => `${name}_${run}`.slice(0, 20);
const perpCall = { kind: 'perps', market: 'SOL-PERP', venue: 'drift', side: 'long', leverage: 5, sizeUsd: 100, entryPrice: 150, tp: 180, sl: 140, note: 'breakout' };

let pub = '';
let inv = '';

beforeAll(async () => {
  for (const who of Object.keys(wallets) as (keyof typeof wallets)[]) {
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'crew-test')`, [
      randomUUID(),
      users[who],
      wallets[who],
    ]);
  }
});

afterAll(async () => {
  const ids = Object.values(users);
  // Cascades to members, messages and copies.
  await query(`DELETE FROM crews WHERE owner_user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [ids]);
  await stopListener();
  await pool.end();
});

beforeEach(() => resetCrewRateLimit());

describe('a session', () => {
  it('is required on every /crews path — the real auth middleware answers 401 without a token', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', crewRoutes);
    for (const [method, path] of [
      ['GET', '/crews'],
      ['GET', '/crews/leaderboard'],
      ['POST', '/crews'],
      ['GET', `/crews/${randomUUID()}/messages`],
    ]) {
      const res = await guarded.request(path!, { method });
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(await res.json()).toMatchObject({ error: 'unauthorized' });
    }
  });

  it('creating a crew needs a wallet on the account', async () => {
    const res = await post('nowallet', '/crews', { handle: handle('nowal'), name: 'No wallet', privacy: 'public' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'no_wallet' });
  });
});

describe('creating a crew', () => {
  it('makes the creator its owner and posts "Crew created"', async () => {
    const res = await post('owner', '/crews', { handle: handle('Alpha').toUpperCase(), name: ' Alpha Desk ', about: 'perps', privacy: 'public' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    pub = res.body.crew.id;
    expect(res.body.crew).toMatchObject({ handle: handle('alpha'), name: 'Alpha Desk', about: 'perps', privacy: 'public', memberCount: 1, callCount: 0, myRole: 'owner' });
    expect(res.body.crew.lastMessage).toMatchObject({ text: 'Crew created', kind: 'system', author: walletShort(wallets.owner) });
    expect(res.body.myRole).toBe('owner');
    expect(res.body.inviteCode).toBeNull();
    expect(res.body.members).toEqual([
      { userId: users.owner, wallet: wallets.owner, walletShort: walletShort(wallets.owner), role: 'owner', joinedAt: expect.any(String) },
    ]);
  });

  it('refuses a taken handle, a bad handle, a long name and unknown fields', async () => {
    const taken = await post('bob', '/crews', { handle: handle('alpha'), name: 'Copy', privacy: 'public' });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ error: 'handle_taken' });
    for (const body of [
      { handle: 'ab', name: 'x', privacy: 'public' },
      { handle: 'has-dash', name: 'x', privacy: 'public' },
      { handle: 'okhandle', name: 'x'.repeat(33), privacy: 'public' },
      { handle: 'okhandle', name: 'x', about: 'y'.repeat(141), privacy: 'public' },
      { handle: 'okhandle', name: 'x', privacy: 'secret' },
      { handle: 'okhandle', name: 'x', privacy: 'public', owner: 'someone' },
    ]) {
      const res = await post('bob', '/crews', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body).toMatchObject({ error: 'invalid_request' });
    }
  });

  it('gives an invite-only crew a 10-character code its owner alone can read', async () => {
    const res = await post('owner', '/crews', { handle: handle('inner'), name: 'Inner Circle', privacy: 'invite' });
    expect(res.status).toBe(201);
    inv = res.body.crew.id;
    expect(res.body.inviteCode).toMatch(/^[a-z0-9]{10}$/);

    const seen = await get('bob', `/crews/${inv}`);
    expect(seen.status).toBe(200);
    expect(seen.body).toMatchObject({ myRole: null, inviteCode: null, members: [] });
    expect(seen.body.crew).toMatchObject({ name: 'Inner Circle', memberCount: 1 });
  });

  it('answers 404 for a crew that does not exist and 400 for an id that is not one', async () => {
    expect((await get('bob', `/crews/${randomUUID()}`)).status).toBe(404);
    expect((await get('bob', '/crews/not-a-uuid')).status).toBe(400);
  });
});

describe('joining and the invite code', () => {
  it('lets anyone join a public crew, once, and says so in the chat', async () => {
    const res = await post('bob', `/crews/${pub}/join`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.myRole).toBe('member');
    expect(res.body.crew.memberCount).toBe(2);
    expect(res.body.crew.lastMessage).toMatchObject({ kind: 'system', text: `${walletShort(wallets.bob)} joined` });

    const again = await post('bob', `/crews/${pub}/join`);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: 'already_member' });
  });

  it('holds an invite-only crew to its current code, and rotation retires the old one', async () => {
    const noCode = await post('carol', `/crews/${inv}/join`, {});
    expect(noCode.status).toBe(403);
    expect(noCode.body).toMatchObject({ error: 'invite_required' });
    expect((await post('carol', `/crews/${inv}/join`, { code: 'wrongcode1' })).body).toMatchObject({ error: 'invalid_code' });

    const old = (await get('owner', `/crews/${inv}`)).body.inviteCode as string;
    expect((await post('bob', `/crews/${inv}/invite/rotate`)).status).toBe(403);
    const rotated = await post('owner', `/crews/${inv}/invite/rotate`);
    expect(rotated.status).toBe(200);
    expect(rotated.body.inviteCode).toMatch(/^[a-z0-9]{10}$/);
    expect(rotated.body.inviteCode).not.toBe(old);

    expect((await post('carol', `/crews/${inv}/join`, { code: old })).body).toMatchObject({ error: 'invalid_code' });
    const joined = await post('carol', `/crews/${inv}/join`, { code: rotated.body.inviteCode.toUpperCase() });
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ myRole: 'member', inviteCode: null });
    expect(joined.body.members).toHaveLength(2);
  });

  it('joins an invite-only crew from the code alone, and refuses a code that is no crew\'s', async () => {
    // Its own crew, so the joins here leave the shared crews' counts and messages as the later tests expect them.
    const made = await post('dave', '/crews', { handle: handle('redeem'), name: 'Redeem', privacy: 'invite' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const code = made.body.inviteCode as string;
    expect((await post('carol', '/crews/redeem', { code: 'nope' })).status).toBe(400);
    const missing = await post('carol', '/crews/redeem', { code: 'zzzzzzzzz0' });
    expect(missing.status, JSON.stringify(missing.body)).toBe(404);
    expect(missing.body).toMatchObject({ error: 'invalid_code' });
    const joined = await post('carol', '/crews/redeem', { code: ` ${code.toUpperCase()} ` });
    expect(joined.status, JSON.stringify(joined.body)).toBe(200);
    expect(joined.body).toMatchObject({ myRole: 'member' });
    expect(joined.body.crew.id).toBe(made.body.crew.id);
    expect((await post('carol', '/crews/redeem', { code })).body).toMatchObject({ error: 'already_member' });
  });

  it('has no invite code to rotate on a public crew', async () => {
    const res = await post('owner', `/crews/${pub}/invite/rotate`);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'not_invite_only' });
  });

  it(`stops a crew at ${MAX_MEMBERS} members`, async () => {
    const full = await post('dave', '/crews', { handle: handle('full'), name: 'Full', privacy: 'public' });
    const id = full.body.crew.id as string;
    await query(
      `INSERT INTO crew_members (crew_id, user_id, wallet, role)
       SELECT $1, $2 || g, 'filler' || g, 'member' FROM generate_series(1, $3::int) g`,
      [id, fillerPrefix, MAX_MEMBERS - 1],
    );
    const res = await post('bob', `/crews/${id}/join`);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'crew_full' });
    expect((await get('bob', `/crews/${id}`)).body.crew.memberCount).toBe(MAX_MEMBERS);
  });
});

describe('roles and posting', () => {
  it('keeps an invite-only crew’s messages to its members, and opens a public crew’s to anyone signed in', async () => {
    const shut = await get('bob', `/crews/${inv}/messages`);
    expect(shut.status).toBe(403);
    expect(shut.body).toMatchObject({ error: 'members_only' });
    const open = await get('dave', `/crews/${pub}/messages`);
    expect(open.status).toBe(200);
    expect(open.body.myRole).toBeNull();
    expect(open.body.messages.map((m: { text: string }) => m.text)).toEqual(['Crew created', `${walletShort(wallets.bob)} joined`]);
  });

  it('lets only members post, and only the owner and callers post calls', async () => {
    expect((await post('dave', `/crews/${pub}/messages`, { text: 'hi' })).body).toMatchObject({ error: 'members_only' });

    const chat = await post('bob', `/crews/${pub}/messages`, { text: ' gm ' });
    expect(chat.status).toBe(201);
    expect(chat.body.message).toMatchObject({ kind: 'text', text: 'gm', call: null, author: { userId: users.bob, wallet: wallets.bob, role: 'member' }, copyCount: 0, copiedByMe: false });

    const refused = await post('bob', `/crews/${pub}/messages`, { call: perpCall });
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ error: 'callers_only' });

    const owned = await post('owner', `/crews/${pub}/messages`, { call: perpCall, text: 'SOL long' });
    expect(owned.status, JSON.stringify(owned.body)).toBe(201);
    expect(owned.body.message).toMatchObject({ kind: 'call', text: 'SOL long', call: perpCall, author: { role: 'owner' } });
  });

  it('lets the owner promote a member to caller and back, and nobody else', async () => {
    expect((await post('bob', `/crews/${pub}/role`, { userId: users.bob, role: 'caller' })).body).toMatchObject({ error: 'owner_only' });
    expect((await post('owner', `/crews/${pub}/role`, { userId: users.owner, role: 'member' })).body).toMatchObject({ error: 'owner_role_fixed' });
    expect((await post('owner', `/crews/${pub}/role`, { userId: users.dave, role: 'caller' })).body).toMatchObject({ error: 'not_member' });
    expect((await post('owner', `/crews/${pub}/role`, { userId: users.bob, role: 'owner' })).status).toBe(400);

    const up = await post('owner', `/crews/${pub}/role`, { userId: users.bob, role: 'caller' });
    expect(up.status).toBe(200);
    expect(up.body.members.find((m: { userId: string }) => m.userId === users.bob).role).toBe('caller');
    expect(up.body.crew.lastMessage.text).toBe(`${walletShort(wallets.bob)} is now a caller`);

    const stocks = { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', sizeUsd: 50, entryPrice: null };
    const posted = await post('bob', `/crews/${pub}/messages`, { call: stocks });
    expect(posted.status, JSON.stringify(posted.body)).toBe(201);
    expect(posted.body.message).toMatchObject({ kind: 'call', text: '', call: stocks, author: { role: 'caller' } });

    expect((await post('owner', `/crews/${pub}/role`, { userId: users.bob, role: 'member' })).status).toBe(200);
    expect((await post('bob', `/crews/${pub}/messages`, { call: stocks })).body).toMatchObject({ error: 'callers_only' });
  });

  it('refuses a call whose side, leverage or exits do not fit it, and an over-long message', async () => {
    for (const bad of [
      { ...perpCall, side: 'yes' },
      { kind: 'predict', market: 'm', venue: 'pmamm', side: 'long', entryPrice: 0.4 },
      { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', leverage: 2, entryPrice: 100 },
      { ...perpCall, tp: 120 },
      { ...perpCall, side: 'short', tp: 180, sl: 140 },
      { ...perpCall, leverage: 101 },
      { ...perpCall, entryPrice: undefined },
      { ...perpCall, extra: true },
    ]) {
      const res = await post('owner', `/crews/${pub}/messages`, { call: bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(res.body).toMatchObject({ error: 'invalid_request' });
    }
    expect((await post('owner', `/crews/${pub}/messages`, { text: 'x'.repeat(501) })).status).toBe(400);
    expect((await post('owner', `/crews/${pub}/messages`, { text: '   ' })).status).toBe(400);
  });

  it(`allows ${MESSAGE_LIMIT} messages a minute per user, then answers 429 with a retry-after`, async () => {
    for (let i = 0; i < MESSAGE_LIMIT; i++) {
      expect((await post('carol', `/crews/${inv}/messages`, { text: `m${i}` })).status).toBe(201);
    }
    const res = await post('carol', `/crews/${inv}/messages`, { text: 'one too many' });
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ error: 'rate_limited', limit: MESSAGE_LIMIT, windowSeconds: 60 });
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('reading messages', () => {
  it('pages forward in ascending order from `after`, and opens on the latest page', async () => {
    const all = (await get('carol', `/crews/${inv}/messages?limit=100`)).body.messages as { id: number; text: string }[];
    expect(all).toHaveLength(MESSAGE_LIMIT + 2); // "Crew created", the join, and carol's twenty
    expect(all.map((m) => m.id)).toEqual([...all.map((m) => m.id)].sort((a, b) => a - b));

    const latest = (await get('carol', `/crews/${inv}/messages?limit=3`)).body.messages as { text: string }[];
    expect(latest.map((m) => m.text)).toEqual(['m17', 'm18', 'm19']);

    const page = (await get('carol', `/crews/${inv}/messages?after=${all[1]!.id}&limit=2`)).body.messages as { text: string }[];
    expect(page.map((m) => m.text)).toEqual(['m0', 'm1']);

    expect((await get('carol', `/crews/${inv}/messages?limit=500`)).status).toBe(400);
  });
});

describe('copying a call', () => {
  let callId = 0;
  let textId = 0;
  beforeAll(async () => {
    const msgs = (await get('owner', `/crews/${pub}/messages`)).body.messages as { id: number; kind: string; author: { userId: string } }[];
    callId = msgs.find((m) => m.kind === 'call' && m.author.userId === users.owner)!.id;
    textId = msgs.find((m) => m.kind === 'text')!.id;
  });

  it('checks the signature’s format and that a given size is positive (a SOL-sized copy may give none)', async () => {
    for (const body of [
      { signature: 'not-base58-0OIl', sizeUsd: 10 },
      { signature: bs58.encode(randomBytes(32)), sizeUsd: 10 },
      { signature: sig(), sizeUsd: 0 },
      { signature: sig(), sizeUsd: -5 },
    ]) {
      const res = await post('bob', `/crews/${pub}/messages/${callId}/copies`, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('copies only calls, never your own', async () => {
    expect((await post('bob', `/crews/${pub}/messages/${textId}/copies`, { signature: sig(), sizeUsd: 10 })).body).toMatchObject({ error: 'not_a_call' });
    expect((await post('owner', `/crews/${pub}/messages/${callId}/copies`, { signature: sig(), sizeUsd: 10 })).body).toMatchObject({ error: 'own_call' });
    expect((await post('bob', `/crews/${pub}/messages/999999999/copies`, { signature: sig(), sizeUsd: 10 })).status).toBe(404);
  });

  it('records a copy once per user and once per signature, and shows it on the call', async () => {
    const signature = sig();
    const res = await post('bob', `/crews/${pub}/messages/${callId}/copies`, { signature, sizeUsd: 25.5 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toEqual({
      copy: { messageId: callId, wallet: wallets.bob, signature, sizeUsd: 25.5, createdAt: expect.any(String) },
      copyCount: 1,
    });

    expect((await post('bob', `/crews/${pub}/messages/${callId}/copies`, { signature: sig(), sizeUsd: 5 })).body).toMatchObject({ error: 'already_copied' });
    // A non-member may copy a public crew's call — but not by claiming bob's trade.
    expect((await post('dave', `/crews/${pub}/messages/${callId}/copies`, { signature, sizeUsd: 5 })).body).toMatchObject({ error: 'signature_used' });
    expect((await post('dave', `/crews/${pub}/messages/${callId}/copies`, { signature: sig(), sizeUsd: 5 })).status).toBe(201);

    const bobView = (await get('bob', `/crews/${pub}/messages`)).body.messages.find((m: { id: number }) => m.id === callId);
    expect(bobView).toMatchObject({ copyCount: 2, copiedByMe: true });
    const carolView = (await get('carol', `/crews/${pub}/messages`)).body.messages.find((m: { id: number }) => m.id === callId);
    expect(carolView).toMatchObject({ copyCount: 2, copiedByMe: false, copiers: [wallets.bob, wallets.dave] });
  });
});

describe('lists and the leaderboard', () => {
  it('lists my crews with counts and the last message', async () => {
    const res = await get('owner', '/crews?scope=mine');
    expect(res.status).toBe(200);
    expect(res.body.scope).toBe('mine');
    const byId = new Map((res.body.crews as { id: string }[]).map((c) => [c.id, c]));
    expect(byId.get(pub)).toMatchObject({ myRole: 'owner', memberCount: 2, callCount: 2, lastMessage: { kind: 'system', author: walletShort(wallets.owner) } });
    expect(byId.get(inv)).toMatchObject({ myRole: 'owner', privacy: 'invite', memberCount: 2, lastMessage: { text: 'm19', kind: 'text', author: walletShort(wallets.carol) } });
    expect((await get('bob', '/crews')).body.crews.map((c: { id: string }) => c.id)).toEqual([pub]);
  });

  it('feeds me the calls from my crews, never my own, and pages forward with after', async () => {
    const bobs = (await get('bob', '/crews/feed')).body.calls as { id: number; crew: { id: string }; author: { userId: string } }[];
    expect(bobs.length).toBeGreaterThan(0);
    expect(bobs.every((m) => m.crew.id === pub && m.author.userId !== users.bob)).toBe(true);
    expect(bobs.map((m) => m.id)).toEqual([...bobs.map((m) => m.id)].sort((a, b) => b - a));
    expect((await get('bob', `/crews/feed?after=${bobs[0]!.id}`)).body.calls).toEqual([]);
    // Carol is only in the invite crew, which has no calls from anyone else.
    expect(((await get('carol', '/crews/feed')).body.calls as { crew: { id: string } }[]).every((m) => m.crew.id !== pub)).toBe(true);
  });

  it('discovers public crews only, biggest first, and searches by handle or name', async () => {
    const res = await get('carol', `/crews?scope=discover&q=${run}`);
    const ids = (res.body.crews as { id: string }[]).map((c) => c.id);
    expect(ids).toContain(pub);
    expect(ids).not.toContain(inv);
    // The full crew (200 members) outranks the two-member one.
    expect(ids.indexOf(pub)).toBeGreaterThan(0);
    expect(res.body.crews[0].memberCount).toBe(MAX_MEMBERS);

    expect((await get('carol', '/crews?scope=discover&q=Alpha%20Desk')).body.crews.map((c: { id: string }) => c.id)).toContain(pub);
    // `_` is a literal underscore, not a wildcard.
    expect((await get('carol', `/crews?scope=discover&q=${encodeURIComponent('alph_')}`)).body.crews.map((c: { id: string }) => c.id)).not.toContain(pub);
    expect((await get('carol', '/crews?scope=everyone')).status).toBe(400);
  });

  it('counts calls and copies per caller across public crews, and nothing from invite-only ones', async () => {
    // An invite-only call with a copy, which must not count.
    const hidden = await post('owner', `/crews/${inv}/messages`, { call: perpCall });
    expect(hidden.status).toBe(201);
    expect((await post('carol', `/crews/${inv}/messages/${hidden.body.message.id}/copies`, { signature: sig(), sizeUsd: 5 })).status).toBe(201);

    const res = await get('dave', '/crews/leaderboard');
    expect(res.status).toBe(200);
    const leaders = res.body.leaders as { userId: string }[];
    expect(leaders.find((l) => l.userId === users.owner)).toMatchObject({
      wallet: wallets.owner,
      walletShort: walletShort(wallets.owner),
      calls: 1,
      copies: 2,
      crews: 1,
      rank: expect.any(Number),
    });
    expect(leaders.find((l) => l.userId === users.bob)).toMatchObject({ calls: 1, copies: 0 });
    expect(leaders.find((l) => l.userId === users.carol)).toBeUndefined();
  });
});

describe('a trader’s profile (2026-11-13)', () => {
  it('shows an outsider only the public calls, their copies and the public crews', async () => {
    const res = await get('dave', `/traders/${wallets.owner}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      wallet: wallets.owner,
      walletShort: walletShort(wallets.owner),
      isMe: false,
      stats: { calls: 1, copies: 2, copiers: 2, crews: 1 },
    });
    expect(res.body.calls).toHaveLength(1);
    expect(res.body.calls[0]).toMatchObject({
      kind: 'call',
      call: { market: 'SOL-PERP', side: 'long', entryPrice: 150 },
      copyCount: 2,
      copiedByMe: true,
      crew: { id: pub, privacy: 'public' },
    });
    expect(res.body.crews).toEqual([expect.objectContaining({ id: pub, role: 'owner', mine: false })]);
  });

  it('adds the invite-only crews the reader is in, with their calls and copies', async () => {
    const res = await get('carol', `/traders/${wallets.owner}`);
    expect(res.body.stats).toEqual({ calls: 2, copies: 3, copiers: 3, crews: 2 });
    expect(res.body.calls.map((m: { crew: { id: string } }) => m.crew.id)).toEqual([inv, pub]);
    expect(res.body.crews.find((c: { id: string }) => c.id === inv)).toMatchObject({ privacy: 'invite', mine: true });
  });

  it('knows when the reader is looking at their own profile', async () => {
    expect((await get('owner', `/traders/${wallets.owner}`)).body.isMe).toBe(true);
  });

  it('does not confirm a trader who is only in crews the reader cannot open', async () => {
    const hidden = await get('bob', `/traders/${wallets.carol}`);
    expect(hidden.status).toBe(404);
    expect(hidden.body).toMatchObject({ error: 'not_found' });
    // Dave shares an invite-only crew with carol, so he sees that one and nothing else.
    const shared = await get('dave', `/traders/${wallets.carol}`);
    expect(shared.status).toBe(200);
    expect(shared.body.crews.map((c: { id: string }) => c.id)).not.toContain(inv);
    expect(shared.body.stats).toMatchObject({ calls: 0, copies: 0 });
  });

  it('answers 404 for a wallet in no crew and 400 for something that is not a wallet', async () => {
    expect((await get('dave', `/traders/${Keypair.generate().publicKey.toBase58()}`)).status).toBe(404);
    expect((await get('dave', '/traders/0xnotsolana')).status).toBe(400);
  });

  it('needs a session', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', crewRoutes);
    expect((await guarded.request(`/traders/${wallets.owner}`)).status).toBe(401);
  });
});

describe('real time, replies and pins (2026-11-13)', () => {
  let room = '';
  beforeAll(async () => {
    const res = await post('owner', '/crews', { handle: handle('live'), name: 'Live room', privacy: 'public' });
    room = res.body.crew.id;
    expect((await post('carol', `/crews/${room}/join`)).status).toBe(200);
  });

  it('holds a read with wait until a post arrives, then returns it at once', async () => {
    const first = await get('carol', `/crews/${room}/messages`);
    const after = first.body.messages.at(-1).id;
    const t0 = Date.now();
    const held = get('carol', `/crews/${room}/messages?after=${after}&wait=10`);
    await new Promise((r) => setTimeout(r, 400));
    const sent = await post('owner', `/crews/${room}/messages`, { text: 'Opening bell' });
    expect(sent.status).toBe(201);
    const res = await held;
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m: { text: string }) => m.text)).toEqual(['Opening bell']);
    expect(Date.now() - t0).toBeLessThan(5_000);
  });

  it('answers an empty page after the wait when nothing is posted', async () => {
    const latest = (await get('carol', `/crews/${room}/messages`)).body.messages.at(-1).id;
    const t0 = Date.now();
    const res = await get('carol', `/crews/${room}/messages?after=${latest}&wait=1`);
    expect(res.body.messages).toEqual([]);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
  });

  it('refuses a wait longer than the cap', async () => {
    expect((await get('carol', `/crews/${room}/messages?after=1&wait=120`)).status).toBe(400);
  });

  it('carries a preview of the message a reply answers, and refuses a reply into another crew', async () => {
    const call = await post('owner', `/crews/${room}/messages`, { call: perpCall });
    const reply = await post('carol', `/crews/${room}/messages`, { text: 'In at that entry?', replyTo: call.body.message.id });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    expect(reply.body.message.replyTo).toMatchObject({ id: call.body.message.id, walletShort: walletShort(wallets.owner), kind: 'call' });
    const elsewhere = await post('owner', '/crews', { handle: handle('other'), name: 'Other', privacy: 'public' });
    const stray = await post('owner', `/crews/${elsewhere.body.crew.id}/messages`, { text: 'hi', replyTo: call.body.message.id });
    expect(stray.status).toBe(404);
  });

  it('lets the owner pin a message, shows it on every read, and refuses a member', async () => {
    const msg = await post('owner', `/crews/${room}/messages`, { text: 'Rules: size small.' });
    expect((await post('carol', `/crews/${room}/pin`, { messageId: msg.body.message.id })).status).toBe(403);
    expect((await post('owner', `/crews/${room}/pin`, { messageId: msg.body.message.id })).status).toBe(200);
    const read = await get('carol', `/crews/${room}/messages`);
    expect(read.body.pinned).toMatchObject({ id: msg.body.message.id, text: 'Rules: size small.' });
    expect((await post('owner', `/crews/${room}/pin`, { messageId: null })).status).toBe(200);
    expect((await get('carol', `/crews/${room}/messages`)).body.pinned).toBeNull();
  });

  it('answers a held read at once when the pin changes, with the new pin and no messages', async () => {
    const msg = await post('owner', `/crews/${room}/messages`, { text: 'Pin me.' });
    const after = msg.body.message.id;
    const t0 = Date.now();
    const held = get('carol', `/crews/${room}/messages?after=${after}&wait=10`);
    await new Promise((r) => setTimeout(r, 400));
    expect((await post('owner', `/crews/${room}/pin`, { messageId: after })).status).toBe(200);
    const res = await held;
    expect(res.body.messages).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(res.body.pinned).toMatchObject({ id: after, text: 'Pin me.' });
  }, 15_000);
});

describe('clubs: stickers, reactions, agents and presence (2026-11-21)', () => {
  let room = '';
  let agentId = '';
  beforeAll(async () => {
    const res = await post('owner', '/crews', { handle: handle('club'), name: 'Club room', privacy: 'public' });
    room = res.body.crew.id;
    expect((await post('carol', `/crews/${room}/join`)).status).toBe(200);
  });
  afterAll(async () => {
    if (agentId) await query(`DELETE FROM agents WHERE id = $1`, [agentId]);
  });

  it('posts a sticker as its pack/slot id, and refuses anything shaped otherwise', async () => {
    const sent = await post('carol', `/crews/${room}/messages`, { sticker: 'perps/01' });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body.message).toMatchObject({ kind: 'sticker', text: 'perps/01', agent: null, reactions: [] });
    for (const sticker of ['perps', 'Perps/01', 'perps/1', '../x/01', 'perps/01 hi'])
      expect((await post('carol', `/crews/${room}/messages`, { sticker })).status, sticker).toBe(400);
    expect((await post('carol', `/crews/${room}/messages`, { sticker: 'perps/01', text: 'both' })).status).toBe(400);
    const reply = await post('owner', `/crews/${room}/messages`, { text: 'ha', replyTo: sent.body.message.id });
    expect(reply.body.message.replyTo).toMatchObject({ kind: 'sticker', text: 'perps/01' });
  });

  it('counts reactions per emoji with mine, caps one person at three, and takes one back', async () => {
    const msg = (await post('owner', `/crews/${room}/messages`, { text: 'SOL looks strong' })).body.message;
    const path = `/crews/${room}/messages/${msg.id}/reactions`;
    expect((await post('carol', path, { emoji: '🔥' })).status).toBe(201);
    expect((await post('carol', path, { emoji: '🔥' })).status).toBe(200);
    const owner = await post('owner', path, { emoji: '🔥' });
    expect(owner.body.reactions).toEqual([{ emoji: '🔥', count: 2, mine: true }]);
    await post('carol', path, { emoji: '👍🏽' });
    await post('carol', path, { emoji: '🇺🇸' });
    const full = await post('carol', path, { emoji: '❤️' });
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('too_many_reactions');
    const read = await get('carol', `/crews/${room}/messages`);
    const seen = read.body.messages.find((m: { id: number }) => m.id === msg.id);
    expect(seen.reactions[0]).toEqual({ emoji: '🔥', count: 2, mine: true });
    expect(seen.reactions).toHaveLength(3);
    const back = await call('carol', 'DELETE', `${path}?emoji=${encodeURIComponent('🔥')}`);
    expect(back.status).toBe(200);
    expect(back.body.reactions.find((r: { emoji: string }) => r.emoji === '🔥')).toEqual({ emoji: '🔥', count: 1, mine: false });
  });

  it('refuses words, two emoji, non-members and system lines as reactions', async () => {
    const msg = (await post('owner', `/crews/${room}/messages`, { text: 'gm' })).body.message;
    const path = `/crews/${room}/messages/${msg.id}/reactions`;
    for (const emoji of ['lol', '🔥🔥', '', '🔥 ', 'a🔥']) {
      const res = await post('carol', path, { emoji });
      if (emoji === '🔥 ') expect(res.status).toBe(201); // trimmed to one emoji
      else expect(res.status, emoji).toBe(400);
    }
    expect((await post('dave', path, { emoji: '👍' })).status).toBe(403);
    const sys = (await query<{ id: string }>(`SELECT id FROM crew_messages WHERE crew_id = $1 AND kind = 'system' LIMIT 1`, [room]))[0]!;
    expect((await post('owner', `/crews/${room}/messages/${sys.id}/reactions`, { emoji: '👍' })).status).toBe(409);
    expect((await post('owner', `/crews/${room}/messages/99999999/reactions`, { emoji: '👍' })).status).toBe(404);
  });

  it('wakes a held read on a reaction and hands back the message with its reactions and a new cursor', async () => {
    const msg = (await post('owner', `/crews/${room}/messages`, { text: 'React to me' })).body.message;
    const first = await get('carol', `/crews/${room}/messages`);
    const after = first.body.messages.at(-1).id;
    const rx = first.body.rx;
    expect(typeof rx).toBe('number');
    const t0 = Date.now();
    const held = get('carol', `/crews/${room}/messages?after=${after}&wait=10&rx=${rx}`);
    await new Promise((r) => setTimeout(r, 400));
    expect((await post('owner', `/crews/${room}/messages/${msg.id}/reactions`, { emoji: '🚀' })).status).toBe(201);
    const res = await held;
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(res.body.messages).toEqual([]);
    expect(res.body.reactions).toEqual([{ messageId: msg.id, reactions: [{ emoji: '🚀', count: 1, mine: false }] }]);
    expect(res.body.rx).toBeGreaterThan(rx);
    // From the new cursor nothing has moved, so the next read waits again.
    const quiet = await get('carol', `/crews/${room}/messages?after=${after}&wait=1&rx=${res.body.rx}`);
    expect(quiet.body.reactions).toEqual([]);
    // A reaction taken back is a change too.
    await call('owner', 'DELETE', `/crews/${room}/messages/${msg.id}/reactions?emoji=${encodeURIComponent('🚀')}`);
    const gone = await get('carol', `/crews/${room}/messages?after=${after}&rx=${res.body.rx}`);
    expect(gone.body.reactions).toEqual([{ messageId: msg.id, reactions: [] }]);
  }, 15_000);

  it('names the agent behind a message, and counts members with the room open as online', async () => {
    const wallet = (await query<{ id: string }>(`SELECT id FROM wallets WHERE user_id = $1`, [users.owner]))[0]!;
    agentId = `crew-test-agent-${run}`;
    await query(`INSERT INTO agents (id, wallet_id, persona_id, name) VALUES ($1, $2, 'momentum', 'Scout')`, [agentId, wallet.id]);
    await query(
      `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text, call, agent_id)
       VALUES ($1, $2, $3, 'call', '', $4, $5)`,
      [room, users.owner, wallets.owner, JSON.stringify(perpCall), agentId],
    );
    const read = await get('carol', `/crews/${room}/messages`);
    expect(read.body.messages.at(-1).agent).toEqual({ id: agentId, name: 'Scout', art: 'momentum' });
    expect(read.body.messages.at(-2).agent).toBeNull();
    // Carol and the owner both read the room in this test run; Bob never opened it.
    await get('owner', `/crews/${room}/messages`);
    expect((await get('bob', `/crews/${room}`)).body.crew.onlineCount).toBe(2);
  });
});

describe('leaving', () => {
  it('keeps the owner while others remain, lets a member go, and refuses someone not in it', async () => {
    expect((await post('owner', `/crews/${pub}/leave`)).body).toMatchObject({ error: 'owner_must_stay' });
    expect((await post('dave', `/crews/${pub}/leave`)).body).toMatchObject({ error: 'not_member' });

    const left = await post('bob', `/crews/${pub}/leave`);
    expect(left.status).toBe(200);
    expect(left.body).toEqual({ left: true, crewDeleted: false });
    const after = (await get('owner', `/crews/${pub}`)).body;
    expect(after.crew.memberCount).toBe(1);
    expect(after.crew.lastMessage.text).toBe(`${walletShort(wallets.bob)} left`);
  });

  it('removes the crew when its owner leaves last', async () => {
    const res = await post('owner', `/crews/${pub}/leave`);
    expect(res.body).toEqual({ left: true, crewDeleted: true });
    expect((await get('owner', `/crews/${pub}`)).status).toBe(404);
    expect(await query(`SELECT 1 FROM crew_messages WHERE crew_id = $1`, [pub])).toEqual([]);
  });
});
