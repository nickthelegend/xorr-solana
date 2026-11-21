/**
 * XORR Crew — an off-chain social layer over each member's own wallet (2026-11-12).
 *
 * A crew is a chat with a role list. The owner and callers post trade calls, everyone in it chats, and a member who
 * copies a call records the signature of a trade they already sent from their own wallet through `/trade`. Nothing
 * here signs, sends or holds anything: the routes store words and receipts, and every trade stays in the wallet of the
 * person who made it. That is also why the leaderboard counts calls and copies and nothing else — the server has no
 * reliable outcome for a call, and a P&L it made up would be worse than none.
 *
 * Every route needs a session (none of these paths is in the public lists). Who is calling comes from `requireUser`,
 * and the wallet a member is shown under comes from `requireWallet` — the same current-wallet rule every other route
 * uses, so a crew never names a different address than the rest of the app.
 */
import { randomInt } from 'node:crypto';
import bs58 from 'bs58';
import { Hono, type Context } from 'hono';
import type pg from 'pg';
import { z } from 'zod';
import { one, query, tx } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { requireWallet } from './wallet-context.js';
import { announce, waitForCrew } from '../crew/live.js';
import { MAX_REACTIONS_PER_PERSON, ReactionInput, StickerId, reactionsOf, type Reaction } from '../crew/chat.js';

export const crewRoutes = new Hono();

/** A crew's member cap. Past this a chat stops being a crew. */
export const MAX_MEMBERS = 200;
/** Messages per user per minute, across every crew. */
export const MESSAGE_LIMIT = 20;
const MESSAGE_WINDOW_MS = 60_000;

type Role = 'owner' | 'caller' | 'member';

type CrewRow = {
  id: string;
  handle: string;
  name: string;
  about: string;
  privacy: 'public' | 'invite';
  owner_user_id: string;
  invite_code: string | null;
  pinned_message_id: string | null;
  created_at: Date;
};

type SummaryRow = CrewRow & {
  my_role: Role | null;
  member_count: number;
  online_count: number;
  call_count: number;
  last_text: string | null;
  last_kind: string | null;
  last_at: Date | null;
  last_author: string | null;
};

type Kind = 'text' | 'call' | 'system' | 'sticker';

type MessageRow = {
  id: string;
  crew_id: string;
  author_user_id: string;
  author_wallet: string;
  author_role: Role | null;
  kind: Kind;
  text: string;
  call: Record<string, unknown> | null;
  created_at: Date;
  copy_count: number;
  copied_by_me: boolean;
  reply_to: string | null;
  reply_wallet: string | null;
  reply_kind: Kind | null;
  reply_text: string | null;
  reply_call: Record<string, unknown> | null;
  /** The agent that posted it (2026-11-21), when an agent did. Absent from reads that do not join agents. */
  agent_id?: string | null;
  agent_name?: string | null;
  agent_persona?: string | null;
  reactions?: Reaction[];
  /** The first three wallets that copied a call, oldest first, for the faces on its card. */
  copiers?: string[];
};

/** The longest a read may hold waiting for a new message (2026-11-13). Under the load balancer's and the client's timeouts. */
const MAX_WAIT_S = 25;
/** A member counts as online while a read of theirs landed this recently: a held read renews it every 25 s. */
const ONLINE_S = 60;

/**
 * Every message read selects the same columns: the author's role, copies, a preview of the message it replies to, the
 * agent that posted it, and its reactions (per emoji, with whether the reader is one of them). `$1` is the crew and `$2`
 * the reader.
 */
const MESSAGE_SELECT = `
    SELECT m.*, cm.role AS author_role,
           (SELECT count(*) FROM crew_copies x WHERE x.message_id = m.id)::int AS copy_count,
           EXISTS (SELECT 1 FROM crew_copies x WHERE x.message_id = m.id AND x.user_id = $2) AS copied_by_me,
           r.author_wallet AS reply_wallet, r.kind AS reply_kind, r.text AS reply_text, r.call AS reply_call,
           a.name AS agent_name, a.persona_id AS agent_persona,
           ${reactionsOf('crew_reactions', 'm.id', '$2')} AS reactions,
           (SELECT coalesce(json_agg(x.wallet ORDER BY x.created_at), '[]'::json)
              FROM (SELECT wallet, created_at FROM crew_copies WHERE message_id = m.id ORDER BY created_at LIMIT 3) x) AS copiers
      FROM crew_messages m
      LEFT JOIN crew_members cm ON cm.crew_id = m.crew_id AND cm.user_id = m.author_user_id
      LEFT JOIN crew_messages r ON r.id = m.reply_to AND r.crew_id = m.crew_id
      LEFT JOIN agents a ON a.id = m.agent_id
     WHERE m.crew_id = $1`;

/**
 * The agent behind a message, or null for a person. `art` names the persona whose mascot the app draws (the four
 * personas, or `custom:<id>` for one a person made); the server holds no image.
 */
function agentOf(m: Pick<MessageRow, 'agent_id' | 'agent_name' | 'agent_persona'>) {
  return m.agent_id && m.agent_name ? { id: m.agent_id, name: m.agent_name, art: m.agent_persona ?? null } : null;
}

function toMessage(m: MessageRow) {
  return {
    id: Number(m.id),
    kind: m.kind,
    text: m.text,
    call: m.call,
    author: {
      userId: m.author_user_id,
      wallet: m.author_wallet,
      walletShort: walletShort(m.author_wallet),
      role: m.author_role,
    },
    agent: agentOf(m),
    reactions: m.reactions ?? [],
    createdAt: m.created_at.toISOString(),
    copyCount: m.copy_count,
    copiedByMe: m.copied_by_me,
    copiers: m.copiers ?? [],
    replyTo:
      m.reply_to != null && m.reply_wallet != null
        ? {
            id: Number(m.reply_to),
            walletShort: walletShort(m.reply_wallet),
            kind: m.reply_kind,
            text: (m.reply_text ?? '').slice(0, 140),
            call: m.reply_call,
          }
        : null,
  };
}

