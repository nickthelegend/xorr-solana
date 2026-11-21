/**
 * Follows and direct messages (2026-11-19): Instagram's inbox, for traders.
 *
 *   POST   /social/follow/:wallet          ask to follow the person on that wallet (a pending request; asking again is a no-op)
 *   POST   /social/follow/:wallet/accept   accept their request to follow you
 *   POST   /social/follow/:wallet/decline  decline it (it is deleted, so they can ask again later)
 *   DELETE /social/follow/:wallet          unfollow them, or take back a request you sent
 *   GET    /social/requests                requests to follow you, newest first, with each requester's profile
 *   GET    /social/relationship/:wallet    whether you follow them, they follow you, and whether you can message
 *   GET    /social/dm                      your conversations: the other person, the last message, the unread count
 *   GET    /social/dm/:wallet              one conversation (the last 100 messages, oldest first); marks theirs read
 *   POST   /social/dm/:wallet              send a message: 1–1000 characters or a sticker, optionally replying to one of
 *                                           the conversation's messages; only with an accepted follow either way
 *   POST   /social/dm/:wallet/messages/:mid/reactions   react to a message in the conversation with one emoji
 *   DELETE /social/dm/:wallet/messages/:mid/reactions   take that reaction back (`?emoji=`)
 *
 * Stickers, replies and reactions joined on 2026-11-21, the same as a club room's (`crew/chat.ts`).
 *
 * People are keyed by the session's user id (as profiles are); a wallet in a path names the account that uses it. Every
 * path needs a session.
 */
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { one, query } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { WALLET_ORDER } from './wallet-context.js';
import { MAX_REACTIONS_PER_PERSON, ReactionInput, StickerId, reactionsOf, type Reaction } from '../crew/chat.js';

export const socialRoutes = new Hono();

const Wallet = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Not a Solana address');
/** Words, or a sticker (its `pack/slot` id, kept in `body` with kind `sticker`), optionally replying to a message. */
export const DmInput = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'A message needs some words')
      .max(1000, 'A message is at most 1,000 characters')
      .optional(),
    sticker: StickerId.optional(),
    replyTo: z.number().int().positive().optional(),
  })
  .refine((m) => (m.body != null) !== (m.sticker != null), { message: 'A message is words or a sticker', path: ['body'] });

type DmRow = {
  id: string;
  kind: 'text' | 'sticker';
  body: string;
  created_at: Date;
  from_me: boolean;
  read_at: Date | null;
  reply_to: string | null;
  reply_kind: 'text' | 'sticker' | null;
  reply_body: string | null;
  reply_from_me: boolean | null;
  reactions: Reaction[];
};

/** `$1` is the reader. */
const DM_COLUMNS = `m.id, m.kind, m.body, m.created_at, m.sender_user = $1 AS from_me, m.read_at, m.reply_to,
       r.kind AS reply_kind, r.body AS reply_body, r.sender_user = $1 AS reply_from_me,
       ${reactionsOf('dm_reactions', 'm.id', '$1')} AS reactions`;

function toDm(r: DmRow) {
  return {
    id: String(r.id),
    kind: r.kind,
    body: r.body,
    at: r.created_at.toISOString(),
    fromMe: r.from_me,
    readAt: r.read_at ? r.read_at.toISOString() : null,
    replyTo:
      r.reply_to != null && r.reply_body != null
        ? { id: String(r.reply_to), kind: r.reply_kind ?? 'text', body: r.reply_body.slice(0, 140), fromMe: !!r.reply_from_me }
        : null,
    reactions: r.reactions ?? [],
  };
}

/** The message, if it is in the conversation between these two people. */
async function inPair(mid: number, me: string, other: string) {
  return one<{ id: string }>(
    `SELECT id FROM direct_messages
      WHERE id = $1 AND ((sender_user = $2 AND recipient_user = $3) OR (sender_user = $3 AND recipient_user = $2))`,
    [mid, me, other],
  );
}

export type FollowState = 'none' | 'pending' | 'accepted';
/** Whether two people can message: an accepted follow between them, either way round. */
export const canMessage = (following: FollowState, followsYou: FollowState) =>
  following === 'accepted' || followsYou === 'accepted';

type Person = { wallet: string | null; displayName: string | null; handle: string | null };

