/**
 * Closed beta (2026-11-12): the invite gate, redeeming a code, each member's codes to share, and the ops view of both.
 *
 * Off unless `XORR_BETA_GATE=1`. With the gate on, a signed-in person who has not redeemed a code is answered 403
 * `beta_required` on everything except `/beta/*` and `/feedback`; the public surface stays public, and an agent key or
 * the operator token is never gated, because neither is a person waiting to get in.
 *
 * The ops routes take the operator credential (`OPERATOR_TOKEN`, resolved by the auth middleware into an operator
 * principal), the same check `/ops/tick` makes. Nothing here moves money: these tables hold who may use the app.
 */
import type { Context, Next } from 'hono';
import { Hono } from 'hono';
import { z } from 'zod';
import { one, pool, query, tx } from '../db/index.js';
import { requireUser } from '../auth/middleware.js';
import { perCallerLimit } from '../http/rate-limit.js';
import { currentWallet } from './wallet-context.js';
import { displayCode, normalizeCode, toCsv } from '../beta/codes.js';
import { OPERATOR, betaGateOn, invitesPerMember, mintCodes, redeem, topUpPersonalCodes } from '../beta/store.js';

export const betaRoutes = new Hono();

// ---------------------------------------------------------------------------------------------------------------------
// The gate

/** Paths a signed-in non-member may still reach: the way in, and the way to tell us it is broken. */
function exempt(path: string): boolean {
  return path.startsWith('/beta/') || path === '/feedback';
}

/*
 * Members, remembered for a minute so the gate is not a database read on every request. Only a YES is cached: a
 * person who just redeemed a code must not be refused for a minute afterwards. Membership is never taken away (a
 * revoked code stops new joins, not existing members), so a stale yes cannot let anyone in who should be out.
 */
const MEMBER_TTL_MS = 60_000;
const members = new Map<string, number>();

/** Testing only. */
export function resetBetaCache(): void {
  members.clear();
}

async function isMember(userId: string): Promise<boolean> {
  const now = Date.now();
  const until = members.get(userId);
  if (until && until > now) return true;
  const row = await one(`SELECT 1 FROM beta_members WHERE user_id = $1`, [userId]);
  if (!row) return false;
  if (members.size > 10_000) members.clear();
  members.set(userId, now + MEMBER_TTL_MS);
  return true;
}

export const BETA_REQUIRED = {
  error: 'beta_required',
  detail: 'XORR is in closed beta. Enter an invite code to get in.',
} as const;

export async function betaGate(c: Context, next: Next): Promise<Response | void> {
  if (!betaGateOn() || c.req.method === 'OPTIONS') return next();
  // Public routes carry no user; machine callers carry a principal. Only a person can be waiting at the door.
  const user = c.get('user');
  if (!user || c.get('principal') || exempt(c.req.path)) return next();
  if (await isMember(user.userId)) return next();
  return c.json(BETA_REQUIRED, 403);
}

// ---------------------------------------------------------------------------------------------------------------------
// A person

async function walletOf(c: Context): Promise<string | null> {
  return (await currentWallet(c))?.address ?? requireUser(c).walletAddress ?? null;
}

type CodeRow = {
  code: string;
  uses: number;
  max_uses: number;
  expires_at: Date | null;
  revoked_at: Date | null;
  joined: number;
};

function codeView(r: CodeRow) {
  return {
    code: r.code,
    display: displayCode(r.code),
    uses: r.uses,
    maxUses: r.max_uses,
    left: r.revoked_at ? 0 : Math.max(0, r.max_uses - r.uses),
    expiresAt: r.expires_at,
    revoked: r.revoked_at !== null,
    joined: r.joined,
  };
}

const CODE_SELECT = `
  SELECT i.code, i.uses, i.max_uses, i.expires_at, i.revoked_at, i.label, i.created_by, i.created_at,
         (SELECT count(*)::int FROM beta_members m WHERE m.code = i.code) AS joined
    FROM beta_invites i`;

betaRoutes.get('/beta/me', async (c) => {
  const { userId } = requireUser(c);
  const member = await one<{ joined_at: Date; code: string }>(
    `SELECT joined_at, code FROM beta_members WHERE user_id = $1`,
    [userId],
  );
  if (member) await tx((client) => topUpPersonalCodes(client, userId));
  const codes = member
    ? await query<CodeRow>(`${CODE_SELECT} WHERE i.created_by = $1 ORDER BY i.created_at, i.code`, [userId])
    : [];
  return c.json({
    gate: betaGateOn(),
    member: Boolean(member),
    joinedAt: member?.joined_at ?? null,
    invitesPerMember: invitesPerMember(),
    codes: codes.map(codeView),
    joinedFromMyCodes: codes.reduce((n, r) => n + r.joined, 0),
  });
});

