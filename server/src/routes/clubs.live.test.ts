/**
 * Chats and clubs (`routes/clubs.ts`) and a club agent's calls (`crew/agent-calls.ts`), against a real Postgres with
 * every migration applied.
 *
 * LIVE because it writes to the database at DATABASE_URL. Nothing is mocked: the crews, messages, agents and audit rows
 * are real rows, written the way the routes and the trading paths write them (`audit/log.ts` appends the trade), and the
 * session is the one the auth middleware would set. Every id is generated per run and every row it makes is deleted.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/<db> XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null LIVE=1 npx vitest run src/routes/clubs.live.test.ts
 */
import { randomUUID } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { one, pool, query } from '../db/index.js';
import { append } from '../audit/log.js';
import { errorResponse } from '../http/errors.js';
import { stopListener } from '../crew/live.js';
import { agentCallSweep } from '../crew/agent-calls.js';
import { crewRoutes, resetCrewRateLimit } from './crews.js';
import { clubRoutes } from './clubs.js';
import { socialRoutes } from './social.js';

const run = randomUUID().slice(0, 8);
const users = {
  owner: `did:privy:club-test-owner-${run}`,
  bob: `did:privy:club-test-bob-${run}`,
  carol: `did:privy:club-test-carol-${run}`,
};
type Who = keyof typeof users;
const wallets: Record<Who, string> = {
  owner: Keypair.generate().publicKey.toBase58(),
  bob: Keypair.generate().publicKey.toBase58(),
  carol: Keypair.generate().publicKey.toBase58(),
};
const walletIds: Record<Who, string> = { owner: randomUUID(), bob: randomUUID(), carol: randomUUID() };
const agentId = `club-test-agent-${run}`;
const bobAgentId = `club-test-bob-agent-${run}`;

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', crewRoutes);
app.route('/', clubRoutes);
app.route('/', socialRoutes);