/** `7xKX…9fQa` — how a wallet is named in a crew. */
export function walletShort(address: string): string {
  return address.length <= 10 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

const notFound = (c: Context) => c.json({ error: 'not_found', detail: 'No crew with that id.' }, 404);

// ---------------------------------------------------------------------------------------------------------------------
// Validation

const crewId = z.string().uuid();

const NewCrew = z
  .object({
    handle: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,20}$/, 'a handle is 3-20 characters of a-z, 0-9 and _'),
    name: z.string().trim().min(1).max(32),
    about: z.string().trim().max(140).default(''),
    privacy: z.enum(['public', 'invite']),
  })
  .strict();

const price = z.number().finite().positive().max(1e12);

/**
 * A trade call, as a caller posts it.
 *
 * The side has to belong to the kind — a "yes" on a perp or a "long" on a prediction is a call nobody can copy — and
 * leverage belongs to perps alone. A perp's take profit and stop loss sit on the right side of its entry when both are
 * given; anything else would be a typo the crew copies.
 */
export const CallInput = z
  .object({
    kind: z.enum(['perps', 'stocks', 'memes', 'predict']),
    market: z.string().trim().min(1).max(150),
    venue: z.string().trim().min(1).max(40),
    side: z.enum(['long', 'short', 'buy', 'sell', 'yes', 'no']),
    leverage: z.number().finite().min(1).max(100).optional(),
    sizeUsd: z.number().finite().positive().max(10_000_000).optional(),
    entryPrice: price.nullable(),
    tp: price.optional(),
    sl: price.optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict()
  .superRefine((call, ctx) => {
    const refuse = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    const sides: Record<typeof call.kind, readonly string[]> = {
      perps: ['long', 'short'],
      stocks: ['buy', 'sell'],
      memes: ['buy', 'sell'],
      predict: ['yes', 'no'],
    };
    if (!sides[call.kind].includes(call.side)) {
      refuse('side', `a ${call.kind} call is ${sides[call.kind].join(' or ')}`);
    }
    if (call.leverage != null && call.kind !== 'perps') refuse('leverage', 'only a perps call has leverage');
    if (call.kind === 'perps' && call.entryPrice != null) {
      const long = call.side === 'long';
      if (call.tp != null && (long ? call.tp <= call.entryPrice : call.tp >= call.entryPrice)) {
        refuse('tp', `a ${call.side}'s take profit is ${long ? 'above' : 'below'} its entry`);
      }
      if (call.sl != null && (long ? call.sl >= call.entryPrice : call.sl <= call.entryPrice)) {
        refuse('sl', `a ${call.side}'s stop loss is ${long ? 'below' : 'above'} its entry`);
      }
    }
  });

const replyTo = z.number().int().positive().optional();
const NewMessage = z.union([
  z.object({ call: CallInput, text: z.string().trim().max(500).optional(), replyTo }).strict(),
  z.object({ text: z.string().trim().min(1).max(500), replyTo }).strict(),
  /** A sticker (2026-11-21): its `pack/slot` id, kept in `text`. */
  z.object({ sticker: StickerId, replyTo }).strict(),
]);

/**
 * A Solana transaction signature: base58 that decodes to exactly 64 bytes.
 *
 * Format only. The trade was sent through `/trade` already, and this route deliberately makes no RPC call — a copy is
 * the member's own record of what they did, and a chain read here would put a node in front of a chat message.
 */
const signature = z
  .string()
  .trim()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/, 'a base58 Solana transaction signature')
  .refine((s) => {
    try {
      return bs58.decode(s).length === 64;
    } catch {
      return false;
    }
  }, 'a Solana transaction signature is 64 bytes');

const NewCopy = z
  .object({
    signature,
    /** Null for a copy sized in another unit (a meme bought in SOL); never a guessed conversion. */
    sizeUsd: z.number().finite().positive().max(10_000_000).nullable().default(null),
  })
  .strict();

// ---------------------------------------------------------------------------------------------------------------------
// Reads

const SUMMARY_SELECT = `
  SELECT c.*, m.role AS my_role,
         (SELECT count(*) FROM crew_members x WHERE x.crew_id = c.id)::int AS member_count,
         (SELECT count(*) FROM crew_members x WHERE x.crew_id = c.id AND x.seen_at > now() - interval '${ONLINE_S} seconds')::int AS online_count,
         (SELECT count(*) FROM crew_messages x WHERE x.crew_id = c.id AND x.kind = 'call')::int AS call_count,
         lm.text AS last_text, lm.kind AS last_kind, lm.created_at AS last_at, lm.author_wallet AS last_author
    FROM crews c
    LEFT JOIN crew_members m ON m.crew_id = c.id AND m.user_id = $1
    LEFT JOIN LATERAL (
      SELECT text, kind, created_at, author_wallet FROM crew_messages x
       WHERE x.crew_id = c.id ORDER BY x.id DESC LIMIT 1
    ) lm ON true`;

const toSummary = (r: SummaryRow) => ({
  id: r.id,
  handle: r.handle,
  name: r.name,
  about: r.about,
  privacy: r.privacy,
  createdAt: r.created_at.toISOString(),
  memberCount: r.member_count,
  /** Members with the room open in the last minute (their reads stamp `seen_at`). */
  onlineCount: r.online_count,
  callCount: r.call_count,
  myRole: r.my_role,
  lastMessage:
    r.last_at == null
      ? null
      : {
          text: r.last_text ?? '',
          kind: r.last_kind,
          createdAt: r.last_at.toISOString(),
          author: walletShort(r.last_author ?? ''),
        },
});

async function summary(id: string, userId: string): Promise<SummaryRow | undefined> {
  return one<SummaryRow>(`${SUMMARY_SELECT} WHERE c.id = $2`, [userId, id]);
}

/** The crew, its members (when the caller may see them) and, for the owner alone, the invite code. */
async function detail(id: string, userId: string) {
  const crew = await summary(id, userId);
  if (!crew) return undefined;
  const visible = crew.privacy === 'public' || crew.my_role != null;
  const members = visible
    ? await query<{ user_id: string; wallet: string; role: Role; joined_at: Date }>(
        `SELECT user_id, wallet, role, joined_at FROM crew_members WHERE crew_id = $1
          ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'caller' THEN 1 ELSE 2 END, joined_at, user_id`,
        [id],
      )
    : [];
  return {
    crew: toSummary(crew),
    members: members.map((m) => ({
      userId: m.user_id,
      wallet: m.wallet,
      walletShort: walletShort(m.wallet),
      role: m.role,
      joinedAt: m.joined_at.toISOString(),
    })),
    myRole: crew.my_role,
    inviteCode: crew.my_role === 'owner' ? crew.invite_code : null,
  };
}

/** A member reading the club is in it: stamp them online, at most every 20 seconds. A non-member matches no row. */
async function stampSeen(crew: string, userId: string) {
  await query(
    `UPDATE crew_members SET seen_at = now()
      WHERE crew_id = $1 AND user_id = $2 AND (seen_at IS NULL OR seen_at < now() - interval '20 seconds')`,
    [crew, userId],
  );
}

/** Escape a search term for ILIKE, so `_` in a handle search means an underscore. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

/** Ten characters with no 0/o or 1/l to misread when a code is read out loud. */
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newInviteCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

async function systemMessage(client: pg.PoolClient, crew: string, userId: string, wallet: string, text: string) {
  await client.query(
    `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text) VALUES ($1, $2, $3, 'system', $4)`,
    [crew, userId, wallet, text],
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The rate limit on posting

/*
 * Twenty messages a minute per user, across every crew. In memory and per process, like `http/rate-limit.ts` and for
 * the same reason: it is a rail against a runaway client, not a billing boundary. That limiter budgets requests per
 * path family; this one counts posts, so a refused or invalid post does not spend the budget.
 */
const posts = new Map<string, number[]>();

/** Testing only — a limiter that remembers across cases proves nothing about any of them. */
export function resetCrewRateLimit(): void {
  posts.clear();
}

function recentPosts(userId: string, now: number): number[] {
  const kept = (posts.get(userId) ?? []).filter((t) => now - t < MESSAGE_WINDOW_MS);
  if (kept.length) posts.set(userId, kept);
  else posts.delete(userId);
  return kept;
}

// ---------------------------------------------------------------------------------------------------------------------
// Routes. `/crews/leaderboard` is registered before `/crews/:id` so it is never read as an id.

crewRoutes.get('/crews', async (c) => {
  const { userId } = requireUser(c);
  const scope = z.enum(['mine', 'discover']).default('mine').parse(c.req.query('scope') ?? undefined);
  const q = z.string().trim().max(40).optional().parse(c.req.query('q') ?? undefined);
  const pattern = q ? likePattern(q) : null;
  const search = `($2::text IS NULL OR c.handle ILIKE $2 OR c.name ILIKE $2)`;

  const rows =
    scope === 'mine'
      ? await query<SummaryRow>(
          `${SUMMARY_SELECT} WHERE m.user_id IS NOT NULL AND ${search}
            ORDER BY coalesce(lm.created_at, c.created_at) DESC, c.id LIMIT 100`,
          [userId, pattern],
        )
      : await query<SummaryRow>(
          `${SUMMARY_SELECT} WHERE c.privacy = 'public' AND ${search}
            ORDER BY member_count DESC, coalesce(lm.created_at, c.created_at) DESC, c.id LIMIT 50`,
          [userId, pattern],
        );
  return c.json({ scope, crews: rows.map(toSummary) });
});

/**
 * The calls across every crew you are in, newest first — the inbox and the "new call" pop-up read this. `after` returns
 * only calls newer than that message id, so a poll costs one indexed range scan.
 */
crewRoutes.get('/crews/feed', async (c) => {
  const after = z.coerce.number().int().min(0).optional().parse(c.req.query('after') ?? undefined);
  const limit = z.coerce.number().int().min(1).max(50).default(30).parse(c.req.query('limit') ?? undefined);
  const { userId } = requireUser(c);
  const rows = await query<MessageRow & { crew_name: string; crew_handle: string }>(
    `SELECT m.*, cm.role AS author_role, cr.name AS crew_name, cr.handle AS crew_handle,
            a.name AS agent_name, a.persona_id AS agent_persona,
            (SELECT count(*) FROM crew_copies x WHERE x.message_id = m.id)::int AS copy_count,
            EXISTS (SELECT 1 FROM crew_copies x WHERE x.message_id = m.id AND x.user_id = $1) AS copied_by_me
       FROM crew_messages m
       JOIN crew_members mine ON mine.crew_id = m.crew_id AND mine.user_id = $1
       JOIN crews cr ON cr.id = m.crew_id
       LEFT JOIN crew_members cm ON cm.crew_id = m.crew_id AND cm.user_id = m.author_user_id
       LEFT JOIN agents a ON a.id = m.agent_id
      WHERE m.kind = 'call' AND m.author_user_id <> $1 ${after != null ? 'AND m.id > $3' : ''}
      ORDER BY m.id DESC
      LIMIT $2`,
    after != null ? [userId, limit, after] : [userId, limit],
  );
  return c.json({
    calls: rows.map((m) => ({
      id: Number(m.id),
      crew: { id: m.crew_id, name: m.crew_name, handle: m.crew_handle },
      kind: m.kind,
      text: m.text,
      call: m.call,
      author: { userId: m.author_user_id, wallet: m.author_wallet, walletShort: walletShort(m.author_wallet), role: m.author_role },
      agent: agentOf(m),
      createdAt: m.created_at.toISOString(),
      copyCount: m.copy_count,
      copiedByMe: m.copied_by_me,
    })),
  });
});

crewRoutes.get('/crews/leaderboard', async (c) => {
  requireUser(c);
  /*
   * Per caller, across public crews: how many calls they posted and how many times those calls were copied. Invite-only
   * crews stay out of it — their calls are for their members. The wallet is the one on the caller's latest call.
   */
  const rows = await query<{ user_id: string; wallet: string; calls: number; copies: number; crews: number }>(
    `SELECT m.author_user_id AS user_id,
            (array_agg(m.author_wallet ORDER BY m.id DESC))[1] AS wallet,
            count(*)::int AS calls,
            coalesce(sum(cp.n), 0)::int AS copies,
            count(DISTINCT m.crew_id)::int AS crews
       FROM crew_messages m
       JOIN crews c ON c.id = m.crew_id AND c.privacy = 'public'
       LEFT JOIN LATERAL (SELECT count(*) AS n FROM crew_copies x WHERE x.message_id = m.id) cp ON true
      WHERE m.kind = 'call'
      GROUP BY m.author_user_id
      ORDER BY copies DESC, calls DESC, user_id
      LIMIT 50`,
  );
  return c.json({
    leaders: rows.map((r, i) => ({
      rank: i + 1,
      userId: r.user_id,
      wallet: r.wallet,
      walletShort: walletShort(r.wallet),
      calls: r.calls,
      copies: r.copies,
      crews: r.crews,
    })),
  });
});

/**
 * A trader's public record (2026-11-13): the calls they posted with what the market has done since (the app prices
 * them live), how often they were copied, and the crews they are in. Read by wallet, because a crew names its members
 * by wallet.
 *
 * Only what the reader could already see in a room: calls and memberships in public crews, plus invite-only crews the
 * reader is in themselves. A trader who is only in crews the reader cannot open is not found, rather than a profile
 * that confirms they exist. No outcome is stored or computed here, for the reason the leaderboard gives above.
 */
const VISIBLE = `(cr.privacy = 'public' OR EXISTS (SELECT 1 FROM crew_members v WHERE v.crew_id = cr.id AND v.user_id = $2))`;

crewRoutes.get('/traders/:wallet', async (c) => {
  const { userId } = requireUser(c);
  const wallet = z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    .parse(c.req.param('wallet'));
  const calls = await query<MessageRow & { crew_name: string; crew_handle: string; crew_privacy: string }>(
    `SELECT m.*, cm.role AS author_role, cr.name AS crew_name, cr.handle AS crew_handle, cr.privacy AS crew_privacy,
            (SELECT count(*) FROM crew_copies x WHERE x.message_id = m.id)::int AS copy_count,
            EXISTS (SELECT 1 FROM crew_copies x WHERE x.message_id = m.id AND x.user_id = $2) AS copied_by_me
       FROM crew_messages m
       JOIN crews cr ON cr.id = m.crew_id
       LEFT JOIN crew_members cm ON cm.crew_id = m.crew_id AND cm.user_id = m.author_user_id
      WHERE m.kind = 'call' AND m.author_wallet = $1 AND ${VISIBLE}
      ORDER BY m.id DESC
      LIMIT 50`,
    [wallet, userId],
  );
  const totals = await one<{ calls: number; copies: number; copiers: number; first_call: Date | null }>(
    `SELECT count(DISTINCT m.id)::int AS calls, count(x.message_id)::int AS copies,
            count(DISTINCT x.user_id)::int AS copiers, min(m.created_at) AS first_call
       FROM crew_messages m
       JOIN crews cr ON cr.id = m.crew_id
       LEFT JOIN crew_copies x ON x.message_id = m.id
      WHERE m.kind = 'call' AND m.author_wallet = $1 AND ${VISIBLE}`,
    [wallet, userId],
  );
  const crews = await query<{
    id: string;
    name: string;
    handle: string;
    privacy: 'public' | 'invite';
    role: Role;
    joined_at: Date;
    member_count: number;
    mine: boolean;
  }>(
    `SELECT cr.id, cr.name, cr.handle, cr.privacy, cm.role, cm.joined_at,
            (SELECT count(*) FROM crew_members x WHERE x.crew_id = cr.id)::int AS member_count,
            EXISTS (SELECT 1 FROM crew_members v WHERE v.crew_id = cr.id AND v.user_id = $2) AS mine
       FROM crew_members cm
       JOIN crews cr ON cr.id = cm.crew_id
      WHERE cm.wallet = $1 AND ${VISIBLE}
      ORDER BY cm.joined_at`,
    [wallet, userId],
  );
  if (!calls.length && !crews.length) {
    return c.json({ error: 'not_found', detail: 'No trader with that wallet in any crew you can see.' }, 404);
  }
  const me = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id = $1 AND address = $2 LIMIT 1`, [
    userId,
    wallet,
  ]);
  return c.json({
    wallet,
    walletShort: walletShort(wallet),
    isMe: Boolean(me),
    since: (crews[0]?.joined_at ?? totals?.first_call ?? new Date()).toISOString(),
    stats: {
      calls: totals?.calls ?? 0,
      copies: totals?.copies ?? 0,
      copiers: totals?.copiers ?? 0,
      crews: crews.length,
    },
    calls: calls.map((m) => ({
      ...toMessage(m),
      crew: { id: m.crew_id, name: m.crew_name, handle: m.crew_handle, privacy: m.crew_privacy },
    })),
    crews: crews.map((r) => ({
      id: r.id,
      name: r.name,
      handle: r.handle,
      privacy: r.privacy,
      role: r.role,
      memberCount: r.member_count,
      joinedAt: r.joined_at.toISOString(),
      mine: r.mine,
    })),
  });
});

crewRoutes.post('/crews', async (c) => {
  const body = NewCrew.parse(await c.req.json());
  const { userId } = requireUser(c);
  const wallet = (await requireWallet(c)).address;
  try {
    const id = await tx(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO crews (handle, name, about, privacy, owner_user_id, invite_code)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [body.handle, body.name, body.about, body.privacy, userId, body.privacy === 'invite' ? newInviteCode() : null],
      );
      const crew = rows[0]!.id;
      await client.query(`INSERT INTO crew_members (crew_id, user_id, wallet, role) VALUES ($1, $2, $3, 'owner')`, [
        crew,
        userId,
        wallet,
      ]);
      await systemMessage(client, crew, userId, wallet, 'Crew created');
      return crew;
    });
    return c.json(await detail(id, userId), 201);
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return c.json({ error: 'handle_taken', detail: `@${body.handle} is already a crew.` }, 409);
    }
    throw e;
  }
});

crewRoutes.get('/crews/:id', async (c) => {
  const { userId } = requireUser(c);
  const id = crewId.parse(c.req.param('id'));
  // Opening the club is being in it: a member reading its page counts as online, as their room reads do.
  await stampSeen(id, userId);
  const out = await detail(id, userId);
  return out ? c.json(out) : notFound(c);
});

/** Join a crew, by id, with the invite code an invite-only crew asks for. Refusals come back as a status and a sentence. */
async function joinCrew(id: string, code: string | undefined, userId: string, wallet: string) {
  return tx(async (client) => {
    // Locked, so two joins at member 199 cannot both become member 200.
    const { rows } = await client.query<CrewRow>(`SELECT * FROM crews WHERE id = $1 FOR UPDATE`, [id]);
    const crew = rows[0];
    if (!crew) return { status: 404 as const, error: 'not_found', detail: 'No crew with that id.' };
    if (crew.privacy === 'invite') {
      if (!code) return { status: 403 as const, error: 'invite_required', detail: 'This crew is invite-only. Ask its owner for the code.' };
      if (code !== crew.invite_code) return { status: 403 as const, error: 'invalid_code', detail: 'That invite code is not this crew’s.' };
    }
    const already = await client.query(`SELECT 1 FROM crew_members WHERE crew_id = $1 AND user_id = $2`, [id, userId]);
    if (already.rowCount) return { status: 409 as const, error: 'already_member', detail: 'You are already in this crew.' };
    const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM crew_members WHERE crew_id = $1`, [id]);
    if (count.rows[0]!.n >= MAX_MEMBERS) {
      return { status: 409 as const, error: 'crew_full', detail: `A crew holds ${MAX_MEMBERS} members.` };
    }
    await client.query(`INSERT INTO crew_members (crew_id, user_id, wallet, role) VALUES ($1, $2, $3, 'member')`, [
      id,
      userId,
      wallet,
    ]);
    await systemMessage(client, id, userId, wallet, `${walletShort(wallet)} joined`);
    return undefined;
  });
}

const inviteCode = z.string().trim().toLowerCase().max(32).optional();

crewRoutes.post('/crews/:id/join', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const body = z
    .object({ code: inviteCode })
    .strict()
    .parse(await c.req.json().catch(() => ({})));
  const { userId } = requireUser(c);
  const wallet = (await requireWallet(c)).address;
  const refused = await joinCrew(id, body.code, userId, wallet);
  if (refused) return c.json({ error: refused.error, detail: refused.detail }, refused.status);
  return c.json(await detail(id, userId));
});

