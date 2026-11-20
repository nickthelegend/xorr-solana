/**
 * The Strategy Market's routes against a real Postgres, real candles and the local Solana validator.
 *
 * LIVE: it writes rows at DATABASE_URL, backtests on Phoenix's real candles and funding, reads Phoenix's live mark, and
 * anchors on the localnet validator with real memo transactions. Nothing is mocked. The session is the one the auth
 * middleware would set (`c.set('user')`), as `routes/crews.live.test.ts` does; every row is deleted afterwards.
 *
 *   cd server && DATABASE_URL=postgres://$(whoami)@localhost:5432/xorr_v2_local XORR_CHAIN=solana-localnet \
 *     XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run src/strategy-market/market.live.test.ts
 *
 * Compose runs against Anthropic only when ANTHROPIC_API_KEY is set; without it the route's "Setup required" answer is
 * what is tested.
 */
import { randomUUID } from 'node:crypto';
import { Keypair, Transaction, TransactionInstruction, sendAndConfirmTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query, tx } from '../db/index.js';
import { authMiddleware } from '../auth/middleware.js';
import { errorResponse } from '../http/errors.js';
import { strategyMarketRoutes } from './routes.js';
import { appendSignal } from './chain.js';
import { deliver, decideSignal } from './delivery.js';
import { MEMO_PROGRAM, anchorStrategy, checkAnchor, memoText } from './anchor.js';
import { connection } from '../solana/connection.js';
import { delegateKeypair, payerKeypair } from '../solana/keys.js';
import { evaluateStrategy } from './forward.js';
import { hireSweep } from './hire.js';
import { strategyById } from './store.js';
import { extra } from '../routes/extra.js';
import { marketFeePct } from './market-fee.js';

// The fee rows record the marketplace share in force when they accrue; this run accrues them at 10%.
process.env.XORR_MARKET_FEE_PCT = '10';

const run = randomUUID().slice(0, 8);
const users = {
  author: `did:privy:sm-test-author-${run}`,
  other: `did:privy:sm-test-other-${run}`,
  sub: `did:privy:sm-test-sub-${run}`,
};
type Who = keyof typeof users | 'public';
const wallets: Record<keyof typeof users, { id: string; address: string }> = {
  author: { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() },
  other: { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() },
  sub: { id: randomUUID(), address: Keypair.generate().publicKey.toBase58() },
};
const agentId = `sm-test-agent-${run}`;

const app = new Hono();
app.use('*', async (c, next) => {
  const who = c.req.header('x-test-user') as Who | undefined;
  if (who && who !== 'public') c.set('user', { userId: users[who] });
  await next();
});
app.onError(errorResponse);
app.route('/', strategyMarketRoutes);

type Reply = { status: number; body: any; text: string };
async function call(who: Who, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': who },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed, text };
}
const get = (who: Who, path: string) => call(who, 'GET', path);
const post = (who: Who, path: string, body: unknown = {}) => call(who, 'POST', path, body);

const perpRules = {
  version: 1,
  instrument: { kind: 'perp', market: 'SOL', venue: 'phoenix' },
  timeframe: '1d',
  entry: { all: [{ type: 'ma_cross', ma: 'ema', fast: 10, slow: 30, direction: 'below' }] },
  side: 'short',
  sizePct: 40,
  leverage: 2,
  exits: { stopPct: 8, takeProfitPct: 20, timeStopBars: 30 },
};
const solRules = {
  version: 1,
  instrument: { kind: 'sol' },
  timeframe: '1d',
  entry: { all: [{ type: 'rsi', period: 14, op: 'below', value: 35 }] },
  side: 'long',
  sizePct: 50,
  exits: { takeProfitPct: 12, stopPct: 9, timeStopBars: 15 },
};

type AnchorRow = { seq: number; signature: string; cluster: string; signer: string; memo: string; head: string; slot: string | null; genesis_hash: string | null };

let perpId = '';
let solId = '';

beforeAll(async () => {
  for (const who of Object.keys(wallets) as (keyof typeof wallets)[]) {
    await query(`INSERT INTO wallets (id, user_id, address, kind, cluster) VALUES ($1,$2,$3,'embedded','sm-test')`, [wallets[who].id, users[who], wallets[who].address]);
  }
  await query(`INSERT INTO agents (id, wallet_id, persona_id, name) VALUES ($1,$2,'momentum-scout','Momentum Scout')`, [agentId, wallets.sub.id]);
});

