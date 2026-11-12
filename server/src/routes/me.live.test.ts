/**
 * Trade history, the watchlist and the Home checklist's counts, against a real Postgres with
 * `20261113T120000-trade-fills-and-watchlist.sql` applied.
 *
 * LIVE because it writes to the database at DATABASE_URL. Nothing is mocked: a fill is booked by the same `recordFill`
 * that `POST /trade/send` calls once the chain confirms an order (without an RPC, so the executed figures are written
 * by `applyExecuted` from a confirmed transaction's balance changes), and every read goes through the routes as the
 * server mounts them, with the session the auth middleware would set. Every row this file makes is deleted afterwards.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_TEST_NO_ENV_FILE=1 \
 *     DOTENV_CONFIG_PATH=/dev/null npx vitest run src/routes/me.live.test.ts
 */
import { randomBytes, randomUUID } from 'node:crypto';
import bs58 from 'bs58';
import { Keypair } from '@solana/web3.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { applyExecuted, executed, recordFill, USDC, type FillOrder } from '../trade/fills.js';
import { meRoutes, MAX_WATCHLIST } from './me.js';

const run = randomUUID().slice(0, 8);
const users = {
  alice: `did:privy:me-test-alice-${run}`,
  bob: `did:privy:me-test-bob-${run}`,
  nowallet: `did:privy:me-test-nowallet-${run}`,
};
type Who = keyof typeof users;
const wallets = {
  alice: { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() },
  bob: { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() },
};

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who) c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', meRoutes);

