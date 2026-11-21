/**
 * Chats and clubs (2026-11-21): the reads behind the Telegram-style chat list, and agents in clubs.
 *
 *   GET    /chats                      every club you are in and every direct conversation, each with its last message
 *                                      (who said it), unread count, unseen calls, pin and mute; and your agent rows' prefs
 *   POST   /chats/read                 mark a club or a conversation read up to its newest message
 *   POST   /chats/prefs                pin or mute a row of your list (`club:<id>`, `dm:<wallet>`, `agent:<name>`)
 *   GET    /chats/search?q=            clubs, people and messages you can see that match
 *   GET    /chats/people?q=            people to start a conversation with: your contacts, or a search
 *   GET    /clubs/top?q=               public clubs (and yours) with their last 30 days of calls, for ranking
 *   GET    /clubs/:id/card             a club's profile: 30-day calls, copies, members' names and the pinned message
 *   GET    /clubs/:id/agents           the agents in a club, and which of your hired agents you could add
 *   POST   /clubs/:id/agents           add one of your hired agents (the owner and callers only)
 *   DELETE /clubs/:id/agents/:agentId  take an agent out (the club's owner, or the agent's own owner)
 *
 * A club is a crew (`routes/crews.ts`); these routes only read it and keep the list's own records (`club_reads`,
 * `chat_prefs`, `club_agents`). An agent in a club posts its trades there through `crew/agent-calls.ts`. Every path needs
 * a session. Nothing here returns a number the database does not hold: a call's return is priced by the app at live
 * prices, as a trader's record is (`src/crew/traderRecord.ts`).
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { one, query } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { WALLET_ORDER } from './wallet-context.js';
import { walletShort } from './crews.js';
import { announce } from '../crew/live.js';

export const clubRoutes = new Hono();

/** How many agents one club holds. Past this the room is a ticker, not a club. */
export const MAX_CLUB_AGENTS = 12;
const crewId = z.string().uuid();
const Wallet = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Not a Solana address');
const Chat = z
  .string()
  .trim()
  .regex(/^(club|dm|agent):.{1,80}$/, 'a chat is club:<id>, dm:<wallet> or agent:<name>');

type Person = { name: string; handle: string | null; avatar: string | null; wallet: string | null };

/** What a screen calls someone: their name, else @handle, else the short wallet. */
function nameOf(p: { display_name?: string | null; handle?: string | null }, wallet: string | null | undefined): string {
  return p.display_name ?? (p.handle ? `@${p.handle}` : null) ?? (wallet ? walletShort(wallet) : 'Someone');
}

/** Name, handle, avatar and current wallet for each user id, in one read. */
async function people(userIds: readonly string[]): Promise<Map<string, Person>> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map();
  const rows = await query<{
    user_id: string;
    display_name: string | null;
    handle: string | null;
    avatar: string | null;
    address: string | null;
  }>(
    `SELECT u.id AS user_id, p.display_name, p.handle, p.avatar, w.address
       FROM unnest($1::text[]) AS u(id)
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (SELECT address FROM wallets WHERE user_id = u.id ${WALLET_ORDER} LIMIT 1) w ON true`,
    [ids],
  );
  return new Map(
    rows.map((r) => [r.user_id, { name: nameOf(r, r.address), handle: r.handle, avatar: r.avatar, wallet: r.address }]),
  );
}

/** The account behind a wallet. */
async function userAt(wallet: string): Promise<string | null> {
  return (await one<{ user_id: string }>(`SELECT user_id FROM wallets WHERE address = $1 LIMIT 1`, [wallet]))?.user_id ?? null;
}

/** The reader's role in a club, and whether they may read it at all. */
async function access(id: string, userId: string) {
  return one<{ privacy: 'public' | 'invite'; role: 'owner' | 'caller' | 'member' | null; pinned_message_id: string | null }>(
    `SELECT c.privacy, m.role, c.pinned_message_id FROM crews c
       LEFT JOIN crew_members m ON m.crew_id = c.id AND m.user_id = $2
      WHERE c.id = $1`,
    [id, userId],
  );
}
const notFound = (c: Context) => c.json({ error: 'not_found', detail: 'No club with that id.' }, 404);
const membersOnly = (c: Context) =>
  c.json({ error: 'members_only', detail: 'This club is invite-only; it is for its members.' }, 403);