/**
 * Join with nothing but the code an owner shared ("Crew code: abcd123456"): the code names its crew, so the person who
 * was sent it needs no link and no id. A code that is no crew's current one is refused the same way however it misses,
 * so codes cannot be probed for which crews exist.
 */
crewRoutes.post('/crews/redeem', async (c) => {
  const body = z
    .object({ code: z.string().trim().toLowerCase().regex(/^[a-z0-9]{10}$/, 'An invite code is 10 letters and numbers.') })
    .strict()
    .parse(await c.req.json().catch(() => ({})));
  const { userId } = requireUser(c);
  const wallet = (await requireWallet(c)).address;
  const id = (await one<{ id: string }>(`SELECT id FROM crews WHERE invite_code = $1`, [body.code]))?.id;
  if (!id) return c.json({ error: 'invalid_code', detail: 'No crew has that invite code. Check it with whoever sent it.' }, 404);
  const refused = await joinCrew(id, body.code, userId, wallet);
  if (refused) return c.json({ error: refused.error, detail: refused.detail }, refused.status);
  return c.json(await detail(id, userId));
});

crewRoutes.post('/crews/:id/leave', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { userId } = requireUser(c);

  const out = await tx(async (client) => {
    const crew = await client.query(`SELECT 1 FROM crews WHERE id = $1 FOR UPDATE`, [id]);
    if (!crew.rowCount) return { status: 404 as const, error: 'not_found', detail: 'No crew with that id.' };
    const { rows } = await client.query<{ role: Role; wallet: string }>(
      `SELECT role, wallet FROM crew_members WHERE crew_id = $1 AND user_id = $2`,
      [id, userId],
    );
    const me = rows[0];
    if (!me) return { status: 404 as const, error: 'not_member', detail: 'You are not in this crew.' };
    if (me.role === 'owner') {
      const others = await client.query(`SELECT 1 FROM crew_members WHERE crew_id = $1 AND user_id <> $2 LIMIT 1`, [id, userId]);
      if (others.rowCount) {
        return { status: 409 as const, error: 'owner_must_stay', detail: 'The owner cannot leave while the crew has other members.' };
      }
      // The owner was the last one in: the crew goes with them, messages and copies included.
      await client.query(`DELETE FROM crews WHERE id = $1`, [id]);
      return { left: true, crewDeleted: true };
    }
    await client.query(`DELETE FROM crew_members WHERE crew_id = $1 AND user_id = $2`, [id, userId]);
    await systemMessage(client, id, userId, me.wallet, `${walletShort(me.wallet)} left`);
    return { left: true, crewDeleted: false };
  });
  if ('error' in out) return c.json({ error: out.error, detail: out.detail }, out.status);
  return c.json(out);
});