/** The account behind a wallet, or a readable 404. */
async function userAt(wallet: string) {
  const row = await one<{ user_id: string }>(`SELECT user_id FROM wallets WHERE address = $1 LIMIT 1`, [wallet]);
  return row?.user_id ?? null;
}
const noAccount = { error: 'not_found', detail: 'No XORR account uses that wallet.' };

/** Name, handle and current wallet for each user id, in one read. */
async function people(userIds: readonly string[]): Promise<Map<string, Person>> {
  if (!userIds.length) return new Map();
  const rows = await query<{ user_id: string; display_name: string | null; handle: string | null; address: string | null }>(
    `SELECT u.id AS user_id, p.display_name, p.handle, w.address
       FROM unnest($1::text[]) AS u(id)
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (SELECT address FROM wallets WHERE user_id = u.id ${WALLET_ORDER} LIMIT 1) w ON true`,
    [userIds],
  );
  return new Map(rows.map((r) => [r.user_id, { wallet: r.address, displayName: r.display_name, handle: r.handle }]));
}

async function state(follower: string, followee: string): Promise<FollowState> {
  const row = await one<{ status: 'pending' | 'accepted' }>(
    `SELECT status FROM follows WHERE follower_user = $1 AND followee_user = $2`,
    [follower, followee],
  );
  return row?.status ?? 'none';
}

async function relationship(me: string, other: string) {
  const [following, followsYou] = await Promise.all([state(me, other), state(other, me)]);
  return { following, followsYou, canMessage: canMessage(following, followsYou) };
}

socialRoutes.post('/social/follow/:wallet', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  if (other === me) return c.json({ error: 'self', detail: 'You can’t follow yourself.' }, 400);
  await query(
    `INSERT INTO follows (follower_user, followee_user, status) VALUES ($1, $2, 'pending') ON CONFLICT DO NOTHING`,
    [me, other],
  );
  return c.json(await relationship(me, other));
});

socialRoutes.post('/social/follow/:wallet/accept', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  const row = await one(
    `UPDATE follows SET status = 'accepted', decided_at = now()
      WHERE follower_user = $1 AND followee_user = $2 AND status = 'pending' RETURNING status`,
    [other, me],
  );
  if (!row) return c.json({ error: 'not_found', detail: 'There is no request from them to accept.' }, 404);
  return c.json(await relationship(me, other));
});

socialRoutes.post('/social/follow/:wallet/decline', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  const row = await one(
    `DELETE FROM follows WHERE follower_user = $1 AND followee_user = $2 AND status = 'pending' RETURNING status`,
    [other, me],
  );
  if (!row) return c.json({ error: 'not_found', detail: 'There is no request from them to decline.' }, 404);
  return c.json(await relationship(me, other));
});

socialRoutes.delete('/social/follow/:wallet', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  await query(`DELETE FROM follows WHERE follower_user = $1 AND followee_user = $2`, [me, other]);
  return c.json(await relationship(me, other));
});

socialRoutes.get('/social/requests', async (c) => {
  const { userId: me } = requireUser(c);
  const rows = await query<{ follower_user: string; created_at: Date }>(
    `SELECT follower_user, created_at FROM follows WHERE followee_user = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 100`,
    [me],
  );
  const who = await people(rows.map((r) => r.follower_user));
  return c.json({
    requests: rows.map((r) => ({ ...who.get(r.follower_user)!, at: r.created_at.toISOString() })),
  });
});

socialRoutes.get('/social/relationship/:wallet', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  if (other === me) return c.json({ following: 'none', followsYou: 'none', canMessage: false, isMe: true });
  return c.json({ ...(await relationship(me, other)), isMe: false });
});