const REDEEM_MESSAGES = {
  invalid_code: 'That code is not one of ours. Check it and try again.',
  code_used_up: 'That code has already been used.',
  code_expired: 'That code has expired.',
  code_revoked: 'That code was turned off.',
} as const;
const REDEEM_STATUS = { invalid_code: 404, code_used_up: 409, code_expired: 410, code_revoked: 410 } as const;

/** Ten tries per ten minutes per person. Generous for typos, useless for guessing a ten-character code. */
const redeemLimit = perCallerLimit('beta-redeem', 10, 10 * 60_000);

betaRoutes.post('/beta/redeem', redeemLimit, async (c) => {
  const { userId } = requireUser(c);
  const body = z.object({ code: z.string().max(40) }).parse(await c.req.json());
  const code = normalizeCode(body.code);
  if (!code) return c.json({ error: 'invalid_code', detail: REDEEM_MESSAGES.invalid_code }, 400);
  const out = await redeem(userId, await walletOf(c), code);
  if (!out.ok) return c.json({ error: out.reason, detail: REDEEM_MESSAGES[out.reason] }, REDEEM_STATUS[out.reason]);
  members.set(userId, Date.now() + MEMBER_TTL_MS);
  return c.json({ member: true, joined: out.joined, joinedAt: out.joinedAt });
});

// ---------------------------------------------------------------------------------------------------------------------
// Feedback

/** Six per ten minutes per person. A tester with a lot to say can say it in one message. */
const feedbackLimit = perCallerLimit('feedback', 6, 10 * 60_000);

const FeedbackBody = z.object({
  kind: z.enum(['bug', 'idea', 'other']),
  text: z.string().trim().min(1, 'Write something first.').max(2000, 'Keep it under 2,000 characters.'),
  screen: z.string().trim().max(200).optional(),
  appVersion: z.string().trim().max(64).optional(),
  platform: z.string().trim().max(32).optional(),
});

betaRoutes.post('/feedback', feedbackLimit, async (c) => {
  const { userId } = requireUser(c);
  const b = FeedbackBody.parse(await c.req.json());
  const row = await one<{ id: string; created_at: Date }>(
    `INSERT INTO feedback (user_id, wallet, kind, text, screen, app_version, platform)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at`,
    [userId, await walletOf(c), b.kind, b.text, b.screen || null, b.appVersion || null, b.platform || null],
  );
  return c.json({ id: Number(row!.id), createdAt: row!.created_at }, 201);
});

// ---------------------------------------------------------------------------------------------------------------------
// Ops

async function operatorOnly(c: Context, next: Next): Promise<Response | void> {
  if (c.get('principal')?.kind !== 'operator') {
    return c.json({ error: 'forbidden', detail: 'This is the operator’s.' }, 403);
  }
  return next();
}
betaRoutes.use('/ops/beta/*', operatorOnly);
betaRoutes.use('/ops/feedback', operatorOnly);

const wantsCsv = (c: Context) => c.req.query('format') === 'csv';

function csv(c: Context, body: string, name: string): Response {
  c.header('content-type', 'text/csv; charset=utf-8');
  c.header('content-disposition', `attachment; filename="${name}"`);
  c.header('cache-control', 'no-store');
  return c.body(body);
}

const MintBody = z.object({
  count: z.number().int().min(1).max(2000),
  label: z.string().trim().max(80).default(''),
  maxUses: z.number().int().min(1).max(100_000).default(1),
  expiresAt: z.string().datetime().optional(),
});

betaRoutes.post('/ops/beta/codes', async (c) => {
  const b = MintBody.parse(await c.req.json());
  const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;
  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    return c.json({ error: 'invalid_request', detail: 'expiresAt is in the past.' }, 400);
  }
  const codes = await mintCodes(pool, {
    count: b.count,
    label: b.label,
    maxUses: b.maxUses,
    expiresAt,
    createdBy: OPERATOR,
  });
  if (wantsCsv(c)) {
    return csv(
      c,
      toCsv(['code', 'label', 'max_uses', 'expires_at'], codes.map((k) => [displayCode(k), b.label, b.maxUses, expiresAt])),
      'xorr-beta-codes.csv',
    );
  }
  c.header('cache-control', 'no-store');
  return c.json(
    { count: codes.length, label: b.label, maxUses: b.maxUses, expiresAt, codes: codes.map((k) => ({ code: k, display: displayCode(k) })) },
    201,
  );
});