crewRoutes.post('/crews/:id/role', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const body = z
    .object({ userId: z.string().trim().min(1).max(200), role: z.enum(['caller', 'member']) })
    .strict()
    .parse(await c.req.json());
  const { userId } = requireUser(c);

  const refused = await tx(async (client) => {
    const crew = await client.query<{ owner_user_id: string }>(`SELECT owner_user_id FROM crews WHERE id = $1 FOR UPDATE`, [id]);
    if (!crew.rowCount) return { status: 404 as const, error: 'not_found', detail: 'No crew with that id.' };
    const me = await client.query<{ role: Role; wallet: string }>(
      `SELECT role, wallet FROM crew_members WHERE crew_id = $1 AND user_id = $2`,
      [id, userId],
    );
    const owner = me.rows[0];
    if (owner?.role !== 'owner') return { status: 403 as const, error: 'owner_only', detail: 'Only the crew’s owner changes roles.' };
    const target = await client.query<{ role: Role; wallet: string }>(
      `SELECT role, wallet FROM crew_members WHERE crew_id = $1 AND user_id = $2`,
      [id, body.userId],
    );
    const t = target.rows[0];
    if (!t) return { status: 404 as const, error: 'not_member', detail: 'That user is not in this crew.' };
    if (t.role === 'owner') return { status: 409 as const, error: 'owner_role_fixed', detail: 'The owner’s role does not change.' };
    if (t.role !== body.role) {
      await client.query(`UPDATE crew_members SET role = $3 WHERE crew_id = $1 AND user_id = $2`, [id, body.userId, body.role]);
      await systemMessage(
        client,
        id,
        userId,
        owner.wallet,
        body.role === 'caller' ? `${walletShort(t.wallet)} is now a caller` : `${walletShort(t.wallet)} is no longer a caller`,
      );
    }
    return undefined;
  });
  if (refused) return c.json({ error: refused.error, detail: refused.detail }, refused.status);
  return c.json(await detail(id, userId));
});