afterAll(async () => {
  const ids = Object.values(users);
  const strategies = (await query<{ id: string }>(`SELECT id FROM market_strategies WHERE author_user_id = ANY($1)`, [ids])).map((r) => r.id);
  const client = await pool.connect();
  try {
    await client.query(`SET xorr.allow_signal_delete = 'on'`);
    await client.query(`DELETE FROM strategy_signals WHERE strategy_id = ANY($1)`, [strategies]);
    await client.query(`RESET xorr.allow_signal_delete`);
  } finally {
    client.release();
  }
  await query(`DELETE FROM strategy_subscriptions WHERE subscriber_user_id = ANY($1) OR strategy_id = ANY($2)`, [ids, strategies]);
  await query(`DELETE FROM market_strategies WHERE id = ANY($1)`, [strategies]);
  await query(`DELETE FROM strategy_variants WHERE author_user_id = ANY($1)`, [ids]);
  await query(`DELETE FROM proposals WHERE wallet_id = ANY($1)`, [Object.values(wallets).map((w) => w.id)]);
  await query(`DELETE FROM wallets WHERE user_id = ANY($1)`, [ids]);
  await pool.end();
});

describe('who may call what', () => {
  it('every write and every /me read needs a session; the market reads do not', async () => {
    const guarded = new Hono();
    guarded.use('*', authMiddleware);
    guarded.onError(errorResponse);
    guarded.route('/', strategyMarketRoutes);
    for (const [method, path] of [
      ['POST', '/strategies/compose'],
      ['POST', '/strategies/backtest'],
      ['POST', '/strategies/ms_x/list'],
      ['POST', '/strategies/ms_x/unlist'],
      ['POST', '/strategies/ms_x/fork'],
      ['POST', '/market/strategies/ms_x/subscribe'],
      ['DELETE', '/market/strategies/ms_x/subscribe'],
      ['GET', '/me/subscriptions'],
      ['GET', '/me/strategy-earnings'],
      ['GET', '/me/market-strategies'],
      ['POST', '/me/strategy-fees/prepare-settlement'],
      ['PUT', '/agents/x/signal-budget'],
      ['POST', '/market/strategies/ms_x/try'],
      ['GET', '/market/strategies/ms_x/subscribers'],
    ] as const) {
      const res = await guarded.request(path, { method });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    for (const path of ['/market/strategies', '/market/strategies/ms_nope', '/market/strategies/ms_nope/verify']) {
      const res = await guarded.request(path);
      expect([200, 404], path).toContain(res.status);
    }
  });
});

describe('the shared backtest path', () => {
  it("leaves the DCA and grid replay's bodies to it, as the server mounts both", async () => {
    const both = new Hono();
    both.use('*', async (c, next) => {
      c.set('user', { userId: users.author });
      await next();
    });
    both.onError(errorResponse);
    both.route('/', strategyMarketRoutes);
    both.route('/', extra);
    const dca = await both.request('/strategies/backtest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'dca', symbol: 'NOPE', lookback: '90d', params: { usd: 50 } }) });
    expect(dca.status).toBe(404);
    expect(await dca.json()).toMatchObject({ error: 'no_history' });
    const ours = await both.request('/strategies/backtest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ strategyId: 'ms_nope' }) });
    expect(ours.status).toBe(404);
    expect(await ours.json()).toMatchObject({ error: 'not_found', detail: 'No such strategy.' });
  });
});

describe('make', () => {
  it('compose says Setup required without a key, and never pretends', async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const res = await post('author', '/strategies/compose', { prompt: 'Buy SOL when RSI is under thirty, stop at eight percent.' });
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ error: 'no_key', detail: expect.stringContaining('Setup required') });
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });

  it.runIf(Boolean(process.env.ANTHROPIC_API_KEY))('compose turns a sentence into validated rules and trades nothing', async () => {
    const res = await post('author', '/strategies/compose', { prompt: 'Go long NVDAx on the daily chart when price breaks its 20-day high, trail a 7% stop.' });
    expect(res.status, res.text).toBe(201);
    expect(res.body.executed).toBe(false);
    expect(res.body.rules).toMatchObject({ version: 1, instrument: { kind: 'xstock', symbol: 'NVDAx' } });
    expect(res.body.summary).toMatch(/NVDAx/);
    expect(res.body.strategy.status).toBe('draft');
  }, 90_000);

  it('backtests real Phoenix candles with the venue fee and funding, and counts the variant', async () => {
    const res = await post('author', '/strategies/backtest', { rules: perpRules, title: `SOL cross ${run}` });
    expect(res.status, res.text).toBe(200);
    perpId = res.body.strategy.id;
    const b = res.body.backtest;
    expect(b.source).toMatch(/Phoenix perps SOL 1d exchange candles/);
    expect(b.fundingSource).toMatch(/funding/);
    expect(b.costs.feeSource).toMatch(/Phoenix's taker fee/);
    expect(b.metrics.T).toBeGreaterThan(200);
    expect(b.walkForward.variantsSwept).toBe(27);
    expect(b.luck).toMatchObject({ variantsTried: 1, verdict: expect.stringMatching(/robust|fragile|likely luck/) });
    expect(res.body.executed).toBe(false);

    const again = await post('author', '/strategies/backtest', { strategyId: perpId, rules: { ...perpRules, sizePct: 30 } });
    expect(again.status, again.text).toBe(200);
    expect(again.body.luck.variantsTried).toBe(2);
  }, 120_000);

  it('refuses leverage past the venue maximum, read live from Phoenix', async () => {
    const res = await post('author', '/strategies/backtest', { rules: { ...perpRules, leverage: 90, exits: { stopPct: 1 } } });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: 'leverage_over_venue_max' });
  }, 60_000);

  it('backtests SOL on CoinGecko closes', async () => {
    const res = await post('author', '/strategies/backtest', { rules: solRules, title: `SOL dip ${run}` });
    expect(res.status, res.text).toBe(200);
    solId = res.body.strategy.id;
    expect(res.body.backtest.closeOnly).toBe(true);
  }, 120_000);
});

