/**
 * The closed beta's rows: minting codes, redeeming one, and topping up a member's personal codes.
 *
 * Shared by the routes and by `scripts/beta-codes.ts`, so a code minted from the command line is made by exactly the
 * code that mints one over HTTP.
 */
import type pg from 'pg';
import { pool } from '../db/index.js';
import { newCode } from './codes.js';

type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

/** Who minted a code that no member made. */
export const OPERATOR = 'operator';

/** How many personal invite codes each member gets to share. `XORR_BETA_INVITES_PER_MEMBER`, default 3. */
export function invitesPerMember(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.XORR_BETA_INVITES_PER_MEMBER ?? 3);
  return Number.isInteger(n) && n >= 0 && n <= 50 ? n : 3;
}

/** Is the gate on? Read per request, so turning it on or off is an env change and a restart, nothing more. */
export function betaGateOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.XORR_BETA_GATE === '1';
}

export type MintOptions = {
  count: number;
  label: string;
  maxUses: number;
  expiresAt: Date | null;
  createdBy: string;
};

/**
 * Mint `count` new codes and return them.
 *
 * A collision with an existing code is skipped by the database rather than checked first, and the shortfall is minted
 * again, so two mints running at once cannot hand out the same code.
 */
export async function mintCodes(db: Queryable, o: MintOptions): Promise<string[]> {
  const out: string[] = [];
  for (let attempt = 0; out.length < o.count; attempt++) {
    if (attempt > 5) throw new Error(`Could only mint ${out.length} of ${o.count} codes.`);
    const batch = Array.from({ length: o.count - out.length }, newCode);
    const { rows } = await db.query<{ code: string }>(
      `INSERT INTO beta_invites (code, created_by, label, max_uses, expires_at)
       SELECT unnest($1::text[]), $2, $3, $4, $5
       ON CONFLICT (code) DO NOTHING
       RETURNING code`,
      [batch, o.createdBy, o.label, o.maxUses, o.expiresAt],
    );
    out.push(...rows.map((r) => r.code));
  }
  return out;
}

/**
 * Give a member their personal codes, up to the per-member number, and never more.
 *
 * Counts every code they were ever given, used ones included: sharing all three does not earn three more. Locks the
 * member row first, so two screens asking at once mint once.
 */
export async function topUpPersonalCodes(client: pg.PoolClient, userId: string): Promise<void> {
  const want = invitesPerMember();
  const locked = await client.query(`SELECT 1 FROM beta_members WHERE user_id = $1 FOR UPDATE`, [userId]);
  if (locked.rowCount === 0 || want === 0) return;
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM beta_invites WHERE created_by = $1`,
    [userId],
  );
  const missing = want - (rows[0]?.n ?? 0);
  if (missing <= 0) return;
  await mintCodes(client, { count: missing, label: 'member invite', maxUses: 1, expiresAt: null, createdBy: userId });
}

export type RedeemOutcome =
  | { ok: true; joined: boolean; joinedAt: Date }
  | { ok: false; reason: 'invalid_code' | 'code_used_up' | 'code_expired' | 'code_revoked' };

/**
 * Join the beta with a code, once.
 *
 * Race-safe in both directions, under Postgres' default READ COMMITTED:
 *   - Two people, one single-use code: the conditional UPDATE takes the row lock, and the second one re-checks
 *     `uses < max_uses` after the first commits, matches nothing, and is told the code is used up.
 *   - One person, two taps: the member insert conflicts on the primary key, the second waits for the first and then
 *     does nothing, and the code is not spent twice — it is answered as already joined.
 * A failure after the member row is written rolls the whole thing back, so nobody is a member on a code that was not
 * spent.
 */
export async function redeem(userId: string, wallet: string | null, code: string): Promise<RedeemOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query<{ joined_at: Date }>(
      `INSERT INTO beta_members (user_id, wallet, code)
       SELECT $1, $2, code FROM beta_invites WHERE code = $3
       ON CONFLICT (user_id) DO NOTHING
       RETURNING joined_at`,
      [userId, wallet, code],
    );
    if (inserted.rowCount === 0) {
      await client.query('ROLLBACK');
      // Either already a member (idempotent), or the code does not exist at all.
      const member = await client.query<{ joined_at: Date }>(`SELECT joined_at FROM beta_members WHERE user_id = $1`, [
        userId,
      ]);
      const row = member.rows[0];
      return row ? { ok: true, joined: false, joinedAt: row.joined_at } : { ok: false, reason: 'invalid_code' };
    }
    const spent = await client.query(
      `UPDATE beta_invites SET uses = uses + 1
        WHERE code = $1 AND revoked_at IS NULL AND uses < max_uses AND (expires_at IS NULL OR expires_at > now())`,
      [code],
    );
    if (spent.rowCount === 0) {
      await client.query('ROLLBACK');
      const { rows } = await client.query<{ uses: number; max_uses: number; expired: boolean; revoked: boolean }>(
        `SELECT uses, max_uses, (expires_at IS NOT NULL AND expires_at <= now()) AS expired,
                revoked_at IS NOT NULL AS revoked
           FROM beta_invites WHERE code = $1`,
        [code],
      );
      const c = rows[0];
      const reason = !c ? 'invalid_code' : c.revoked ? 'code_revoked' : c.expired ? 'code_expired' : 'code_used_up';
      return { ok: false, reason };
    }
    await topUpPersonalCodes(client, userId);
    await client.query('COMMIT');
    return { ok: true, joined: true, joinedAt: inserted.rows[0]!.joined_at };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