type LastRow = {
  last_id: string | null;
  last_kind: string | null;
  last_text: string | null;
  last_call: Record<string, unknown> | null;
  last_at: Date | null;
  last_user: string | null;
  last_wallet: string | null;
  last_agent_id: string | null;
  last_agent: string | null;
  last_agent_persona: string | null;
  last_name: string | null;
  last_handle: string | null;
};

/** A club's last message as the list shows it: what it was and who sent it, by name. */
function lastOf(r: LastRow, me: string) {
  if (r.last_id == null || !r.last_at) return null;
  return {
    id: Number(r.last_id),
    kind: r.last_kind,
    text: r.last_text ?? '',
    call: r.last_call,
    createdAt: r.last_at.toISOString(),
    sender: {
      isMe: r.last_user === me && !r.last_agent_id,
      name: r.last_agent ?? nameOf({ display_name: r.last_name, handle: r.last_handle }, r.last_wallet),
      agent: r.last_agent_id && r.last_agent ? { id: r.last_agent_id, name: r.last_agent, art: r.last_agent_persona } : null,
    },
  };
}

const LAST_JOIN = `
    LEFT JOIN LATERAL (SELECT * FROM crew_messages x WHERE x.crew_id = c.id ORDER BY x.id DESC LIMIT 1) lm ON true
    LEFT JOIN agents la ON la.id = lm.agent_id
    LEFT JOIN user_profiles lp ON lp.user_id = lm.author_user_id`;
const LAST_COLUMNS = `lm.id AS last_id, lm.kind AS last_kind, lm.text AS last_text, lm.call AS last_call,
       lm.created_at AS last_at, lm.author_user_id AS last_user, lm.author_wallet AS last_wallet,
       lm.agent_id AS last_agent_id, la.name AS last_agent, la.persona_id AS last_agent_persona,
       lp.display_name AS last_name, lp.handle AS last_handle`;

/**
 * Messages in a club the reader has not read: anyone else's words, stickers and calls since their read mark and since
 * they joined. Their own messages, their own agent's calls and the room's join/leave lines are never news to them, and,
 * as in any messenger, writing in a room reads everything above what you wrote.
 */
const UNREAD = (extra = '') => `(SELECT count(*) FROM crew_messages x
    WHERE x.crew_id = c.id AND x.author_user_id <> $1 AND x.kind <> 'system' AND x.created_at >= me.joined_at
      AND x.id > GREATEST(coalesce(r.last_read_id, 0), coalesce((SELECT max(y.id) FROM crew_messages y
                  WHERE y.crew_id = c.id AND y.author_user_id = $1 AND y.agent_id IS NULL AND y.kind <> 'system'), 0))
      ${extra})::int`;

// ---------------------------------------------------------------------------------------------------------------------
// The chat list