crewRoutes.post('/crews/:id/invite/rotate', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { userId } = requireUser(c);
  const crew = await summary(id, userId);
  if (!crew) return notFound(c);
  if (crew.my_role !== 'owner') return c.json({ error: 'owner_only', detail: 'Only the crew’s owner reads or rotates its invite code.' }, 403);
  if (crew.privacy !== 'invite') return c.json({ error: 'not_invite_only', detail: 'A public crew has no invite code.' }, 409);
  const row = await one<{ invite_code: string }>(`UPDATE crews SET invite_code = $2 WHERE id = $1 RETURNING invite_code`, [
    id,
    newInviteCode(),
  ]);
  return c.json({ inviteCode: row!.invite_code });
});

crewRoutes.get('/crews/:id/messages', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const after = z.coerce.number().int().min(0).optional().parse(c.req.query('after') ?? undefined);
  const limit = z.coerce.number().int().min(1).max(100).default(50).parse(c.req.query('limit') ?? undefined);
  /** Seconds to hold for something newer than `after` (2026-11-13). Zero, the default, answers at once as before. */
  const wait = z.coerce.number().int().min(0).max(MAX_WAIT_S).default(0).parse(c.req.query('wait') ?? undefined);
  /**
   * The reactions cursor the last read returned (2026-11-21): this read also hands back every message whose reactions
   * changed after it, and a reaction wakes a held read the way a post does. Absent, the read only reports the cursor.
   */
  const rx = z.coerce.number().int().min(0).optional().parse(c.req.query('rx') ?? undefined);
  const { userId } = requireUser(c);
  const crew = await summary(id, userId);
  if (!crew) return notFound(c);
  if (crew.privacy === 'invite' && !crew.my_role) {
    return c.json({ error: 'members_only', detail: 'This crew is invite-only; its messages are for its members.' }, 403);
  }
  if (crew.my_role) await stampSeen(id, userId);

  /*
   * Ascending either way. With `after`, the next page forward from that id — the poll. Without it, the latest `limit`
   * messages — what a chat opens on — still oldest first.
   */
  const read = async () =>
    after != null
      ? await query<MessageRow>(`${MESSAGE_SELECT} AND m.id > $3 ORDER BY m.id ASC LIMIT $4`, [id, userId, after, limit])
      : (await query<MessageRow>(`${MESSAGE_SELECT} ORDER BY m.id DESC LIMIT $3`, [id, userId, limit])).reverse();

  /** Messages whose reactions changed after `rx`, with their reactions now, and the cursor to pass next time. */
  const touched = async () => {
    if (rx == null) {
      const top = await one<{ seq: string | null }>(`SELECT max(reactions_seq) AS seq FROM crew_messages WHERE crew_id = $1`, [id]);
      return { changed: [] as { id: string; seq: string; reactions: Reaction[] }[], cursor: Number(top?.seq ?? 0) };
    }
    const changed = await query<{ id: string; seq: string; reactions: Reaction[] }>(
      `SELECT m.id, m.reactions_seq AS seq, ${reactionsOf('crew_reactions', 'm.id', '$2')} AS reactions
         FROM crew_messages m
        WHERE m.crew_id = $1 AND m.reactions_seq > $3
        ORDER BY m.reactions_seq ASC LIMIT 200`,
      [id, userId, rx],
    );
    return { changed, cursor: changed.length ? Number(changed.at(-1)!.seq) : rx };
  };

  let rows = await read();
  let moved = await touched();
  let pinnedId = crew.pinned_message_id;
  /*
   * Held, not polled: with nothing new, wait for a post or a reaction in this crew (on any copy of the server) or for the
   * time to run out, then read once more. No database connection is held while waiting. A pin wakes the crew too, and
   * answers the read with the new pin, or the room would show the old banner until the hold ran out.
   */
  if (after != null && wait > 0 && rows.length === 0 && moved.changed.length === 0) {
    const deadline = Date.now() + wait * 1000;
    const signal = c.req.raw.signal;
    while (rows.length === 0 && moved.changed.length === 0 && Date.now() < deadline && !signal?.aborted) {
      const woken = await waitForCrew(id, deadline - Date.now(), signal);
      rows = await read();
      moved = await touched();
      if (!woken) break;
      const now = await one<{ pinned_message_id: string | null }>(`SELECT pinned_message_id FROM crews WHERE id = $1`, [id]);
      if (!now) break;
      if (String(now.pinned_message_id) !== String(pinnedId)) {
        pinnedId = now.pinned_message_id;
        break;
      }
    }
  }

  const pinned = pinnedId
    ? await one<MessageRow>(`${MESSAGE_SELECT} AND m.id = $3`, [id, userId, pinnedId])
    : undefined;

  return c.json({
    messages: rows.map(toMessage),
    myRole: crew.my_role,
    pinned: pinned ? toMessage(pinned) : null,
    reactions: moved.changed.map((r) => ({ messageId: Number(r.id), reactions: r.reactions })),
    rx: moved.cursor,
  });
});