describe('sealed rules', () => {
  it('a draft is its author’s alone', async () => {
    expect((await get('other', `/market/strategies/${perpId}`)).status).toBe(404);
    expect((await get('public', `/market/strategies/${perpId}`)).status).toBe(404);
    const mine = await get('author', `/market/strategies/${perpId}`);
    expect(mine.status).toBe(200);
    expect(mine.body.rules).toMatchObject({ side: 'short' });
  });

  it('lists only with a current backtest, and the listing commits to the rules without them', async () => {
    const res = await post('author', `/strategies/${perpId}/list`, { price: { kind: 'performance', pctOfProfit: 20 }, about: 'Shorts SOL on a trend turn.' });
    expect(res.status, res.text).toBe(200);
    expect(res.body.strategy.status).toBe('listed');
    expect(res.body.strategy.commitment).toMatch(/^[0-9a-f]{64}$/);
    const sol = await post('author', `/strategies/${solId}/list`, { price: { kind: 'monthly', usdc: 5 }, sealed: false });
    expect(sol.status, sol.text).toBe(200);
  });

  it('never returns sealed rules to anyone but the author, on any route', async () => {
    for (const who of ['other', 'sub', 'public'] as const) {
      const d = await get(who, `/market/strategies/${perpId}`);
      expect(d.status).toBe(200);
      for (const k of ['rules', 'summary', 'prompt', 'backtestTrades', 'tunedRules']) expect(d.body, `${who} ${k}`).not.toHaveProperty(k);
      expect(d.text).not.toContain('ma_cross');
      expect(d.text).not.toContain('"salt"');
      expect(d.body.backtest).not.toHaveProperty('sealed');

      const list = await get(who, '/market/strategies?kind=perp&sort=days_live');
      const row = list.body.strategies.find((s: { id: string }) => s.id === perpId);
      expect(row).toBeTruthy();
      expect(row).not.toHaveProperty('rules');
      expect(JSON.stringify(row)).not.toContain('ma_cross');

      const v = await get(who, `/market/strategies/${perpId}/verify`);
      expect(v.status).toBe(200);
      expect(v.text).not.toContain('ma_cross');
    }
    const mine = await get('author', `/market/strategies/${perpId}`);
    expect(mine.body.rules.entry.all[0].type).toBe('ma_cross');
    expect(mine.body.tunedRules).toBeTruthy();
    expect(mine.text).not.toContain('"salt"');
  });

  it("another person's /me/market-strategies never includes the author's", async () => {
    const res = await get('other', '/me/market-strategies');
    expect(res.body.strategies.map((s: { id: string }) => s.id)).not.toContain(perpId);
    const mine = await get('author', '/me/market-strategies');
    expect(mine.body.strategies.map((s: { id: string }) => s.id)).toEqual(expect.arrayContaining([perpId, solId]));
  });

  it('a sealed strategy cannot be forked, backtested, listed or composed on by anyone else', async () => {
    expect((await post('other', `/strategies/${perpId}/fork`)).body).toMatchObject({ error: 'sealed' });
    expect((await post('other', `/strategies/${perpId}/fork`)).status).toBe(403);
    expect((await post('other', '/strategies/compose', { prompt: 'Make it faster please', parentId: perpId })).status).toBe(403);
    expect((await post('other', '/strategies/backtest', { strategyId: perpId })).status).toBe(404);
    expect((await post('other', `/strategies/${perpId}/unlist`)).status).toBe(404);
    expect((await post('other', `/strategies/${perpId}/list`, { price: { kind: 'monthly', usdc: 1 } })).status).toBe(404);
  });

  it('an unsealed listing shows its rules to everyone and can be forked', async () => {
    const d = await get('public', `/market/strategies/${solId}`);
    expect(d.body.rules).toMatchObject({ instrument: { kind: 'sol' } });
    expect(d.body).not.toHaveProperty('prompt');
    const fork = await post('other', `/strategies/${solId}/fork`);
    expect(fork.status).toBe(201);
    expect(fork.body.strategy).toMatchObject({ parentId: solId, status: 'draft' });
    expect(fork.body.strategy.rules).toBeTruthy();
  });

  it("a listing's rules are fixed; a change is a fork", async () => {
    const res = await post('author', '/strategies/backtest', { strategyId: perpId, rules: { ...perpRules, sizePct: 25 } });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'listed_rules_are_fixed' });
    expect((await post('author', `/strategies/${perpId}/fork`)).status).toBe(201);
  });
});