betaRoutes.get('/ops/beta/codes', async (c) => {
  const label = z.string().max(80).optional().parse(c.req.query('label') ?? undefined);
  const limit = z.coerce.number().int().min(1).max(5000).default(1000).parse(c.req.query('limit') ?? undefined);
  const rows = await query<CodeRow & { label: string; created_by: string; created_at: Date }>(
    `${CODE_SELECT} WHERE ($1::text IS NULL OR i.label = $1) ORDER BY i.created_at DESC, i.code LIMIT $2`,
    [label ?? null, limit],
  );
  if (wantsCsv(c)) {
    return csv(
      c,
      toCsv(
        ['code', 'label', 'created_by', 'uses', 'max_uses', 'joined', 'expires_at', 'revoked_at', 'created_at'],
        rows.map((r) => [displayCode(r.code), r.label, r.created_by, r.uses, r.max_uses, r.joined, r.expires_at, r.revoked_at, r.created_at]),
      ),
      'xorr-beta-codes.csv',
    );
  }
  c.header('cache-control', 'no-store');
  return c.json({
    count: rows.length,
    codes: rows.map((r) => ({ ...codeView(r), label: r.label, createdBy: r.created_by, createdAt: r.created_at })),
  });
});

betaRoutes.get('/ops/beta/members', async (c) => {
  const totals = await one<{ members: number; codes: number; spent: number }>(
    `SELECT (SELECT count(*)::int FROM beta_members) AS members,
            (SELECT count(*)::int FROM beta_invites) AS codes,
            (SELECT coalesce(sum(uses), 0)::int FROM beta_invites) AS spent`,
  );
  const byLabel = await query<{ label: string; members: number }>(
    `SELECT i.label, count(*)::int AS members FROM beta_members m JOIN beta_invites i ON i.code = m.code
      GROUP BY i.label ORDER BY members DESC`,
  );
  const recent = await query<{ user_id: string; wallet: string | null; code: string; joined_at: Date }>(
    `SELECT user_id, wallet, code, joined_at FROM beta_members ORDER BY joined_at DESC LIMIT 100`,
  );
  return c.json({
    gate: betaGateOn(),
    members: totals?.members ?? 0,
    codes: totals?.codes ?? 0,
    codesSpent: totals?.spent ?? 0,
    byLabel,
    recent: recent.map((r) => ({ userId: r.user_id, wallet: r.wallet, code: displayCode(r.code), joinedAt: r.joined_at })),
  });
});

betaRoutes.post('/ops/beta/codes/:code/revoke', async (c) => {
  const code = normalizeCode(c.req.param('code'));
  if (!code) return c.json({ error: 'invalid_code', detail: 'Not a code.' }, 400);
  const row = await one<{ revoked_at: Date }>(
    `UPDATE beta_invites SET revoked_at = coalesce(revoked_at, now()) WHERE code = $1 RETURNING revoked_at`,
    [code],
  );
  if (!row) return c.json({ error: 'not_found', detail: 'No such code.' }, 404);
  return c.json({ code, display: displayCode(code), revokedAt: row.revoked_at });
});

betaRoutes.get('/ops/feedback', async (c) => {
  const kind = z.enum(['bug', 'idea', 'other']).optional().parse(c.req.query('kind') ?? undefined);
  const limit = z.coerce.number().int().min(1).max(500).default(100).parse(c.req.query('limit') ?? undefined);
  const before = z.coerce.number().int().positive().optional().parse(c.req.query('before') ?? undefined);
  const rows = await query<{
    id: string;
    user_id: string;
    wallet: string | null;
    kind: string;
    text: string;
    screen: string | null;
    app_version: string | null;
    platform: string | null;
    created_at: Date;
  }>(
    `SELECT id, user_id, wallet, kind, text, screen, app_version, platform, created_at FROM feedback
      WHERE ($1::text IS NULL OR kind = $1) AND ($2::bigint IS NULL OR id < $2)
      ORDER BY id DESC LIMIT $3`,
    [kind ?? null, before ?? null, limit],
  );
  const feedback = rows.map((r) => ({
    id: Number(r.id),
    userId: r.user_id,
    wallet: r.wallet,
    kind: r.kind,
    text: r.text,
    screen: r.screen,
    appVersion: r.app_version,
    platform: r.platform,
    createdAt: r.created_at,
  }));
  return c.json({ feedback, next: feedback.length === limit ? feedback[feedback.length - 1]!.id : null });
});