/**
 * React to a message with one emoji, or take a reaction back (2026-11-21). Members only, never on a system line. One
 * person puts at most three different emoji on a message; the same one twice is one reaction. Both answer the message's
 * reactions as they now stand, and wake every held read of the room so the others see it at once.
 */
async function react(c: Context, adding: boolean) {
  const id = crewId.parse(c.req.param('id'));
  const mid = z.coerce.number().int().positive().parse(c.req.param('mid'));
  const { emoji } = ReactionInput.parse(
    adding ? await c.req.json() : { emoji: c.req.query('emoji') ?? (await c.req.json().catch(() => ({}))).emoji },
  );
  const { userId } = requireUser(c);

  const member = await one(`SELECT 1 FROM crew_members WHERE crew_id = $1 AND user_id = $2`, [id, userId]);
  if (!member) {
    const exists = await one(`SELECT 1 FROM crews WHERE id = $1`, [id]);
    if (!exists) return notFound(c);
    return c.json({ error: 'members_only', detail: 'Join this crew to react in it.' }, 403);
  }
  const msg = await one<{ kind: Kind }>(`SELECT kind FROM crew_messages WHERE id = $1 AND crew_id = $2`, [mid, id]);
  if (!msg) return c.json({ error: 'not_found', detail: 'No message with that id in this crew.' }, 404);
  if (msg.kind === 'system') return c.json({ error: 'not_reactable', detail: 'A join or leave line takes no reactions.' }, 409);

  const changed = await tx(async (client) => {
    // Locked, so two quick taps cannot both slip under the per-person limit.
    await client.query(`SELECT 1 FROM crew_messages WHERE id = $1 FOR UPDATE`, [mid]);
    if (adding) {
      const mine = await client.query<{ emoji: string }>(
        `SELECT emoji FROM crew_reactions WHERE message_id = $1 AND user_id = $2`,
        [mid, userId],
      );
      if (mine.rows.some((r) => r.emoji === emoji)) return false;
      if (mine.rows.length >= MAX_REACTIONS_PER_PERSON) return 'full' as const;
      await client.query(`INSERT INTO crew_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3)`, [mid, userId, emoji]);
    } else {
      const gone = await client.query(`DELETE FROM crew_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`, [
        mid,
        userId,
        emoji,
      ]);
      if (!gone.rowCount) return false;
    }
    await client.query(`UPDATE crew_messages SET reactions_seq = nextval('crew_reactions_seq') WHERE id = $1`, [mid]);
    return true;
  });
  if (changed === 'full') {
    return c.json(
      { error: 'too_many_reactions', detail: `One person puts at most ${MAX_REACTIONS_PER_PERSON} reactions on a message.` },
      409,
    );
  }
  if (changed) await announce(id, query);
  const now = await one<{ reactions: Reaction[] }>(`SELECT ${reactionsOf('crew_reactions', '$1', '$2')} AS reactions`, [mid, userId]);
  return c.json({ messageId: mid, reactions: now?.reactions ?? [] }, adding && changed ? 201 : 200);
}