clubRoutes.get('/chats', async (c) => {
  const { userId: me } = requireUser(c);
  const clubs = await query<
    LastRow & {
      id: string;
      name: string;
      handle: string;
      privacy: 'public' | 'invite';
      role: 'owner' | 'caller' | 'member';
      member_count: number;
      agent_count: number;
      unread: number;
      unread_calls: number;
      pinned_at: Date | null;
      muted: boolean | null;
      created_at: Date;
    }
  >(
    `SELECT c.id, c.name, c.handle, c.privacy, c.created_at, me.role,
            (SELECT count(*) FROM crew_members x WHERE x.crew_id = c.id)::int AS member_count,
            (SELECT count(*) FROM club_agents x WHERE x.crew_id = c.id)::int AS agent_count,
            ${UNREAD()} AS unread,
            ${UNREAD(`AND x.kind = 'call'`)} AS unread_calls,
            p.pinned_at, p.muted, ${LAST_COLUMNS}
       FROM crew_members me
       JOIN crews c ON c.id = me.crew_id
       LEFT JOIN club_reads r ON r.crew_id = c.id AND r.user_id = $1
       LEFT JOIN chat_prefs p ON p.user_id = $1 AND p.chat = 'club:' || c.id::text
       ${LAST_JOIN}
      WHERE me.user_id = $1
      ORDER BY coalesce(lm.created_at, c.created_at) DESC
      LIMIT 200`,
    [me],
  );

  const threads = await query<{ other: string; kind: string; body: string; created_at: Date; from_me: boolean; unread: string }>(
    `SELECT DISTINCT ON (other) other, kind, body, created_at, from_me, unread
       FROM (
         SELECT CASE WHEN sender_user = $1 THEN recipient_user ELSE sender_user END AS other,
                kind, body, created_at, id, sender_user = $1 AS from_me,
                count(*) FILTER (WHERE recipient_user = $1 AND read_at IS NULL)
                  OVER (PARTITION BY CASE WHEN sender_user = $1 THEN recipient_user ELSE sender_user END) AS unread
           FROM direct_messages
          WHERE sender_user = $1 OR recipient_user = $1
       ) m
      ORDER BY other, created_at DESC, id DESC`,
    [me],
  );
  threads.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  const kept = threads.slice(0, 100);
  const who = await people(kept.map((t) => t.other));
  const prefs = await query<{ chat: string; pinned_at: Date | null; muted: boolean }>(
    `SELECT chat, pinned_at, muted FROM chat_prefs WHERE user_id = $1 AND (chat LIKE 'dm:%' OR chat LIKE 'agent:%')`,
    [me],
  );
  const pref = new Map(prefs.map((p) => [p.chat, p]));

  const clubRows = clubs.map((r) => ({
    id: r.id,
    name: r.name,
    handle: r.handle,
    privacy: r.privacy,
    role: r.role,
    memberCount: r.member_count,
    agentCount: r.agent_count,
    unread: r.unread,
    unreadCalls: r.unread_calls,
    pinnedAt: r.pinned_at?.toISOString() ?? null,
    muted: !!r.muted,
    last: lastOf(r, me),
    createdAt: r.created_at.toISOString(),
  }));
  const dmRows = kept
    .map((t) => {
      const p = who.get(t.other);
      const wallet = p?.wallet ?? null;
      const prefRow = wallet ? pref.get(`dm:${wallet}`) : undefined;
      return {
        wallet,
        name: p?.name ?? 'Someone',
        handle: p?.handle ?? null,
        avatar: p?.avatar ?? null,
        last: { kind: t.kind, body: t.body, at: t.created_at.toISOString(), fromMe: t.from_me },
        unread: Number(t.unread),
        pinnedAt: prefRow?.pinned_at?.toISOString() ?? null,
        muted: !!prefRow?.muted,
      };
    })
    // A conversation with an account that has no wallet left cannot be opened; it is not listed.
    .filter((t) => t.wallet);
  const agents: Record<string, { pinnedAt: string | null; muted: boolean }> = {};
  for (const p of prefs)
    if (p.chat.startsWith('agent:')) agents[p.chat.slice(6)] = { pinnedAt: p.pinned_at?.toISOString() ?? null, muted: p.muted };

  return c.json({
    clubs: clubRows,
    dms: dmRows,
    agents,
    unread:
      clubRows.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0) + dmRows.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0),
  });
});

/** The list's badge alone: unread messages in clubs and conversations you have not muted. */
clubRoutes.get('/chats/unread', async (c) => {
  const { userId: me } = requireUser(c);
  const row = await one<{ clubs: number; dms: number }>(
    `SELECT
       (SELECT coalesce(sum(${UNREAD()}), 0)::int
          FROM crew_members me JOIN crews c ON c.id = me.crew_id
          LEFT JOIN club_reads r ON r.crew_id = c.id AND r.user_id = $1
         WHERE me.user_id = $1
           AND NOT EXISTS (SELECT 1 FROM chat_prefs p WHERE p.user_id = $1 AND p.chat = 'club:' || c.id::text AND p.muted)) AS clubs,
       (SELECT count(*)::int FROM direct_messages d
         WHERE d.recipient_user = $1 AND d.read_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM chat_prefs p JOIN wallets w ON p.chat = 'dm:' || w.address
                            WHERE p.user_id = $1 AND p.muted AND w.user_id = d.sender_user)) AS dms`,
    [me],
  );
  return c.json({ clubs: row?.clubs ?? 0, dms: row?.dms ?? 0, unread: (row?.clubs ?? 0) + (row?.dms ?? 0) });
});

