/**
 * Closed beta — the routes and the gate, against a real Postgres with `20261112T184542-beta-access-and-feedback.sql`.
 *
 * LIVE because it writes to the database at DATABASE_URL. Nothing is mocked: rows and transactions are real, and the
 * session is the one the auth middleware would set (`c.set('user')`, as the other route tests do). Every user id and
 * code label is generated per run, and every row this file makes is deleted afterwards.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null npx vitest run src/routes/beta.live.test.ts
 */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { resetRateLimits } from '../http/rate-limit.js';
import { mintCodes, OPERATOR } from '../beta/store.js';
import { displayCode } from '../beta/codes.js';
import { betaGate, betaRoutes, resetBetaCache } from './beta.js';

const run = randomUUID().slice(0, 8);
const label = `beta-test-${run}`;
const uid = (name: string) => `did:privy:beta-test-${name}-${run}`;
const made: string[] = [];

/** The routes behind the gate as the server mounts them, plus one ordinary route the gate should guard. */
const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user');
  if (who) {
    made.push(who);
    c.set('user', { userId: who });
  }
  if (c.req.header('x-test-operator')) c.set('principal', { kind: 'operator', id: 'operator', name: 'operator', scopes: ['admin', 'read'] });
  await next();
});
app.onError(errorResponse);
app.use('*', betaGate);
app.route('/', betaRoutes);
app.get('/positions', (c) => c.json({ positions: [] }));

type Reply = { status: number; body: any; headers: Headers };
async function call(method: string, path: string, opts: { user?: string; operator?: boolean; body?: unknown } = {}): Promise<Reply> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.user) headers['x-test-user'] = opts.user;
  if (opts.operator) headers['x-test-operator'] = '1';
  const res = await app.request(path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* CSV */
  }
  return { status: res.status, body, headers: res.headers };
}

async function mint(n: number, o: { maxUses?: number; expiresAt?: Date | null } = {}): Promise<string[]> {
  return mintCodes(pool, { count: n, label, maxUses: o.maxUses ?? 1, expiresAt: o.expiresAt ?? null, createdBy: OPERATOR });
}

const gateWas = process.env.XORR_BETA_GATE;
beforeEach(() => {
  resetRateLimits();
  resetBetaCache();
});
afterEach(() => {
  if (gateWas === undefined) delete process.env.XORR_BETA_GATE;
  else process.env.XORR_BETA_GATE = gateWas;
});

afterAll(async () => {
  const users = [...new Set(made)];
  await query(`DELETE FROM feedback WHERE user_id = ANY($1)`, [users]);
  await query(`DELETE FROM beta_members WHERE user_id = ANY($1) OR code IN (SELECT code FROM beta_invites WHERE label = $2)`, [users, label]);
  await query(`DELETE FROM beta_invites WHERE label = $1 OR created_by = ANY($2)`, [label, users]);
  await pool.end();
});

describe('the gate', () => {
  it('changes nothing while XORR_BETA_GATE is off', async () => {
    delete process.env.XORR_BETA_GATE;
    const res = await call('GET', '/positions', { user: uid('off') });
    expect(res.status).toBe(200);
    const me = await call('GET', '/beta/me', { user: uid('off') });
    expect(me.body).toMatchObject({ gate: false, member: false, codes: [] });
  });

  it('refuses a signed-in non-member with beta_required, and lets them reach /beta and /feedback', async () => {
    process.env.XORR_BETA_GATE = '1';
    const who = uid('outside');
    const res = await call('GET', '/positions', { user: who });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'beta_required' });
    expect((await call('GET', '/beta/me', { user: who })).body).toMatchObject({ gate: true, member: false });
    const fb = await call('POST', '/feedback', { user: who, body: { kind: 'bug', text: 'I cannot get in' } });
    expect(fb.status).toBe(201);
  });

  it('never gates the public surface or the operator', async () => {
    process.env.XORR_BETA_GATE = '1';
    expect((await call('GET', '/positions')).status).toBe(200); // no user: what a public route looks like here
    expect((await call('GET', '/positions', { operator: true })).status).toBe(200);
  });

  it('opens the moment a code is redeemed, and stays open', async () => {
    process.env.XORR_BETA_GATE = '1';
    const who = uid('joiner');
    const [code] = await mint(1);
    expect((await call('GET', '/positions', { user: who })).status).toBe(403);
    const r = await call('POST', '/beta/redeem', { user: who, body: { code: displayCode(code!).toLowerCase() } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ member: true, joined: true });
    expect((await call('GET', '/positions', { user: who })).status).toBe(200);
    resetBetaCache(); // from the database, not just the cache
    expect((await call('GET', '/positions', { user: who })).status).toBe(200);
  });
});