describe('sell', () => {
  it('subscribes another person with a budget and limits, and refuses limits the listing breaks', async () => {
    expect((await post('author', `/market/strategies/${perpId}/subscribe`, { budgetUsdc: 100 })).body).toMatchObject({ error: 'own_strategy' });
    expect((await post('sub', `/market/strategies/${perpId}/subscribe`, { budgetUsdc: 100, limits: { kinds: ['xstock'] } })).body).toMatchObject({ error: 'kind_not_allowed' });
    expect((await post('sub', `/market/strategies/${perpId}/subscribe`, { budgetUsdc: 100, limits: { maxLeverage: 1 } })).body).toMatchObject({ error: 'leverage_over_limit' });
    const res = await post('sub', `/market/strategies/${perpId}/subscribe`, { budgetUsdc: 1000, limits: { maxUsdcPerTrade: 300, maxLeverage: 5 } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.subscription).toMatchObject({ budgetUsdc: 1000, price: { kind: 'performance', pctOfProfit: 20 }, status: 'active' });
    expect((await post('sub', `/market/strategies/${perpId}/subscribe`, { budgetUsdc: 1000 })).status).toBe(409);
    const monthly = await post('sub', `/market/strategies/${solId}/subscribe`, { budgetUsdc: 200, autoExecute: true });
    expect(monthly.status, monthly.text).toBe(201);
  });

  it('a monthly listing accrues its first month on subscribing', async () => {
    const e = await get('sub', '/me/strategy-earnings');
    expect(e.body.asSubscriber.fees).toEqual(expect.arrayContaining([expect.objectContaining({ strategyId: solId, kind: 'monthly', period: 'month:1', usdc: 5, status: 'accrued' })]));
    const creator = await get('author', '/me/strategy-earnings');
    expect(creator.body.asCreator.byStrategy).toEqual(expect.arrayContaining([expect.objectContaining({ strategyId: solId, accruedUsdc: 5 })]));
  });

  it("XORR's marketplace fee is taken from the price: the subscriber pays it, the creator nets the rest", async () => {
    expect(marketFeePct()).toBe(10);
    const d = await get('public', `/market/strategies/${solId}`);
    expect(d.body.marketFeePct).toBe(10);
    const e = await get('sub', '/me/strategy-earnings');
    expect(e.body.marketFeePct).toBe(10);
    const fee = e.body.asSubscriber.fees.find((f: { strategyId: string; period: string }) => f.strategyId === solId && f.period === 'month:1');
    expect(fee).toMatchObject({ usdc: 5, gross: 5, marketFee: 0.5, net: 4.5, marketFeePct: 10 });
    const creator = await get('author', '/me/strategy-earnings');
    const row = creator.body.asCreator.byStrategy.find((r: { strategyId: string }) => r.strategyId === solId);
    expect(row).toMatchObject({ gross: 5, marketFee: 0.5, net: 4.5 });
    expect(creator.body.asCreator.net).toBeCloseTo(creator.body.asCreator.gross - creator.body.asCreator.marketFee, 6);
    // A change of the setting does not rewrite what already accrued.
    process.env.XORR_MARKET_FEE_PCT = '30';
    try {
      const later = await get('sub', '/me/strategy-earnings');
      expect(later.body.marketFeePct).toBe(30);
      expect(later.body.asSubscriber.fees.find((f: { id: string }) => f.id === fee.id)).toMatchObject({ marketFee: 0.5, net: 4.5 });
    } finally {
      process.env.XORR_MARKET_FEE_PCT = '10';
    }
  });

  it('a perp entry signal reaches the subscriber as a proposal with a wallet-signed ticket', async () => {
    const row = (await strategyById(perpId))!;
    const entry = await tx((client) =>
      appendSignal(client, perpId, 'entry', { instrument: 'SOL-PERP', side: 'short', price: 150, priceSource: 'test-signal', sizePct: 40, leverage: 2 }),
    );
    const counts = await deliver(row, entry);
    expect(counts.proposed).toBe(1);
    const p = await query<{ id: string; agent: string; payload: Record<string, unknown> }>(
      `SELECT id, agent, payload FROM proposals WHERE wallet_id = $1 AND payload->>'strategyId' = $2`,
      [wallets.sub.id, perpId],
    );
    expect(p).toHaveLength(1);
    // 40% of 1,000 is 400, capped by the 300-per-trade limit.
    expect(p[0]!.payload).toMatchObject({ source: 'strategy-market', execution: 'wallet', ticket: { kind: 'perps-open', venue: 'phoenix', market: 'SOL', side: 'short', usd: 300, leverage: 2 } });
    const decided = await decideSignal(wallets.sub, p[0]!, 'approve');
    expect(decided).toMatchObject({ status: 'ticket', ticket: { kind: 'perps-open' } });
    // Delivering the same signal twice delivers nothing more.
    expect((await deliver(row, entry)).proposed).toBe(0);
  });

  it('the exit books paper P&L and a performance fee on the new high', async () => {
    const row = (await strategyById(perpId))!;
    const exit = await tx((client) =>
      appendSignal(client, perpId, 'exit', { instrument: 'SOL-PERP', side: 'short', price: 140, priceSource: 'test-signal', exit: 'take_profit', entrySeq: 2, netPct: 10 }),
    );
    await deliver(row, exit);
    const subs = await get('sub', '/me/subscriptions');
    const s = subs.body.subscriptions.find((x: { strategyId: string }) => x.strategyId === perpId);
    // 10% on the 300 delivered: +30; 20% of that is a 6 USDC fee.
    expect(s.paperPnlUsdc).toBeCloseTo(30, 6);
    expect(s.fees.owedUsdc).toBeCloseTo(6, 6);
    expect(s.deliveries[0]).toMatchObject({ seq: exit.seq, outcome: 'proposed', pnlUsdc: 30 });
  });

  it('auto-execution goes through guardAndSpend, and a refusal there becomes a proposal', async () => {
    const row = (await strategyById(solId))!;
    const entry = await tx((client) => appendSignal(client, solId, 'entry', { instrument: 'SOL', side: 'long', price: 140, priceSource: 'test-signal', sizePct: 50, leverage: 1 }));
    await deliver(row, entry);
    const d = await query<{ outcome: string; detail: string }>(
      `SELECT d.outcome, d.detail FROM strategy_deliveries d JOIN strategy_subscriptions s ON s.id = d.subscription_id WHERE s.subscriber_wallet_id = $1 AND d.strategy_id = $2 AND d.seq = $3`,
      [wallets.sub.id, solId, entry.seq],
    );
    expect(d[0]).toMatchObject({ outcome: 'proposed', detail: expect.stringContaining('Not placed automatically') });
  }, 60_000);

  it("a copy down past its stop is refused new entries, and ends at the exit that took it there", async () => {
    const res = await post('other', `/market/strategies/${solId}/subscribe`, { budgetUsdc: 100, limits: { stopLossPct: 5 } });
    expect(res.status, res.text).toBe(201);
    expect(res.body.subscription.limits).toEqual({ stopLossPct: 5 });
    const row = (await strategyById(solId))!;
    const entry = await tx((client) => appendSignal(client, solId, 'entry', { instrument: 'SOL', side: 'long', price: 140, priceSource: 'test-signal', sizePct: 50, leverage: 1 }));
    await deliver(row, entry);
    // 50% of 100 is 50 of margin; -12% on it is -6, which is 6% of the budget, past the 5% stop.
    const exit = await tx((client) => appendSignal(client, solId, 'exit', { instrument: 'SOL', side: 'long', price: 123.2, priceSource: 'test-signal', exit: 'stop', entrySeq: entry.seq, netPct: -12 }));
    await deliver(row, exit);
    const ended = await query<{ status: string; cancel_reason: string; paper_pnl_usdc: string }>(
      `SELECT status, cancel_reason, paper_pnl_usdc FROM strategy_subscriptions WHERE strategy_id = $1 AND subscriber_user_id = $2`,
      [solId, users.other],
    );
    expect(ended[0]).toMatchObject({ status: 'cancelled', cancel_reason: 'stop_loss' });
    expect(Number(ended[0]!.paper_pnl_usdc)).toBeCloseTo(-6, 6);
    const log = await query<{ detail: string }>(`SELECT detail FROM audit_log WHERE wallet_id = $1 AND action LIKE 'Stopped copying%'`, [wallets.other.id]);
    expect(log[0]!.detail).toMatch(/past your 5% stop/);
    // The subscriber without a stop is still copying.
    const still = await query(`SELECT 1 FROM strategy_subscriptions WHERE strategy_id = $1 AND subscriber_user_id = $2 AND status = 'active'`, [solId, users.sub]);
    expect(still).toHaveLength(1);
  }, 60_000);

  it('play with it: the listing replays on your period and amount, and a sealed one keeps its trades untraceable', async () => {
    const author = await post('author', `/market/strategies/${perpId}/try`, { days: 120, startUsdc: 500 });
    expect(author.status, author.text).toBe(200);
    expect(author.body).toMatchObject({ sealed: false, startUsdc: 500, days: 120, executed: false, source: expect.stringMatching(/Phoenix/) });
    expect(author.body.equity[0][1]).toBe(500);
    const other = await post('other', `/market/strategies/${perpId}/try`, { days: 120, startUsdc: 500 });
    expect(other.status, other.text).toBe(200);
    expect(other.body.sealed).toBe(true);
    expect(other.body.metrics.totalReturnPct).toBe(author.body.metrics.totalReturnPct);
    expect(other.body.trades.length).toBe(author.body.trades.length);
    for (const t of other.body.trades) expect(Object.keys(t).sort()).toEqual(['bars', 'exit', 'netPct', 'side']);
    expect(other.text).not.toContain('ma_cross');
    const open = await post('other', `/market/strategies/${solId}/try`, { days: 365, startUsdc: 1000 });
    expect(open.status, open.text).toBe(200);
    expect(open.body.sealed).toBe(false);
    if (open.body.trades.length) expect(open.body.trades[0]).toHaveProperty('entryPrice');
    expect((await post('other', `/market/strategies/${perpId}/try`, { days: 3, startUsdc: 500 })).status).toBe(400);
    // Trying is not a variant: the author's luck count does not move.
    const variants = await query(`SELECT 1 FROM strategy_variants WHERE strategy_id = $1`, [perpId]);
    await post('other', `/market/strategies/${perpId}/try`, { days: 200, startUsdc: 50 });
    expect(await query(`SELECT 1 FROM strategy_variants WHERE strategy_id = $1`, [perpId])).toHaveLength(variants.length);
  }, 120_000);

  it('lists who copies a listing, by short wallet and agent, never by budget', async () => {
    const res = await get('sub', `/market/strategies/${solId}/subscribers`);
    expect(res.status, res.text).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.subscribers[0]).toMatchObject({ wallet: `${wallets.sub.address.slice(0, 4)}…${wallets.sub.address.slice(-4)}`, agent: null, isYou: true });
    expect(res.text).not.toMatch(/budget/i);
    expect((await get('other', `/market/strategies/${solId}/subscribers`)).body.subscribers[0].isYou).toBe(false);
  });

  it('settlement says Setup required while the treasury is unset, and is a wallet-signed transfer BLOCKED by name when it cannot simulate', async () => {
    const e = await get('sub', '/me/strategy-earnings');
    const ids = e.body.asSubscriber.fees.filter((f: { strategyId: string; status: string }) => f.strategyId === solId && f.status === 'accrued').map((f: { id: string }) => f.id);
    const saved = process.env.XORR_TREASURY_ADDRESS;
    delete process.env.XORR_TREASURY_ADDRESS;
    try {
      expect((await get('sub', '/me/strategy-earnings')).body.treasuryConfigured).toBe(false);
      const none = await post('sub', '/me/strategy-fees/prepare-settlement', { feeIds: ids });
      expect(none.status, none.text).toBe(503);
      expect(none.body).toMatchObject({ error: 'setup_required', detail: expect.stringMatching(/^Setup required: XORR_TREASURY_ADDRESS/) });
      const confirm = await post('sub', '/me/strategy-fees/confirm-settlement', { feeIds: ids, signature: bs58.encode(Keypair.generate().secretKey) });
      expect(confirm.status).toBe(503);

      process.env.XORR_TREASURY_ADDRESS = Keypair.generate().publicKey.toBase58();
      expect((await get('sub', '/me/strategy-earnings')).body.treasuryConfigured).toBe(true);
      const res = await post('sub', '/me/strategy-fees/prepare-settlement', { feeIds: ids });
      expect(res.status, res.text).toBe(409);
      expect(res.body).toMatchObject({ error: 'settlement_blocked', detail: expect.stringContaining('BLOCKED') });
      expect((await post('other', '/me/strategy-fees/prepare-settlement', { feeIds: ids })).status).toBe(409);
    } finally {
      if (saved === undefined) delete process.env.XORR_TREASURY_ADDRESS;
      else process.env.XORR_TREASURY_ADDRESS = saved;
    }
  }, 60_000);
});