clubRoutes.post('/chats/read', async (c) => {
  const { userId: me } = requireUser(c);
  const { chat } = z.object({ chat: Chat }).strict().parse(await c.req.json());
  const [kind, key] = [chat.slice(0, chat.indexOf(':')), chat.slice(chat.indexOf(':') + 1)];
  if (kind === 'club') {
    const id = crewId.parse(key);
    const member = await one(`SELECT 1 FROM crew_members WHERE crew_id = $1 AND user_id = $2`, [id, me]);
    if (!member) return c.json({ error: 'not_member', detail: 'You are not in this club.' }, 404);
    const row = await one<{ last_read_id: string }>(
      `INSERT INTO club_reads (crew_id, user_id, last_read_id)
       VALUES ($1, $2, coalesce((SELECT max(id) FROM crew_messages WHERE crew_id = $1), 0))
       ON CONFLICT (crew_id, user_id) DO UPDATE
         SET last_read_id = GREATEST(club_reads.last_read_id, EXCLUDED.last_read_id), read_at = now()
       RETURNING last_read_id`,
      [id, me],
    );
    return c.json({ chat, lastReadId: Number(row!.last_read_id) });
  }
  if (kind === 'dm') {
    const other = await userAt(Wallet.parse(key));
    if (!other) return c.json({ error: 'not_found', detail: 'No XORR account uses that wallet.' }, 404);
    const rows = await query(
      `UPDATE direct_messages SET read_at = now() WHERE sender_user = $1 AND recipient_user = $2 AND read_at IS NULL RETURNING id`,
      [other, me],
    );
    return c.json({ chat, read: rows.length });
  }
  // An agent's conversation lives on the phone (`src/bot/thread.ts`); the app marks it read there.
  return c.json({ error: 'not_here', detail: 'An agent conversation is read on the device that holds it.' }, 400);
});

clubRoutes.post('/chats/prefs', async (c) => {
  const { userId: me } = requireUser(c);
  const body = z
    .object({ chat: Chat, pinned: z.boolean().optional(), muted: z.boolean().optional() })
    .strict()
    .refine((b) => b.pinned != null || b.muted != null, 'say pinned or muted')
    .parse(await c.req.json());
  const row = await one<{ pinned_at: Date | null; muted: boolean }>(
    `INSERT INTO chat_prefs (user_id, chat, pinned_at, muted)
     VALUES ($1, $2, CASE WHEN $3::boolean THEN now() END, coalesce($4::boolean, false))
     ON CONFLICT (user_id, chat) DO UPDATE SET
       pinned_at = CASE WHEN $3::boolean IS NULL THEN chat_prefs.pinned_at WHEN $3 THEN coalesce(chat_prefs.pinned_at, now()) END,
       muted = coalesce($4::boolean, chat_prefs.muted)
     RETURNING pinned_at, muted`,
    [me, body.chat, body.pinned ?? null, body.muted ?? null],
  );
  return c.json({ chat: body.chat, pinnedAt: row!.pinned_at?.toISOString() ?? null, muted: row!.muted });
});

