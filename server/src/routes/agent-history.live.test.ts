/**
 * Agent history (`agents/history.ts`, `routes/agent-history.ts`) against a real Postgres with
 * `20261113T202336-agent-snapshots.sql` applied, and the chain this process serves for the agent wallet read.
 * Nothing is mocked: the record written is the one `/agents/leaderboard` computes from the wallet's rows. Every row this
 * file makes is deleted afterwards.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null XORR_CHAIN=solana-localnet npx vitest run src/routes/agent-history.live.test.ts
 */
import { randomUUID } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { errorResponse } from '../http/errors.js';
import { agentRecords } from '../agents/leaderboard.js';
import { agentSnapshotSweep, snapshotAgents } from '../agents/history.js';
import { agentHistoryRoutes } from './agent-history.js';

const run = randomUUID().slice(0, 8);
const users = { owner: `did:privy:agent-history-${run}`, other: `did:privy:agent-history-other-${run}`, none: `did:privy:agent-history-none-${run}` };
const wallet = { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() };
const otherWallet = { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() };

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as keyof typeof users | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', agentHistoryRoutes);
const get = async (who: keyof typeof users, path: string) => {
  const res = await app.request(path, { headers: { 'x-test-user': who } });
  return { status: res.status, body: (await res.json()) as any };
};

beforeAll(async () => {
  for (const [w, user] of [
    [wallet, users.owner],
    [otherWallet, users.other],
  ] as const) {
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'agent-history-test')`, [
      w.id,
      user,
      w.address,
    ]);
  }
  // Momentum Scout hired on the owner's wallet; the other three are not.
  await query(`INSERT INTO agents (id, wallet_id, persona_id, name, hired) VALUES ($1, $2, 'momentum-scout', 'Momentum Scout', true)`, [
    randomUUID(),
    wallet.id,
  ]);
});

afterAll(async () => {
  await query(`DELETE FROM wallets WHERE id = ANY($1)`, [[wallet.id, otherWallet.id]]);
  await pool.end();
});

describe('snapshots', () => {
  it('records each hired agent exactly as the leaderboard computes it, and skips agents neither hired nor trading', async () => {
    const records = await agentRecords(wallet.id);
    expect(await snapshotAgents(wallet)).toBe(1);
    const rows = await query<{ agent: string; pnl_usd: string; trades: number; win_pct: number; wallet_usdc: string | null }>(
      `SELECT agent, pnl_usd, trades, win_pct, wallet_usdc FROM agent_snapshots WHERE wallet_id = $1`,
      [wallet.id],
    );
    expect(rows.map((r) => r.agent)).toEqual(['momentum-scout']);
    const rec = records.get('momentum-scout')!;
    expect(Number(rows[0]!.pnl_usd)).toBe(rec.pnl30d);
    expect(rows[0]!.trades).toBe(rec.trades);
    expect(rows[0]!.win_pct).toBe(rec.win);
    // A fresh owner has never funded the agent's wallet, so there is no balance to record, not a zero.
    expect(rows[0]!.wallet_usdc).toBeNull();
  }, 30_000);

  it('the sweep leaves a wallet snapshotted in the last 15 minutes alone', async () => {
    const before = await query(`SELECT 1 FROM agent_snapshots WHERE wallet_id = $1`, [wallet.id]);
    await agentSnapshotSweep(50);
    const after = await query(`SELECT 1 FROM agent_snapshots WHERE wallet_id = $1`, [wallet.id]);
    expect(after.length).toBe(before.length);
  }, 60_000);
});

describe('GET /agents/history/:agent', () => {
  it('returns the wallet\'s own points for the agent, oldest first', async () => {
    // An older point, so there is a series to order.
    await query(
      `INSERT INTO agent_snapshots (wallet_id, agent, pnl_usd, trades, win_pct, at) VALUES ($1, 'momentum-scout', 0, 0, 0, now() - interval '2 hours')`,
      [wallet.id],
    );
    const r = await get('owner', '/agents/history/momentum-scout?range=1D');
    expect(r.status).toBe(200);
    expect(r.body.points).toHaveLength(2);
    expect(r.body.points[0].at).toBeLessThan(r.body.points[1].at);
    expect(r.body.everyMs).toBe(15 * 60_000);
  });

  it('never shows another wallet\'s agents, and answers a session with no wallet with nothing', async () => {
    expect((await get('other', '/agents/history/momentum-scout?range=ALL')).body.points).toEqual([]);
    expect((await get('none', '/agents/history/momentum-scout')).body.points).toEqual([]);
  });

  it('refuses an unknown agent and range', async () => {
    expect((await get('owner', '/agents/history/not-an-agent')).status).toBe(404);
    expect((await get('owner', '/agents/history/momentum-scout?range=5Y')).status).toBe(400);
  });
});

describe('GET /agents/sparklines', () => {
  it('gives each recorded agent its week of P&L with the times', async () => {
    const r = await get('owner', '/agents/sparklines');
    expect(r.status).toBe(200);
    const s = r.body.agents['momentum-scout'];
    expect(s.pnlUsd).toHaveLength(2);
    expect(s.at).toHaveLength(2);
    expect(Object.keys(r.body.agents)).toEqual(['momentum-scout']);
    expect((await get('other', '/agents/sparklines')).body.agents).toEqual({});
  });
});