describe('prove', () => {
  it('the runner reads the live Phoenix mark and starts the record at the next bar', async () => {
    const row = (await strategyById(perpId))!;
    const written = await evaluateStrategy(row);
    expect(written).toEqual([]);
    const after = (await strategyById(perpId))!;
    expect(after.forward_state.lastPrice).toBeGreaterThan(0);
    expect(after.forward_state.lastPriceSource).toBe('phoenix:SOL');
    expect(after.forward_state.lastBarT).toBeGreaterThan(Date.now() - 2 * 86_400_000);
  }, 60_000);

  it('anchors the head on the local validator and the verifier reads it back', async () => {
    const out = await anchorStrategy(perpId);
    expect(out.anchored, JSON.stringify(out)).toBe(true);
    expect((await anchorStrategy(perpId)).anchored).toBe(false);
    const v = await get('public', `/market/strategies/${perpId}/verify`);
    expect(v.body.ok, v.text).toBe(true);
    expect(v.body.chain).toMatchObject({ ok: true, length: 3 });
    expect(v.body.anchorState).toBe('verified');
    expect(v.body.anchors[0]).toMatchObject({ seq: 3, ok: true, status: 'match', cluster: 'solana-localnet' });
    const a = (await query<AnchorRow>(`SELECT * FROM strategy_anchors WHERE strategy_id = $1`, [perpId]))[0]!;
    // Stored only after the verifier's own read found it: the slot is the read-back's, the genesis the cluster's.
    expect(a.signature).toBe(out.anchored && out.signature);
    expect(Number(a.slot)).toBe(out.anchored && out.slot);
    expect(a.genesis_hash).toBe(await connection.getGenesisHash());
    expect((await connection.getTransaction(a.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }))?.slot).toBe(Number(a.slot));
    const wrong = await checkAnchor(a, perpId, 'f'.repeat(64));
    expect(wrong).toMatchObject({ ok: false, status: 'mismatch' });
    expect(wrong.detail).toMatch(/memo on chain/);
  }, 90_000);

  it('an anchor this cluster cannot find is named for why, never called a mismatch', async () => {
    const real = (await query<AnchorRow>(`SELECT * FROM strategy_anchors WHERE strategy_id = $1 ORDER BY id DESC LIMIT 1`, [perpId]))[0]!;
    const never = bs58.encode(Keypair.generate().secretKey); // 64 bytes, the shape of a signature no cluster has
    const slotNow = await connection.getSlot('confirmed');
    const genesis = await connection.getGenesisHash();
    const phantom = { ...real, signature: never };

    const reset = await checkAnchor({ ...phantom, genesis_hash: bs58.encode(Keypair.generate().publicKey.toBytes()) }, perpId, real.head);
    expect(reset).toMatchObject({ ok: false, status: 'not_found', why: 'reset' });
    expect(reset.detail).toMatch(/^Not found on solana-localnet \(.+\): this chain was reset since the anchor was written/);

    const ahead = await checkAnchor({ ...phantom, genesis_hash: null, slot: slotNow + 1_000_000 }, perpId, real.head);
    expect(ahead).toMatchObject({ status: 'not_found', why: 'reset' });
    expect(ahead.detail).toMatch(/reset since the anchor was written .*only at slot/);

    const nowhere = await checkAnchor({ ...phantom, genesis_hash: genesis, slot: slotNow }, perpId, real.head);
    expect(nowhere).toMatchObject({ status: 'not_found', why: 'unknown' });
    expect(nowhere.detail).toMatch(/Not found on solana-localnet .*reset since the anchor was written, or the anchor was sent to another cluster/);

    // solana-test-validator keeps only --limit-ledger-size shreds, so a long-running one forgets its oldest slots.
    const firstKept = await connection.getFirstAvailableBlock();
    const old = await checkAnchor({ ...phantom, genesis_hash: genesis, slot: Math.max(0, firstKept - 1) }, perpId, real.head);
    if (firstKept > 0) {
      expect(old).toMatchObject({ status: 'not_found', why: 'pruned' });
      expect(old.detail).toMatch(new RegExp(`not reset, but this validator no longer keeps slot ${firstKept - 1} \\(its history now starts at slot ${firstKept}\\)`));
    } else {
      expect(old).toMatchObject({ status: 'not_found', why: 'unknown' });
    }
    for (const c of [reset, ahead, nowhere, old]) expect(c.detail).not.toMatch(/does not match|memo on chain/);
  }, 60_000);

  it('verify says a reset chain was reset, and the head is anchored again', async () => {
    const real = (await query<AnchorRow>(`SELECT * FROM strategy_anchors WHERE strategy_id = $1 ORDER BY id DESC LIMIT 1`, [perpId]))[0]!;
    // The state a `--reset` leaves behind: the row is here, the cluster (new genesis) has never seen its signature.
    await query(`DELETE FROM strategy_anchors WHERE strategy_id = $1`, [perpId]);
    await query(
      `INSERT INTO strategy_anchors (strategy_id, seq, head, memo, signature, cluster, signer, slot, genesis_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [perpId, real.seq, real.head, real.memo, bs58.encode(Keypair.generate().secretKey), real.cluster, real.signer, real.slot, bs58.encode(Keypair.generate().publicKey.toBytes())],
    );
    const before = await get('public', `/market/strategies/${perpId}/verify`);
    expect(before.body.ok).toBe(false);
    expect(before.body.anchorState).toBe('unfindable');
    expect(before.body.cluster.key).toBe('solana-localnet');
    expect(before.body.anchors[0]).toMatchObject({ seq: 3, status: 'not_found', why: 'reset' });
    expect(before.body.verdict).toMatch(/hash correctly from genesis, but no anchor can be read back\. Not found on solana-localnet .*this chain was reset since the anchor was written/);
    expect(before.body.verdict).not.toMatch(/does not match/);

    const again = await anchorStrategy(perpId);
    expect(again, JSON.stringify(again)).toMatchObject({ anchored: true, reanchored: true, seq: 3 });
    expect((await anchorStrategy(perpId)).anchored).toBe(false);
    const after = await get('public', `/market/strategies/${perpId}/verify`);
    expect(after.body.ok, after.text).toBe(true);
    expect(after.body.anchorState).toBe('verified');
    expect(after.body.anchors.map((x: { status: string }) => x.status)).toEqual(['match', 'not_found']);
    expect(after.body.verdict).toMatch(/matches its Solana anchor at signal 3\.$/);
  }, 90_000);

  it('a found anchor that disagrees is evidence: verify says so and the sweep never anchors over it', async () => {
    const head = (await query<{ seq: number; hash: string }>(`SELECT seq, hash FROM strategy_signals WHERE strategy_id = $1 ORDER BY seq DESC LIMIT 1`, [solId]))[0]!;
    // A real memo transaction on the validator naming a different head at this seq.
    const payer = payerKeypair();
    const signer = delegateKeypair();
    const memo = memoText(solId, head.seq, 'f'.repeat(64));
    const t = new Transaction().add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, 'utf8') }));
    t.feePayer = payer.publicKey;
    const sig = await sendAndConfirmTransaction(connection, t, [payer, signer], { commitment: 'confirmed' });
    await query(
      `INSERT INTO strategy_anchors (strategy_id, seq, head, memo, signature, cluster, signer, slot, genesis_hash) VALUES ($1,$2,$3,$4,$5,'solana-localnet',$6,NULL,$7)`,
      [solId, head.seq, 'f'.repeat(64), memo, sig, signer.publicKey.toBase58(), await connection.getGenesisHash()],
    );
    try {
      const v = await get('public', `/market/strategies/${solId}/verify`);
      expect(v.body.ok).toBe(false);
      expect(v.body.anchorState).toBe('mismatch');
      expect(v.body.verdict).toMatch(/does not match the chain held here: signal \d+\. The memo on chain is/);
      const out = await anchorStrategy(solId);
      expect(out).toMatchObject({ anchored: false, reason: 'mismatch' });
      expect((await query(`SELECT 1 FROM strategy_anchors WHERE strategy_id = $1`, [solId])).length).toBe(1);
    } finally {
      await query(`DELETE FROM strategy_anchors WHERE strategy_id = $1`, [solId]);
    }
  }, 90_000);

  it('the record cannot be edited', async () => {
    await expect(query(`UPDATE strategy_signals SET body = body || '{"price":1}'::jsonb WHERE strategy_id = $1`, [perpId])).rejects.toThrow(/append-only/);
    await expect(query(`DELETE FROM strategy_signals WHERE strategy_id = $1`, [perpId])).rejects.toThrow(/append-only/);
  });
});

describe('hire', () => {
  it("an agent's signal budget subscribes it to qualifying listings and logs it", async () => {
    const res = await call('sub', 'PUT', `/agents/${agentId}/signal-budget`, {
      monthlyUsdc: 0,
      perStrategyUsdc: 50,
      maxSubscriptions: 5,
      criteria: { minDeflatedSharpe: 0, maxDrawdown: 100, kinds: ['perp'] },
    });
    expect(res.status, res.text).toBe(200);
    const subs = await query<{ strategy_id: string; budget_usdc: string }>(`SELECT strategy_id, budget_usdc FROM strategy_subscriptions WHERE agent_id = $1 AND status = 'active'`, [agentId]);
    // The performance-fee perp listing costs nothing up front, so a zero monthly budget can still hire it.
    expect(subs.map((s) => s.strategy_id)).toContain(perpId);
    const log = await query<{ action: string }>(`SELECT action FROM audit_log WHERE wallet_id = $1 AND agent = 'Momentum Scout' AND action LIKE 'Subscribed to%'`, [wallets.sub.id]);
    expect(log.length).toBeGreaterThan(0);
    const budget = await get('sub', `/agents/${agentId}/signal-budget`);
    expect(budget.body.subscriptions.length).toBe(subs.length);
    expect((await call('other', 'PUT', `/agents/${agentId}/signal-budget`, { monthlyUsdc: 1, perStrategyUsdc: 1 })).status).toBe(404);
  }, 60_000);

  it('drops a listing once it breaks the criteria', async () => {
    await query(`UPDATE agent_signal_budgets SET criteria = criteria || '{"minDeflatedSharpe": 1}'::jsonb WHERE agent_id = $1`, [agentId]);
    await hireSweep(true, agentId);
    const left = await query(`SELECT 1 FROM strategy_subscriptions WHERE agent_id = $1 AND status = 'active' AND strategy_id = $2`, [agentId, perpId]);
    expect(left).toHaveLength(0);
    const log = await query<{ detail: string }>(`SELECT detail FROM audit_log WHERE wallet_id = $1 AND action LIKE 'Unsubscribed from%' ORDER BY seq DESC LIMIT 1`, [wallets.sub.id]);
    expect(log[0]!.detail).toMatch(/deflated Sharpe/);
  }, 60_000);
});

describe('unsubscribe and unlist', () => {
  it('a subscriber leaves, once', async () => {
    expect((await call('sub', 'DELETE', `/market/strategies/${perpId}/subscribe`)).status).toBe(200);
    expect((await call('sub', 'DELETE', `/market/strategies/${perpId}/subscribe`)).status).toBe(404);
  });

  it('unlisting ends the forward record with a signal and ends every subscription', async () => {
    const res = await post('author', `/strategies/${solId}/unlist`);
    expect(res.status, res.text).toBe(200);
    expect(res.body.strategy.status).toBe('unlisted');
    expect(res.body.subscriptionsEnded).toBe(1);
    const d = await get('public', `/market/strategies/${solId}`);
    expect(d.body.signals.at(-1).kind).toBe('unlisted');
    expect((await post('sub', `/market/strategies/${solId}/subscribe`, { budgetUsdc: 10 })).status).toBe(409);
  }, 60_000);
});