describe('redeeming a code', () => {
  it('lets exactly one of two people racing for a single-use code in', async () => {
    const [code] = await mint(1);
    const [a, b] = [uid('race-a'), uid('race-b')];
    const replies = await Promise.all([
      call('POST', '/beta/redeem', { user: a, body: { code } }),
      call('POST', '/beta/redeem', { user: b, body: { code } }),
    ]);
    const statuses = replies.map((r) => r.status).sort();
    expect(statuses, JSON.stringify(replies.map((r) => r.body))).toEqual([200, 409]);
    expect(replies.find((r) => r.status === 409)!.body).toMatchObject({ error: 'code_used_up' });
    const [row] = await query<{ uses: number }>(`SELECT uses FROM beta_invites WHERE code = $1`, [code]);
    expect(row!.uses).toBe(1);
    const [n] = await query<{ n: number }>(`SELECT count(*)::int AS n FROM beta_members WHERE code = $1`, [code]);
    expect(n!.n).toBe(1);
  });

  it('is idempotent: the same person redeeming twice at once spends the code once', async () => {
    const [code] = await mint(1, { maxUses: 5 });
    const who = uid('twice');
    const replies = await Promise.all([
      call('POST', '/beta/redeem', { user: who, body: { code } }),
      call('POST', '/beta/redeem', { user: who, body: { code } }),
    ]);
    expect(replies.map((r) => r.status)).toEqual([200, 200]);
    expect(replies.map((r) => r.body.joined).sort()).toEqual([false, true]);
    const [row] = await query<{ uses: number }>(`SELECT uses FROM beta_invites WHERE code = $1`, [code]);
    expect(row!.uses).toBe(1);
  });

  it('says why a code did not work: invalid, used up, expired, revoked', async () => {
    const who = uid('refused');
    const bad = await call('POST', '/beta/redeem', { user: who, body: { code: 'not a code' } });
    expect([bad.status, bad.body.error]).toEqual([400, 'invalid_code']);
    const unknown = await call('POST', '/beta/redeem', { user: who, body: { code: 'AAAAA-AAAAA' } });
    expect([unknown.status, unknown.body.error]).toEqual([404, 'invalid_code']);

    const [used] = await mint(1);
    await call('POST', '/beta/redeem', { user: uid('first'), body: { code: used } });
    const usedUp = await call('POST', '/beta/redeem', { user: who, body: { code: used } });
    expect([usedUp.status, usedUp.body.error]).toEqual([409, 'code_used_up']);

    const [old] = await mint(1);
    await query(`UPDATE beta_invites SET expires_at = now() - interval '1 minute' WHERE code = $1`, [old]);
    const expired = await call('POST', '/beta/redeem', { user: who, body: { code: old } });
    expect([expired.status, expired.body.error]).toEqual([410, 'code_expired']);

    const [off] = await mint(1);
    const rv = await call('POST', `/ops/beta/codes/${off}/revoke`, { operator: true });
    expect(rv.status).toBe(200);
    const revoked = await call('POST', '/beta/redeem', { user: who, body: { code: off } });
    expect([revoked.status, revoked.body.error]).toEqual([410, 'code_revoked']);

    // None of those refusals made a member or spent anything.
    expect(await query(`SELECT 1 FROM beta_members WHERE user_id = $1`, [who])).toHaveLength(0);
  });

  it('is rate limited per person', async () => {
    const who = uid('guesser');
    const replies = [];
    for (let i = 0; i < 11; i++) replies.push(await call('POST', '/beta/redeem', { user: who, body: { code: 'BBBBB-BBBBB' } }));
    expect(replies.slice(0, 10).every((r) => r.status === 404)).toBe(true);
    expect(replies[10]!.status).toBe(429);
    expect(replies[10]!.headers.get('retry-after')).toBeTruthy();
  });
});