crewRoutes.post('/crews/:id/messages/:mid/reactions', (c) => react(c, true));
crewRoutes.delete('/crews/:id/messages/:mid/reactions', (c) => react(c, false));

/**
 * Pin one message to the top of the room, or clear the pin with `messageId: null` (2026-11-13). The owner and callers
 * decide what the crew sees first, the same people who may post calls.
 */
crewRoutes.post('/crews/:id/pin', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const { messageId } = z
    .object({ messageId: z.number().int().positive().nullable() })
    .strict()
    .parse(await c.req.json());
  const { userId } = requireUser(c);
  const crew = await summary(id, userId);
  if (!crew) return notFound(c);
  if (crew.my_role !== 'owner' && crew.my_role !== 'caller') {
    return c.json({ error: 'callers_only', detail: 'Only the owner and callers pin messages.' }, 403);
  }
  if (messageId != null) {
    const exists = await one(`SELECT 1 FROM crew_messages WHERE id = $1 AND crew_id = $2`, [messageId, id]);
    if (!exists) return c.json({ error: 'not_found', detail: 'That message is not in this crew.' }, 404);
  }
  await query(`UPDATE crews SET pinned_message_id = $2 WHERE id = $1`, [id, messageId]);
  await announce(id, query);
  return c.json({ pinnedMessageId: messageId });
});