type Reply = { status: number; body: any };
async function call(who: Who, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': who },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const get = (who: Who, path: string) => call(who, 'GET', path);
const post = (who: Who, path: string, body: unknown = {}) => call(who, 'POST', path, body);

let club = '';
let hidden = '';

beforeAll(async () => {
  for (const who of Object.keys(users) as Who[]) {
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'club-test')`, [
      walletIds[who],
      users[who],
      wallets[who],
    ]);
  }
  await query(`INSERT INTO user_profiles (user_id, display_name, handle) VALUES ($1, 'Kai', $2)`, [users.bob, `kai_${run}`]);
  await query(
    `INSERT INTO agents (id, wallet_id, persona_id, name, hired) VALUES ($1, $2, 'momentum-scout', 'Momentum Scout', true)`,
    [agentId, walletIds.owner],
  );
  await query(
    `INSERT INTO agents (id, wallet_id, persona_id, name, hired) VALUES ($1, $2, 'earnings-desk', 'Earnings Desk', true)`,
    [bobAgentId, walletIds.bob],
  );
  const made = await post('owner', '/crews', { handle: `clb_${run}`, name: `Club ${run}`, privacy: 'public' });
  club = made.body.crew.id;
  const secret = await post('owner', '/crews', { handle: `hid_${run}`, name: `Hidden ${run}`, privacy: 'invite' });
  hidden = secret.body.crew.id;
  await post('bob', `/crews/${club}/join`);
});

afterAll(async () => {
  const ids = Object.values(users);
  await query(`DELETE FROM chat_prefs WHERE user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM crews WHERE owner_user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM direct_messages WHERE sender_user = ANY($1) OR recipient_user = ANY($1)`, [ids]);
  await query(`DELETE FROM follows WHERE follower_user = ANY($1) OR followee_user = ANY($1)`, [ids]);
  await query(`DELETE FROM user_profiles WHERE user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM agents WHERE id = ANY($1)`, [[agentId, bobAgentId]]);
  // The audit trail is append-only by design; the rows this file wrote stay, on wallets that no longer exist.
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [ids]);
  await stopListener();
  await pool.end();
});

beforeEach(() => resetCrewRateLimit());

describe('the chat list', () => {
  it('lists each club you are in with its last message by name, and counts what you have not read', async () => {
    await post('bob', `/crews/${club}/messages`, { text: 'gm, in at 180?' });
    const list = await get('owner', '/chats');
    expect(list.status).toBe(200);
    const row = list.body.clubs.find((r: any) => r.id === club);
    expect(row.last.text).toBe('gm, in at 180?');
    expect(row.last.sender).toMatchObject({ isMe: false, name: 'Kai', agent: null });
    expect(row.unread).toBe(1);
    expect(list.body.clubs.some((r: any) => r.id === hidden)).toBe(true);
    // Bob's own message is not news to Bob, and the join line is never counted.
    expect((await get('bob', '/chats')).body.clubs.find((r: any) => r.id === club).unread).toBe(0);
  });

  it('reads a club up to its newest message, and only for a member', async () => {
    expect((await post('owner', '/chats/read', { chat: `club:${club}` })).status).toBe(200);
    expect((await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club).unread).toBe(0);
    expect((await post('carol', '/chats/read', { chat: `club:${club}` })).status).toBe(404);
  });

  it('reads everything above what you write, as a messenger does', async () => {
    await post('bob', `/crews/${club}/messages`, { text: 'still holding' });
    expect((await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club).unread).toBe(1);
    await post('owner', `/crews/${club}/messages`, { text: 'same' });
    expect((await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club).unread).toBe(0);
  });

  it('counts an unseen call apart from words, and the badge leaves out what you muted', async () => {
    const made = await post('owner', `/crews/${club}/role`, { userId: users.bob, role: 'caller' });
    expect(made.status).toBe(200);
    await post('bob', `/crews/${club}/messages`, {
      call: { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', side: 'buy', entryPrice: 180 },
    });
    const row = (await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club);
    expect(row.unreadCalls).toBe(1);
    expect((await get('owner', '/chats/unread')).body.clubs).toBeGreaterThanOrEqual(1);
    await post('owner', '/chats/prefs', { chat: `club:${club}`, muted: true, pinned: true });
    const after = (await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club);
    expect(after.muted).toBe(true);
    expect(after.pinnedAt).toEqual(expect.any(String));
    expect((await get('owner', '/chats/unread')).body.clubs).toBe(0);
    await post('owner', '/chats/prefs', { chat: `club:${club}`, muted: false, pinned: false });
    expect((await get('owner', '/chats')).body.clubs.find((r: any) => r.id === club).pinnedAt).toBeNull();
  });

  it('lists a direct conversation with its unread count, and reads it', async () => {
    await query(`INSERT INTO follows (follower_user, followee_user, status) VALUES ($1, $2, 'accepted')`, [users.owner, users.bob]);
    expect((await post('bob', `/social/dm/${wallets.owner}`, { body: 'stop at 172' })).status).toBe(201);
    const dm = (await get('owner', '/chats')).body.dms.find((t: any) => t.wallet === wallets.bob);
    expect(dm).toMatchObject({ name: 'Kai', unread: 1, last: { body: 'stop at 172', fromMe: false } });
    expect((await post('owner', '/chats/read', { chat: `dm:${wallets.bob}` })).body.read).toBe(1);
    expect((await get('owner', '/chats')).body.dms.find((t: any) => t.wallet === wallets.bob).unread).toBe(0);
    const contacts = await get('owner', '/chats/people');
    expect(contacts.body.people.find((p: any) => p.wallet === wallets.bob)).toMatchObject({ name: 'Kai', canMessage: true });
  });

  it('searches clubs, people and messages you can see, and nothing you cannot', async () => {
    const found = await get('owner', `/chats/search?q=${encodeURIComponent('172')}`);
    expect(found.body.messages.some((m: any) => m.wallet === wallets.bob)).toBe(true);
    const people = await get('owner', `/chats/search?q=kai_${run}`);
    expect(people.body.people.map((p: any) => p.wallet)).toContain(wallets.bob);
    const clubs = await get('carol', `/chats/search?q=${run}`);
    expect(clubs.body.clubs.map((c: any) => c.id)).toContain(club);
    expect(clubs.body.clubs.map((c: any) => c.id)).not.toContain(hidden);
    expect((await get('carol', `/chats/search?q=${encodeURIComponent('in at 180')}`)).body.messages).toEqual([]);
  });
});

describe('a club card and the top clubs', () => {
  it('returns the last 30 days of calls with members’ names, and keeps an invite-only club to its members', async () => {
    const card = await get('carol', `/clubs/${club}/card`);
    expect(card.status).toBe(200);
    expect(card.body.calls30d[0].call).toMatchObject({ market: 'NVDAx', side: 'buy' });
    expect(card.body.people[users.bob]).toMatchObject({ name: 'Kai' });
    expect((await get('carol', `/clubs/${hidden}/card`)).status).toBe(403);
    const top = await get('carol', `/clubs/top?q=${run}`);
    expect(top.body.clubs.map((c: any) => c.id)).toEqual([club]);
    expect(top.body.clubs[0]).toMatchObject({ memberCount: 2, callCount: 1 });
  });
});

describe('agents in a club', () => {
  it('lets the owner add their own hired agent, once, and nobody add someone else’s', async () => {
    const listed = await get('owner', `/clubs/${club}/agents`);
    expect(listed.body).toMatchObject({ canAdd: true, agents: [], hired: [{ id: agentId, added: false }] });
    expect((await post('owner', `/clubs/${club}/agents`, { agentId })).status).toBe(201);
    expect((await post('owner', `/clubs/${club}/agents`, { agentId })).status).toBe(409);
    expect((await post('owner', `/clubs/${club}/agents`, { agentId: bobAgentId })).status).toBe(404);
    expect((await post('carol', `/clubs/${club}/agents`, { agentId })).status).toBe(403);
    const after = await get('bob', `/clubs/${club}/agents`);
    expect(after.body.agents).toMatchObject([{ id: agentId, name: 'Momentum Scout', mine: false }]);
    const last = await one<{ text: string; kind: string }>(
      `SELECT text, kind FROM crew_messages WHERE crew_id = $1 ORDER BY id DESC LIMIT 1`,
      [club],
    );
    expect(last).toEqual({ text: 'Momentum Scout joined', kind: 'system' });
  });

  it('posts the agent’s trade as one call with agent_id set, and never the owner’s own trade', async () => {
    await append({
      walletId: walletIds.owner,
      agent: 'Momentum Scout',
      action: 'Bought NVDAx',
      detail: 'Took the break over 180.',
      amount: '$25.00',
      kind: 'trade',
      signature: `sig-${run}-1`,
      payload: { persona: 'momentum-scout', symbol: 'NVDAx', price: 181.25, usd: 25, stopPrice: 172, targetPrice: 199 },
    });
    await append({
      walletId: walletIds.owner,
      agent: 'You',
      action: 'Bought TSLAx',
      detail: 'Bought by hand at $400.00.',
      amount: '$10.00',
      kind: 'trade',
      signature: `sig-${run}-2`,
      payload: { symbol: 'TSLAx' },
    });
    const posted = await agentCallSweep();
    expect(posted).toBeGreaterThanOrEqual(1);
    const calls = await query<{ agent_id: string; call: any; author_user_id: string }>(
      `SELECT agent_id, call, author_user_id FROM crew_messages WHERE crew_id = $1 AND kind = 'call' AND agent_id IS NOT NULL`,
      [club],
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      agent_id: agentId,
      author_user_id: users.owner,
      call: { kind: 'stocks', market: 'NVDAx', side: 'buy', entryPrice: 181.25, sl: 172, tp: 199 },
    });
    // Run again: the same trade is never posted twice.
    await agentCallSweep();
    const again = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM crew_messages WHERE crew_id = $1 AND agent_id = $2 AND kind = 'call'`,
      [club, agentId],
    );
    expect(again?.n).toBe(1);
    // The room reads it as the agent's call.
    const room = await get('bob', `/crews/${club}/messages`);
    const msg = room.body.messages.find((m: any) => m.kind === 'call' && m.agent);
    expect(msg.agent).toMatchObject({ id: agentId, name: 'Momentum Scout' });
    // The list names the agent as the sender.
    const row = (await get('bob', '/chats')).body.clubs.find((r: any) => r.id === club);
    expect(row.last.sender).toMatchObject({ name: 'Momentum Scout', agent: { id: agentId } });
  });

  it('stops posting once the agent is taken out, which only the club’s owner or the agent’s owner may do', async () => {
    expect((await call('bob', 'DELETE', `/clubs/${club}/agents/${agentId}`)).status).toBe(403);
    expect((await call('owner', 'DELETE', `/clubs/${club}/agents/${agentId}`)).status).toBe(200);
    await append({
      walletId: walletIds.owner,
      agent: 'Momentum Scout',
      action: 'Bought AAPLx',
      detail: 'Another breakout.',
      amount: '$20.00',
      kind: 'trade',
      signature: `sig-${run}-3`,
      payload: { persona: 'momentum-scout', symbol: 'AAPLx', price: 230 },
    });
    await agentCallSweep();
    const n = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM crew_messages WHERE crew_id = $1 AND kind = 'call' AND call->>'market' = 'AAPLx'`,
      [club],
    );
    expect(n?.n).toBe(0);
  });
});