describe('a member’s own invite codes', () => {
  it('are minted on joining, the per-member number and never more, and count who joined with them', async () => {
    const [code] = await mint(1);
    const host = uid('host');
    await call('POST', '/beta/redeem', { user: host, body: { code } });
    const me = await call('GET', '/beta/me', { user: host });
    expect(me.body).toMatchObject({ member: true, invitesPerMember: 3, joinedFromMyCodes: 0 });
    expect(me.body.codes).toHaveLength(3);
    expect(me.body.codes[0]).toMatchObject({ uses: 0, maxUses: 1, left: 1, revoked: false, joined: 0 });

    const friend = uid('friend');
    const share = me.body.codes[0].display;
    expect((await call('POST', '/beta/redeem', { user: friend, body: { code: share } })).status).toBe(200);

    const again = await call('GET', '/beta/me', { user: host });
    expect(again.body.codes).toHaveLength(3); // a used code does not earn a new one
    expect(again.body.joinedFromMyCodes).toBe(1);
    expect(again.body.codes.find((c: any) => c.display === share)).toMatchObject({ uses: 1, left: 0, joined: 1 });
  });
});

describe('ops', () => {
  it('is refused without the operator credential — 401 from the real auth middleware, 403 for a person', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', betaRoutes);
    for (const [method, path] of [
      ['POST', '/ops/beta/codes'],
      ['GET', '/ops/beta/codes'],
      ['GET', '/ops/beta/members'],
      ['POST', '/ops/beta/codes/AAAAAAAAAA/revoke'],
      ['GET', '/ops/feedback'],
    ] as const) {
      const anon = await guarded.request(path, { method });
      expect(anon.status, `${method} ${path}`).toBe(401);
      const person = await call(method, path, { user: uid('nosy'), body: method === 'POST' ? { count: 1 } : undefined });
      expect(person.status, `${method} ${path}`).toBe(403);
      expect(person.body).toMatchObject({ error: 'forbidden' });
    }
  });

  it('mints a labelled batch as JSON or CSV, lists it with use counts, and counts members', async () => {
    const json = await call('POST', '/ops/beta/codes', { operator: true, body: { count: 5, label } });
    expect(json.status).toBe(201);
    expect(json.body.codes).toHaveLength(5);
    expect(json.body.codes[0].display).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(json.headers.get('cache-control')).toBe('no-store');

    const csv = await call('POST', '/ops/beta/codes?format=csv', { operator: true, body: { count: 3, label } });
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    const lines = (csv.body as string).trim().split('\n');
    expect(lines[0]).toBe('code,label,max_uses,expires_at');
    expect(lines).toHaveLength(4);

    const list = await call('GET', `/ops/beta/codes?label=${encodeURIComponent(label)}`, { operator: true });
    expect(list.status).toBe(200);
    expect(list.body.count).toBeGreaterThanOrEqual(8);
    expect(list.body.codes[0]).toHaveProperty('uses');
    expect(list.body.codes[0]).toHaveProperty('joined');

    const members = await call('GET', '/ops/beta/members', { operator: true });
    expect(members.status).toBe(200);
    expect(typeof members.body.members).toBe('number');
    expect(members.body.byLabel.find((l: any) => l.label === label)?.members).toBeGreaterThanOrEqual(1);
  });

  it('refuses a mint it cannot honour', async () => {
    for (const body of [{ count: 0 }, { count: 2001 }, { count: 1, maxUses: 0 }, { count: 1, expiresAt: '2020-01-01T00:00:00Z' }]) {
      const res = await call('POST', '/ops/beta/codes', { operator: true, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('feedback', () => {
  it('stores a valid message with what the app attached, and ops can read it back', async () => {
    const who = uid('tester');
    const res = await call('POST', '/feedback', {
      user: who,
      body: { kind: 'idea', text: '  A dark mode toggle  ', screen: '/you', appVersion: '1.0.0 (abc1234)', platform: 'ios' },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const list = await call('GET', '/ops/feedback?kind=idea&limit=50', { operator: true });
    const mine = list.body.feedback.find((f: any) => f.id === res.body.id);
    expect(mine).toMatchObject({ userId: who, kind: 'idea', text: 'A dark mode toggle', screen: '/you', platform: 'ios' });
  });

  it('refuses an empty, an overlong or an unknown kind of message', async () => {
    const who = uid('validator');
    for (const body of [
      { kind: 'bug', text: '   ' },
      { kind: 'bug', text: 'x'.repeat(2001) },
      { kind: 'rant', text: 'hello' },
      { text: 'no kind' },
    ]) {
      const res = await call('POST', '/feedback', { user: who, body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toBe('invalid_request');
    }
    expect(await query(`SELECT 1 FROM feedback WHERE user_id = $1`, [who])).toHaveLength(0);
  });

  it('is rate limited per person', async () => {
    const who = uid('chatty');
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await call('POST', '/feedback', { user: who, body: { kind: 'other', text: `note ${i}` } })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 201, 429]);
  });
});