crewRoutes.post('/crews/:id/messages', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const body = NewMessage.parse(await c.req.json());
  const { userId } = requireUser(c);

  const me = await one<{ role: Role; wallet: string }>(
    `SELECT m.role, m.wallet FROM crew_members m WHERE m.crew_id = $1 AND m.user_id = $2`,
    [id, userId],
  );
  if (!me) {
    const exists = await one(`SELECT 1 FROM crews WHERE id = $1`, [id]);
    if (!exists) return notFound(c);
    return c.json({ error: 'members_only', detail: 'Join this crew to post in it.' }, 403);
  }
  const call = 'call' in body ? body.call : null;
  if (body.replyTo != null) {
    const parent = await one(`SELECT 1 FROM crew_messages WHERE id = $1 AND crew_id = $2`, [body.replyTo, id]);
    if (!parent) return c.json({ error: 'not_found', detail: 'The message you replied to is not in this crew.' }, 404);
  }
  if (call && me.role === 'member') {
    return c.json({ error: 'callers_only', detail: 'Only the owner and callers post calls. Anyone in the crew can chat.' }, 403);
  }

  const now = Date.now();
  const recent = recentPosts(userId, now);
  if (recent.length >= MESSAGE_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((recent[0]! + MESSAGE_WINDOW_MS - now) / 1000));
    c.header('retry-after', String(retryAfter));
    return c.json(
      {
        error: 'rate_limited',
        message: `Too many messages. Try again in ${retryAfter}s.`,
        limit: MESSAGE_LIMIT,
        windowSeconds: MESSAGE_WINDOW_MS / 1000,
      },
      429,
    );
  }

  // The current wallet, the same as every other route reads. A member whose account has since lost every wallet row
  // keeps posting under the address they joined with rather than being refused mid-conversation.
  const wallet = (await requireWallet(c).catch(() => undefined))?.address ?? me.wallet;
  const sticker = 'sticker' in body ? body.sticker : null;
  const text = sticker ?? ('text' in body ? (body.text ?? '') : '');
  const row = await one<{ id: string }>(
    `INSERT INTO crew_messages (crew_id, author_user_id, author_wallet, kind, text, call, reply_to)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [id, userId, wallet, call ? 'call' : sticker ? 'sticker' : 'text', text, call ? JSON.stringify(call) : null, body.replyTo ?? null],
  );
  recent.push(now);
  posts.set(userId, recent);
  // Wake every held read of this crew, on this copy of the server and the others.
  await announce(id, query);

  const saved = await one<MessageRow>(`${MESSAGE_SELECT} AND m.id = $3`, [id, userId, row!.id]);
  return c.json({ message: toMessage(saved!) }, 201);
});

crewRoutes.post('/crews/:id/messages/:mid/copies', async (c) => {
  const id = crewId.parse(c.req.param('id'));
  const mid = z.coerce.number().int().positive().parse(c.req.param('mid'));
  const body = NewCopy.parse(await c.req.json());
  const { userId } = requireUser(c);

  const crew = await summary(id, userId);
  if (!crew) return notFound(c);
  if (crew.privacy === 'invite' && !crew.my_role) {
    return c.json({ error: 'members_only', detail: 'This crew is invite-only; its calls are for its members.' }, 403);
  }
  const msg = await one<{ kind: string; author_user_id: string }>(
    `SELECT kind, author_user_id FROM crew_messages WHERE id = $1 AND crew_id = $2`,
    [mid, id],
  );
  if (!msg) return c.json({ error: 'not_found', detail: 'No message with that id in this crew.' }, 404);
  if (msg.kind !== 'call') return c.json({ error: 'not_a_call', detail: 'Only a call can be copied.' }, 409);
  if (msg.author_user_id === userId) {
    return c.json({ error: 'own_call', detail: 'A caller cannot copy their own call.' }, 403);
  }
  const wallet = (await requireWallet(c)).address;

  try {
    const row = await one<{ created_at: Date }>(
      `INSERT INTO crew_copies (message_id, user_id, wallet, signature, size_usd) VALUES ($1, $2, $3, $4, $5) RETURNING created_at`,
      [mid, userId, wallet, body.signature, body.sizeUsd ?? null],
    );
    const count = await one<{ n: number }>(`SELECT count(*)::int AS n FROM crew_copies WHERE message_id = $1`, [mid]);
    return c.json(
      {
        copy: {
          messageId: mid,
          wallet,
          signature: body.signature,
          sizeUsd: body.sizeUsd,
          createdAt: row!.created_at.toISOString(),
        },
        copyCount: count!.n,
      },
      201,
    );
  } catch (e) {
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505') {
      return err.constraint === 'crew_copies_signature_key'
        ? c.json({ error: 'signature_used', detail: 'That trade is already recorded as a copy.' }, 409)
        : c.json({ error: 'already_copied', detail: 'You already copied this call.' }, 409);
    }
    throw e;
  }
});