async function call(who: Who, method: string, path: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': who },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

const sig = () => bs58.encode(randomBytes(64));
const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const fee = { label: 'XORR fee' as const, bps: 50, display: '0.5%', amount: null, mint: null, reason: 'applied' as const };
const signatures: string[] = [];

beforeAll(async () => {
  for (const who of ['alice', 'bob'] as const) {
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1, $2, $3, 'embedded', 'me-test')`, [
      wallets[who].id,
      users[who],
      wallets[who].address,
    ]);
  }
});

afterAll(async () => {
  await query(`DELETE FROM trade_fills WHERE signature = ANY($1)`, [signatures]);
  await query(`DELETE FROM watchlist_items WHERE user_id = ANY($1)`, [Object.values(users)]);
  await query(`DELETE FROM devices WHERE wallet_id = ANY($1)`, [[wallets.alice.id, wallets.bob.id]]);
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [Object.values(users)]);
  await pool.end();
});

describe('a session', () => {
  it('is required on every path — the real auth middleware answers 401 without a token', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.route('/', meRoutes);
    for (const [method, path] of [
      ['GET', '/trade/fills'],
      ['GET', '/trade/fills.csv'],
      ['GET', `/trade/fills/${sig()}`],
      ['GET', '/me/checklist'],
      ['GET', '/watchlist/items'],
      ['PUT', '/watchlist/items'],
    ]) {
      const res = await guarded.request(path!, { method });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('trade history', () => {
  const buy: FillOrder = {
    kind: 'stocks',
    market: 'NVDAx',
    venue: 'jupiter',
    side: 'buy',
    amount: '25',
    amountUnit: 'USDC',
    mint: NVDAX,
  };
  let first = '';
  let second = '';

  it('starts empty for a wallet that has traded nothing', async () => {
    const res = await call('alice', 'GET', '/trade/fills');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ fills: [] });
  });

  it('books a confirmed order once, newest first, with the fee it carried and a Solscan link built from its signature', async () => {
    first = sig();
    second = sig();
    signatures.push(first, second);
    await recordFill(wallets.alice.address, buy, { signature: first, slot: 1000, landedAt: '2026-11-13T10:00:00.000Z', fee });
    await recordFill(wallets.alice.address, { ...buy, side: 'sell', amount: '0.1', amountUnit: 'NVDAx' }, {
      signature: second,
      slot: 1001,
      landedAt: '2026-11-13T11:00:00.000Z',
      fee: { ...fee, reason: 'referral_unset', bps: 0 },
    });
    // A retried send books nothing twice.
    await recordFill(wallets.alice.address, buy, { signature: first, slot: 1000, landedAt: '2026-11-13T10:00:00.000Z', fee });
    const res = await call('alice', 'GET', '/trade/fills');
    expect(res.body.fills.map((f: { signature: string }) => f.signature)).toEqual([second, first]);
    const [sell, bought] = res.body.fills;
    expect(bought).toMatchObject({
      kind: 'stocks',
      market: 'NVDAx',
      venue: 'jupiter',
      side: 'buy',
      amount: '25',
      amountUnit: 'USDC',
      xorrFee: { bps: 50, display: '0.5%' },
      price: null,
      networkFeeSol: null,
      slot: 1000,
      landedAt: '2026-11-13T10:00:00.000Z',
      solscan: `https://solscan.io/tx/${first}`,
    });
    // A fee that was not applied is not shown as one.
    expect(sell.xorrFee).toBeNull();
  });

  it('carries the executed price and network fee once the confirmed transaction is read', async () => {
    const owner = wallets.alice.address;
    // 25 USDC out, 0.137 NVDAx in, a 5,000-lamport fee: the balance changes a confirmed Jupiter swap reports.
    const meta = {
      fee: 5_000,
      preBalances: [10_000_000, 0],
      postBalances: [9_995_000, 0],
      preTokenBalances: [
        { accountIndex: 2, mint: USDC, owner, uiTokenAmount: { amount: '100000000', decimals: 6 } },
      ],
      postTokenBalances: [
        { accountIndex: 2, mint: USDC, owner, uiTokenAmount: { amount: '75000000', decimals: 6 } },
        { accountIndex: 3, mint: NVDAX, owner, uiTokenAmount: { amount: '13700000', decimals: 8 } },
      ],
    };
    await applyExecuted(first, executed(buy, meta, owner));
    const res = await call('alice', 'GET', `/trade/fills/${first}`);
    expect(res.status).toBe(200);
    expect(res.body.units).toBeCloseTo(0.137, 9);
    expect(res.body.notional).toBe(25);
    expect(res.body.notionalUnit).toBe('USD');
    expect(res.body.price).toBeCloseTo(25 / 0.137, 6);
    expect(res.body.priceUnit).toBe('USD');
    expect(res.body.networkFeeSol).toBe(0.000005);
  });

  it('exports the history as CSV, one row per fill with its Solscan link', async () => {
    const res = await app.request('/trade/fills.csv', { headers: { 'x-test-user': 'alice' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    const lines = (await res.text()).trim().split('\n');
    expect(lines[0]).toMatch(/^landed_at,kind,market,venue,side/);
    expect(lines).toHaveLength(3);
    expect(lines.find((l) => l.includes(first))).toContain(`https://solscan.io/tx/${first}`);
  });

  it('pages back by landing time', async () => {
    const res = await call('alice', 'GET', `/trade/fills?before=2026-11-13T10:30:00.000Z`);
    expect(res.body.fills.map((f: { signature: string }) => f.signature)).toEqual([first]);
    expect((await call('alice', 'GET', '/trade/fills?limit=1')).body.fills).toHaveLength(1);
    expect((await call('alice', 'GET', '/trade/fills?limit=0')).status).toBe(400);
  });

  it('is the caller’s own: another wallet’s receipt is not found, and its list is empty', async () => {
    expect((await call('bob', 'GET', `/trade/fills/${first}`)).status).toBe(404);
    expect((await call('bob', 'GET', '/trade/fills')).body.fills).toEqual([]);
    expect((await call('alice', 'GET', '/trade/fills/not-a-signature')).status).toBe(400);
  });

  it('needs a wallet on the account', async () => {
    const res = await call('nowallet', 'GET', '/trade/fills');
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'no_wallet' });
  });
});