/** Escape a search term for ILIKE, so `_` in a handle search means an underscore. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

clubRoutes.get('/chats/search', async (c) => {
  const { userId: me } = requireUser(c);
  const q = z.string().trim().min(1).max(40).parse(c.req.query('q') ?? '');
  const like = likePattern(q);
  const [clubs, found, messages, dms] = await Promise.all([
    query<{ id: string; name: string; handle: string; privacy: 'public' | 'invite'; role: string | null; member_count: number }>(
      `SELECT c.id, c.name, c.handle, c.privacy, m.role,
              (SELECT count(*) FROM crew_members x WHERE x.crew_id = c.id)::int AS member_count
         FROM crews c LEFT JOIN crew_members m ON m.crew_id = c.id AND m.user_id = $1
        WHERE (c.privacy = 'public' OR m.user_id IS NOT NULL) AND (c.name ILIKE $2 OR c.handle ILIKE $2)
        ORDER BY (m.user_id IS NOT NULL) DESC, member_count DESC, c.id LIMIT 10`,
      [me, like],
    ),
    query<{ user_id: string }>(
      `SELECT p.user_id FROM user_profiles p
        WHERE p.user_id <> $1 AND (p.display_name ILIKE $2 OR p.handle ILIKE $2)
       UNION
       SELECT w.user_id FROM wallets w WHERE w.user_id <> $1 AND length($3) >= 4 AND w.address LIKE $3 || '%'
       LIMIT 10`,
      [me, like, q],
    ),
    query<LastRow & { crew_id: string; crew_name: string }>(
      `SELECT c.id AS crew_id, c.name AS crew_name, ${LAST_COLUMNS}
         FROM crew_members me
         JOIN crews c ON c.id = me.crew_id
         JOIN LATERAL (
           SELECT * FROM crew_messages x
            WHERE x.crew_id = c.id AND x.kind IN ('text', 'call')
              AND (x.text ILIKE $2 OR x.call->>'market' ILIKE $2 OR x.call->>'note' ILIKE $2)
            ORDER BY x.id DESC LIMIT 5
         ) lm ON true
         LEFT JOIN agents la ON la.id = lm.agent_id
         LEFT JOIN user_profiles lp ON lp.user_id = lm.author_user_id
        WHERE me.user_id = $1
        ORDER BY lm.id DESC LIMIT 20`,
      [me, like],
    ),
    query<{ id: string; other: string; body: string; created_at: Date; from_me: boolean }>(
      `SELECT id, CASE WHEN sender_user = $1 THEN recipient_user ELSE sender_user END AS other, body, created_at,
              sender_user = $1 AS from_me
         FROM direct_messages
        WHERE (sender_user = $1 OR recipient_user = $1) AND kind = 'text' AND body ILIKE $2
        ORDER BY created_at DESC LIMIT 20`,
      [me, like],
    ),
  ]);
  const who = await people([...found.map((f) => f.user_id), ...dms.map((d) => d.other)]);
  return c.json({
    clubs: clubs.map((r) => ({
      id: r.id,
      name: r.name,
      handle: r.handle,
      privacy: r.privacy,
      role: r.role,
      memberCount: r.member_count,
    })),
    people: found.map((f) => who.get(f.user_id)!).filter((p) => p?.wallet),
    messages: [
      ...messages.map((m) => ({
        chat: `club:${m.crew_id}`,
        title: m.crew_name,
        clubId: m.crew_id,
        wallet: null as string | null,
        message: lastOf(m, me),
      })),
      ...dms.map((d) => {
        const p = who.get(d.other);
        return {
          chat: `dm:${p?.wallet ?? ''}`,
          title: p?.name ?? 'Someone',
          clubId: null as string | null,
          wallet: p?.wallet ?? null,
          message: {
            id: Number(d.id),
            kind: 'text',
            text: d.body,
            call: null,
            createdAt: d.created_at.toISOString(),
            sender: { isMe: d.from_me, name: d.from_me ? 'You' : (p?.name ?? 'Someone'), agent: null },
          },
        };
      }),
    ]
      .filter((m) => m.message && (m.clubId || m.wallet))
      .sort((a, b) => Date.parse(b.message!.createdAt) - Date.parse(a.message!.createdAt)),
  });
});

/**
 * People to message: with no query, your contacts (an accepted follow either way, or a conversation already); with
 * one, anyone whose name or handle matches. `canMessage` says whether the server would take a message to them now.
 */
