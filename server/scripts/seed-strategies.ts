/**
 * Seed the Strategy Market with the founder's own strategies, made the way anyone makes one (2026-11-18).
 *
 * Every step goes through the public API of a running server — POST /strategies/compose (Anthropic turns the sentence
 * into rules), POST /strategies/backtest (real candles), POST /strategies/:id/list — so the seeds are real compositions
 * with real backtests and luck scores, and they start with zero forward days like any new listing. Nothing here writes
 * to the database directly, and nothing invents a number.
 *
 * Re-runnable: a seed whose prompt the founder already composed is picked up where it stopped (backtested and listed if
 * it was not), and one already listed is left alone.
 *
 *   cd server && XORR_CHAIN=solana-localnet DOTENV_CONFIG_PATH=/dev/null npx tsx scripts/seed-strategies.ts
 *
 * Environment:
 *   XORR_API              the server (default http://localhost:8732)
 *   XORR_SEED_BEARER      the founder's session token; locally, without it, the developer sign-in for
 *                         XORR_FOUNDER_ADDRESS (default: this deployment's dev-owner public key) — the server must run
 *                         with XORR_DEV_AUTH=1, which is never honoured on mainnet or in production.
 */
export {};

const API = process.env.XORR_API ?? 'http://localhost:8732';

type Price = { kind: 'monthly'; usdc: number } | { kind: 'performance'; pctOfProfit: number };
const SEEDS: { prompt: string; price: Price; about: string }[] = [
  {
    prompt: 'Short SOL perpetuals on Phoenix at 2x on the daily chart when the 10-day EMA crosses below the 30-day EMA. Stop at 8%, take profit at 20%, and close after 30 days. Use 40% of the budget.',
    price: { kind: 'performance', pctOfProfit: 20 },
    about: 'Trend-turn short on SOL perps: rides a fresh downtrend at modest leverage and caps the time it waits.',
  },
  {
    prompt: 'Buy SOL spot on the daily chart when the 14-day RSI drops below 30. Take profit at 12%, stop at 8%, and sell after 15 days if neither hits. Use half the budget.',
    price: { kind: 'monthly', usdc: 5 },
    about: 'Buys SOL when it is oversold and gets out within two weeks.',
  },
  {
    prompt: 'Go long BTC perpetuals on Phoenix at 3x on the 4-hour chart when price closes above its 20-bar high and funding is negative. Trailing stop 4% and a hard stop at 3%. Use 30% of the budget.',
    price: { kind: 'performance', pctOfProfit: 15 },
    about: 'Breakouts in BTC that the crowd is short into, on Phoenix perps.',
  },
  {
    prompt: 'Buy NVDAx on the daily chart when it closes above its 50-day simple moving average and has risen at least 5% over the last 10 days. Trail a 7% stop and exit after 20 days. Use 60% of the budget.',
    price: { kind: 'monthly', usdc: 10 },
    about: 'Momentum in tokenized NVIDIA: joins strength above the 50-day and lets a trailing stop do the selling.',
  },
];

async function bearer(): Promise<string> {
  if (process.env.XORR_SEED_BEARER) return process.env.XORR_SEED_BEARER;
  let address = process.env.XORR_FOUNDER_ADDRESS;
  if (!address) {
    const { devOwnerKeypair } = await import('../src/solana/keys.js');
    address = devOwnerKeypair().publicKey.toBase58();
  }
  console.log(`founder: developer sign-in for ${address}`);
  return `xorr-dev.${address}`;
}

async function call<T>(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as T };
}

function must<T>(r: { status: number; body: T }, what: string): T {
  if (r.status >= 400) throw new Error(`${what} failed (${r.status}): ${JSON.stringify(r.body)}`);
  return r.body;
}

type View = { id: string; title: string; status: string; prompt?: string; backtestCurrent: boolean; luck: Record<string, unknown> | null; backtest: { metrics: Record<string, number>; walkForward: { outOfSample: Record<string, number> }; source: string } | null };

const token = await bearer();
const address = token.startsWith('xorr-dev.') ? token.slice('xorr-dev.'.length) : null;
if (address) must(await call(token, 'POST', '/wallet/connect', { address }), 'connecting the founder wallet');

const mine = must(await call<{ strategies: View[] }>(token, 'GET', '/me/market-strategies'), 'reading the founder strategies').strategies;
const results: unknown[] = [];
for (const seed of SEEDS) {
  let s = mine.find((m) => m.prompt === seed.prompt);
  if (!s) {
    const composed = must(await call<{ strategy: View; summary: string }>(token, 'POST', '/strategies/compose', { prompt: seed.prompt }), 'compose');
    s = composed.strategy;
    console.log(`composed ${s.id}: ${composed.summary}`);
  }
  if (!s.backtestCurrent) {
    const bt = await call<{ strategy: View }>(token, 'POST', '/strategies/backtest', { strategyId: s.id });
    if (bt.status >= 400) {
      console.log(`  ${s.id} not backtested: ${JSON.stringify(bt.body)}`);
      results.push({ id: s.id, prompt: seed.prompt, refused: bt.body });
      continue;
    }
    s = bt.body.strategy;
  }
  if (s.status !== 'listed') {
    s = must(await call<{ strategy: View }>(token, 'POST', `/strategies/${s.id}/list`, { price: seed.price, about: seed.about }), 'list').strategy;
  }
  const m = s.backtest!.metrics;
  results.push({
    id: s.id,
    title: s.title,
    status: s.status,
    source: s.backtest!.source,
    returnPct: m.totalReturnPct,
    sharpe: m.sharpe,
    maxDrawdownPct: m.maxDrawdownPct,
    trades: m.trades,
    winRatePct: m.winRatePct,
    oosReturnPct: s.backtest!.walkForward.outOfSample.totalReturnPct,
    luck: s.luck,
  });
}
console.log(JSON.stringify(results, null, 2));
process.exit(0);