socialRoutes.get('/social/dm', async (c) => {
  const { userId: me } = requireUser(c);
  const rows = await query<{ other: string; kind: 'text' | 'sticker'; body: string; created_at: Date; from_me: boolean; unread: string }>(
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
  rows.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  const who = await people(rows.map((r) => r.other));
  const threads = rows.slice(0, 50).map((r) => ({
    with: who.get(r.other)!,
    last: { kind: r.kind, body: r.body, at: r.created_at.toISOString(), fromMe: r.from_me },
    unread: Number(r.unread),
  }));
  return c.json({ threads, unread: threads.reduce((n, t) => n + t.unread, 0) });
});

socialRoutes.get('/social/dm/:wallet', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  const rows = await query<DmRow>(
    `SELECT ${DM_COLUMNS} FROM (
       SELECT * FROM direct_messages
        WHERE (sender_user = $1 AND recipient_user = $2) OR (sender_user = $2 AND recipient_user = $1)
        ORDER BY created_at DESC, id DESC LIMIT 100
     ) m
     LEFT JOIN direct_messages r ON r.id = m.reply_to
     ORDER BY m.created_at ASC, m.id ASC`,
    [me, other],
  );
  // Reading the conversation reads their messages in it.
  await query(
    `UPDATE direct_messages SET read_at = now() WHERE sender_user = $1 AND recipient_user = $2 AND read_at IS NULL`,
    [other, me],
  );
  const who = await people([other]);
  return c.json({
    with: who.get(other)!,
    ...(await relationship(me, other)),
    messages: rows.map(toDm),
  });
});

socialRoutes.post('/social/dm/:wallet', async (c) => {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  if (other === me) return c.json({ error: 'self', detail: 'You can’t message yourself.' }, 400);
  const input = DmInput.parse(await c.req.json());
  const rel = await relationship(me, other);
  if (!rel.canMessage)
    return c.json(
      { error: 'not_connected', detail: 'Follow each other first: a message needs a follow one of you has accepted.' },
      403,
    );
  if (input.replyTo != null && !(await inPair(input.replyTo, me, other))) {
    return c.json({ error: 'not_found', detail: 'The message you replied to is not in this conversation.' }, 404);
  }
  const row = await one<{ id: string }>(
    `INSERT INTO direct_messages (sender_user, recipient_user, kind, body, reply_to) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [me, other, input.sticker ? 'sticker' : 'text', input.sticker ?? input.body, input.replyTo ?? null],
  );
  const saved = await one<DmRow>(
    `SELECT ${DM_COLUMNS} FROM direct_messages m LEFT JOIN direct_messages r ON r.id = m.reply_to WHERE m.id = $2`,
    [me, row!.id],
  );
  return c.json({ message: toDm(saved!) }, 201);
});

/**
 * React to a message in a conversation, or take the reaction back. Either person in it, while they can message each
 * other; at most three different emoji per person per message. Both answer the message's reactions as they now stand.
 */
async function react(c: Context, adding: boolean) {
  const { userId: me } = requireUser(c);
  const other = await userAt(Wallet.parse(c.req.param('wallet')));
  if (!other) return c.json(noAccount, 404);
  const mid = z.coerce.number().int().positive().parse(c.req.param('mid'));
  const { emoji } = ReactionInput.parse(
    adding ? await c.req.json() : { emoji: c.req.query('emoji') ?? (await c.req.json().catch(() => ({}))).emoji },
  );
  if (!(await inPair(mid, me, other))) {
    return c.json({ error: 'not_found', detail: 'No message with that id in this conversation.' }, 404);
  }
  if (!(await relationship(me, other)).canMessage) {
    return c.json(
      { error: 'not_connected', detail: 'Follow each other first: a message needs a follow one of you has accepted.' },
      403,
    );
  }
  let status: 200 | 201 = 200;
  if (adding) {
    const mine = await query<{ emoji: string }>(`SELECT emoji FROM dm_reactions WHERE message_id = $1 AND user_id = $2`, [mid, me]);
    if (!mine.some((r) => r.emoji === emoji)) {
      if (mine.length >= MAX_REACTIONS_PER_PERSON) {
        return c.json(
          { error: 'too_many_reactions', detail: `One person puts at most ${MAX_REACTIONS_PER_PERSON} reactions on a message.` },
          409,
        );
      }
      await query(`INSERT INTO dm_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [mid, me, emoji]);
      status = 201;
    }
  } else {
    await query(`DELETE FROM dm_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`, [mid, me, emoji]);
  }
  const now = await one<{ reactions: Reaction[] }>(`SELECT ${reactionsOf('dm_reactions', '$2', '$1')} AS reactions`, [me, mid]);
  return c.json({ messageId: String(mid), reactions: now?.reactions ?? [] }, status);
}

socialRoutes.post('/social/dm/:wallet/messages/:mid/reactions', (c) => react(c, true));
socialRoutes.delete('/social/dm/:wallet/messages/:mid/reactions', (c) => react(c, false));