clubRoutes.get('/chats/people', async (c) => {
  const { userId: me } = requireUser(c);
  const q = z.string().trim().max(40).optional().parse(c.req.query('q') || undefined);
  const ids = q
    ? await query<{ user_id: string }>(
        `SELECT user_id FROM user_profiles WHERE user_id <> $1 AND (display_name ILIKE $2 OR handle ILIKE $2) LIMIT 30`,
        [me, likePattern(q)],
      )
    : await query<{ user_id: string }>(
        `SELECT followee_user AS user_id FROM follows WHERE follower_user = $1 AND status = 'accepted'
         UNION SELECT follower_user FROM follows WHERE followee_user = $1 AND status = 'accepted'
         UNION SELECT CASE WHEN sender_user = $1 THEN recipient_user ELSE sender_user END FROM direct_messages
                WHERE sender_user = $1 OR recipient_user = $1
         LIMIT 60`,
        [me],
      );
  const list = ids.map((r) => r.user_id);
  const [who, connected] = await Promise.all([
    people(list),
    query<{ other: string }>(
      `SELECT CASE WHEN follower_user = $1 THEN followee_user ELSE follower_user END AS other FROM follows
        WHERE status = 'accepted' AND (follower_user = $1 OR followee_user = $1)`,
      [me],
    ),
  ]);
  const ok = new Set(connected.map((r) => r.other));
  return c.json({
    people: list
      .map((id) => ({ ...who.get(id)!, canMessage: ok.has(id) }))
      .filter((p) => p.wallet)
      .sort((a, b) => Number(b.canMessage) - Number(a.canMessage) || a.name.localeCompare(b.name)),
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Clubs

type CallRow = {
  id: string;
  crew_id: string;
  call: Record<string, unknown>;
  created_at: Date;
  agent_id: string | null;
  agent_name: string | null;
  author_user_id: string;
};

/** The calls a club made in the last 30 days, newest first: what the app prices to show a hit rate and a return. */
async function recentCalls(crewIds: readonly string[], perClub: number): Promise<Map<string, CallRow[]>> {
  if (!crewIds.length) return new Map();
  const rows = await query<CallRow>(
    `SELECT x.id, x.crew_id, x.call, x.created_at, x.agent_id, a.name AS agent_name, x.author_user_id
       FROM unnest($1::uuid[]) AS cl(id)
       JOIN LATERAL (
         SELECT * FROM crew_messages m
          WHERE m.crew_id = cl.id AND m.kind = 'call' AND m.created_at > now() - interval '30 days'
          ORDER BY m.id DESC LIMIT $2
       ) x ON true
       LEFT JOIN agents a ON a.id = x.agent_id`,
    [crewIds, perClub],
  );
  const out = new Map<string, CallRow[]>();
  for (const r of rows) out.set(r.crew_id, [...(out.get(r.crew_id) ?? []), r]);
  return out;
}

const toCall = (r: CallRow) => ({
  id: Number(r.id),
  call: r.call,
  createdAt: r.created_at.toISOString(),
  agent: r.agent_id && r.agent_name ? { id: r.agent_id, name: r.agent_name } : null,
});

clubRoutes.get('/clubs/top', async (c) => {
  const { userId: me } = requireUser(c);
  const q = z.string().trim().max(40).optional().parse(c.req.query('q') || undefined);
  const rows = await query<{
    id: string;
    name: string;
    handle: string;
    about: string;
    privacy: 'public' | 'invite';
    role: 'owner' | 'caller' | 'member' | null;
    member_count: number;
    call_count: number;
    agent_count: number;
    copies_30d: number;
    last_at: Date | null;
  }>(
    `SELECT c.id, c.name, c.handle, c.about, c.privacy, m.role,
            (SELECT count(*) FROM crew_members x WHERE x.crew_id = c.id)::int AS member_count,
            (SELECT count(*) FROM crew_messages x WHERE x.crew_id = c.id AND x.kind = 'call')::int AS call_count,
            (SELECT count(*) FROM club_agents x WHERE x.crew_id = c.id)::int AS agent_count,
            (SELECT count(*) FROM crew_copies cp JOIN crew_messages x ON x.id = cp.message_id
              WHERE x.crew_id = c.id AND cp.created_at > now() - interval '30 days')::int AS copies_30d,
            (SELECT max(created_at) FROM crew_messages x WHERE x.crew_id = c.id) AS last_at
       FROM crews c
       LEFT JOIN crew_members m ON m.crew_id = c.id AND m.user_id = $1
      WHERE (c.privacy = 'public' OR m.user_id IS NOT NULL)
        AND ($2::text IS NULL OR c.name ILIKE $2 OR c.handle ILIKE $2)
      ORDER BY member_count DESC, last_at DESC NULLS LAST, c.id
      LIMIT 50`,
    [me, q ? likePattern(q) : null],
  );
  const calls = await recentCalls(
    rows.map((r) => r.id),
    40,
  );
  return c.json({
    clubs: rows.map((r) => ({
      id: r.id,
      name: r.name,
      handle: r.handle,
      about: r.about,
      privacy: r.privacy,
      myRole: r.role,
      memberCount: r.member_count,
      callCount: r.call_count,
      agentCount: r.agent_count,
      copies30d: r.copies_30d,
      lastAt: r.last_at?.toISOString() ?? null,
      calls30d: (calls.get(r.id) ?? []).map(toCall),
    })),
  });
});

clubRoutes.get('/clubs/:id/card', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { userId: me } = requireUser(c);
  const club = await access(id, me);
  if (!club) return notFound(c);
  if (club.privacy === 'invite' && !club.role) return membersOnly(c);
  const [calls, members, copies, pinned] = await Promise.all([
    recentCalls([id], 100),
    query<{ user_id: string }>(`SELECT user_id FROM crew_members WHERE crew_id = $1`, [id]),
    one<{ copies: number; copiers: number }>(
      `SELECT count(*)::int AS copies, count(DISTINCT cp.user_id)::int AS copiers
         FROM crew_copies cp JOIN crew_messages x ON x.id = cp.message_id
        WHERE x.crew_id = $1 AND cp.created_at > now() - interval '30 days'`,
      [id],
    ),
    club.pinned_message_id
      ? one<LastRow>(
          `SELECT ${LAST_COLUMNS} FROM crews c
             JOIN crew_messages lm ON lm.id = c.pinned_message_id AND lm.crew_id = c.id
             LEFT JOIN agents la ON la.id = lm.agent_id
             LEFT JOIN user_profiles lp ON lp.user_id = lm.author_user_id
            WHERE c.id = $1`,
          [id],
        )
      : Promise.resolve(undefined),
  ]);
  const who = await people(members.map((m) => m.user_id));
  return c.json({
    calls30d: (calls.get(id) ?? []).map(toCall),
    copies30d: copies?.copies ?? 0,
    copiers30d: copies?.copiers ?? 0,
    people: Object.fromEntries([...who].map(([userId, p]) => [userId, p])),
    pinned: pinned ? lastOf(pinned, me) : null,
  });
});

type AgentRow = {
  id: string;
  name: string;
  persona_id: string;
  owner_user: string;
  owner_wallet: string;
  added_at: Date;
  added_by: string;
  calls: number;
};

clubRoutes.get('/clubs/:id/agents', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { userId: me } = requireUser(c);
  const club = await access(id, me);
  if (!club) return notFound(c);
  if (club.privacy === 'invite' && !club.role) return membersOnly(c);
  const [inClub, mine] = await Promise.all([
    query<AgentRow>(
      `SELECT ag.id, ag.name, ag.persona_id, w.user_id AS owner_user, w.address AS owner_wallet, ca.added_at, ca.added_by,
              (SELECT count(*) FROM crew_messages x WHERE x.crew_id = ca.crew_id AND x.agent_id = ag.id AND x.kind = 'call')::int AS calls
         FROM club_agents ca
         JOIN agents ag ON ag.id = ca.agent_id
         JOIN wallets w ON w.id = ag.wallet_id
        WHERE ca.crew_id = $1
        ORDER BY ca.added_at`,
      [id],
    ),
    query<{ id: string; name: string; persona_id: string }>(
      `SELECT ag.id, ag.name, ag.persona_id FROM agents ag JOIN wallets w ON w.id = ag.wallet_id
        WHERE w.user_id = $1 AND ag.hired ORDER BY ag.created_at, ag.id`,
      [me],
    ),
  ]);
  const owners = await people(inClub.map((a) => a.owner_user));
  const added = new Set(inClub.map((a) => a.id));
  return c.json({
    agents: inClub.map((a) => ({
      id: a.id,
      name: a.name,
      art: a.persona_id,
      owner: { wallet: a.owner_wallet, name: owners.get(a.owner_user)?.name ?? walletShort(a.owner_wallet) },
      mine: a.owner_user === me,
      addedAt: a.added_at.toISOString(),
      calls: a.calls,
    })),
    hired: mine.map((a) => ({ id: a.id, name: a.name, art: a.persona_id, added: added.has(a.id) })),
    canAdd: club.role === 'owner' || club.role === 'caller',
  });
});

clubRoutes.post('/clubs/:id/agents', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { agentId } = z
    .object({ agentId: z.string().trim().min(1).max(80) })
    .strict()
    .parse(await c.req.json());
  const { userId: me } = requireUser(c);
  const club = await access(id, me);
  if (!club) return notFound(c);
  if (club.role !== 'owner' && club.role !== 'caller') {
    return c.json({ error: 'callers_only', detail: 'Only the owner and callers add agents to a club.' }, 403);
  }
  const agent = await one<{ id: string; name: string; hired: boolean; wallet: string }>(
    `SELECT ag.id, ag.name, ag.hired, w.address AS wallet FROM agents ag JOIN wallets w ON w.id = ag.wallet_id
      WHERE ag.id = $1 AND w.user_id = $2`,
    [agentId, me],
  );
  if (!agent) return c.json({ error: 'not_your_agent', detail: 'That agent is not one of yours.' }, 404);
  if (!agent.hired) return c.json({ error: 'not_hired', detail: `${agent.name} is not hired. Hire it first.` }, 409);
  const count = await one<{ n: number }>(`SELECT count(*)::int AS n FROM club_agents WHERE crew_id = $1`, [id]);
  if ((count?.n ?? 0) >= MAX_CLUB_AGENTS) {
    return c.json({ error: 'club_full', detail: `A club holds ${MAX_CLUB_AGENTS} agents.` }, 409);
  }
  const row = await one(
    `INSERT INTO club_agents (crew_id, agent_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING agent_id`,
    [id, agentId, me],
  );
  if (!row) return c.json({ error: 'already_added', detail: `${agent.name} is already in this club.` }, 409);
  await query(
    `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text) VALUES ($1, $2, $3, 'system', $4)`,
    [id, me, agent.wallet, `${agent.name} joined`],
  );
  await announce(id, query);
  return c.json({ added: { id: agent.id, name: agent.name } }, 201);
});

clubRoutes.delete('/clubs/:id/agents/:agentId', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const agentId = z.string().trim().min(1).max(80).parse(c.req.param('agentId'));
  const { userId: me } = requireUser(c);
  const club = await access(id, me);
  if (!club) return notFound(c);
  const agent = await one<{ name: string; owner_user: string; wallet: string }>(
    `SELECT ag.name, w.user_id AS owner_user, w.address AS wallet FROM club_agents ca
       JOIN agents ag ON ag.id = ca.agent_id JOIN wallets w ON w.id = ag.wallet_id
      WHERE ca.crew_id = $1 AND ca.agent_id = $2`,
    [id, agentId],
  );
  if (!agent) return c.json({ error: 'not_found', detail: 'That agent is not in this club.' }, 404);
  if (club.role !== 'owner' && agent.owner_user !== me) {
    return c.json({ error: 'owner_only', detail: 'Only the club’s owner or the agent’s owner takes it out.' }, 403);
  }
  await query(`DELETE FROM club_agents WHERE crew_id = $1 AND agent_id = $2`, [id, agentId]);
  const author = club.role ? me : agent.owner_user;
  const wallet = (await one<{ wallet: string }>(`SELECT wallet FROM crew_members WHERE crew_id = $1 AND user_id = $2`, [id, author]))
    ?.wallet;
  if (wallet) {
    await query(
      `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text) VALUES ($1, $2, $3, 'system', $4)`,
      [id, author, wallet, `${agent.name} left`],
    );
    await announce(id, query);
  }
  return c.json({ removed: agentId });
});