describe('the Home checklist', () => {
  it('counts what each step completes from', async () => {
    const before = await call('bob', 'GET', '/me/checklist');
    expect(before.status).toBe(200);
    expect(before.body).toEqual({ hasWallet: true, trades: 0, copies: 0, crews: 0, devices: 0, alerts: 0 });
    await query(`INSERT INTO devices (token, wallet_id, platform) VALUES ($1, $2, 'ios')`, [
      `ExponentPushToken[me-test-${run}]`,
      wallets.bob.id,
    ]);
    const after = await call('bob', 'GET', '/me/checklist');
    expect(after.body.devices).toBe(1);
    expect((await call('alice', 'GET', '/me/checklist')).body.trades).toBe(2);
  });

  it('says so when the account has no wallet yet, instead of failing', async () => {
    const res = await call('nowallet', 'GET', '/me/checklist');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ hasWallet: false, trades: 0, devices: 0 });
  });
});

describe('the watchlist', () => {
  const sol = { kind: 'perps', market: 'SOL-PERP', venue: 'drift', name: 'SOL-PERP' };
  const nvda = { kind: 'stocks', market: 'NVDAx', venue: 'jupiter', name: 'NVIDIA' };
  const meme = { kind: 'memes', market: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', venue: 'jupiter', name: 'BONK' };

  it('saves the whole list in order, keeps the first copy of a market, and reads it back', async () => {
    const res = await call('alice', 'PUT', '/watchlist/items', { items: [nvda, sol, meme, { ...nvda, name: 'again' }] });
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([nvda, sol, meme]);
    expect((await call('alice', 'GET', '/watchlist/items')).body.items).toEqual([nvda, sol, meme]);
  });

  it('reorders by saving the new order', async () => {
    await call('alice', 'PUT', '/watchlist/items', { items: [meme, nvda, sol] });
    expect((await call('alice', 'GET', '/watchlist/items')).body.items).toEqual([meme, nvda, sol]);
  });

  it('is per person', async () => {
    expect((await call('bob', 'GET', '/watchlist/items')).body.items).toEqual([]);
  });

  it(`refuses a market kind it cannot price, an unknown field, and more than ${MAX_WATCHLIST} markets, and keeps the old list`, async () => {
    expect((await call('alice', 'PUT', '/watchlist/items', { items: [{ ...sol, kind: 'predict' }] })).status).toBe(400);
    expect((await call('alice', 'PUT', '/watchlist/items', { items: [{ ...sol, extra: 1 }] })).status).toBe(400);
    const many = Array.from({ length: MAX_WATCHLIST + 1 }, (_, i) => ({ ...nvda, market: `M${i}` }));
    expect((await call('alice', 'PUT', '/watchlist/items', { items: many })).status).toBe(400);
    expect((await call('alice', 'GET', '/watchlist/items')).body.items).toEqual([meme, nvda, sol]);
  });

  it('saves two lists sent at once (two devices, or two quick taps) one after the other, never as a failure', async () => {
    // Each save deletes the list and inserts the new one. Two at once, unserialised, both insert the same markets and
    // the second hits the primary key: a 500 for a tap on the arrange button.
    for (let round = 0; round < 5; round++) {
      const saves = await Promise.all([
        call('alice', 'PUT', '/watchlist/items', { items: [nvda, sol, meme] }),
        call('alice', 'PUT', '/watchlist/items', { items: [sol, nvda, meme] }),
        call('alice', 'PUT', '/watchlist/items', { items: [meme, sol, nvda] }),
      ]);
      expect(saves.map((s) => s.status)).toEqual([200, 200, 200]);
      const items = (await call('alice', 'GET', '/watchlist/items')).body.items;
      expect(items).toHaveLength(3);
    }
  });

  it('empties when an empty list is saved', async () => {
    expect((await call('alice', 'PUT', '/watchlist/items', { items: [] })).body.items).toEqual([]);
  });
});
