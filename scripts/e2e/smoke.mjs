#!/usr/bin/env node
/**
 * End-to-end smoke test of a running XORR server, over HTTP only (2026-11-19).
 *
 * It signs in as two fresh developer identities (`xorr-dev.<address>`, server/src/auth/devSession.ts) and walks the
 * product: probes, sign-in, the market lists, perps and stock quotes, predict lists, memes, a strategy made, backtested,
 * listed and verified through the Strategy Market, a crew with a call delivered to another member through a held read,
 * people, the agent's voice, and on a local chain the test-money faucet, a real SPL delegation signed by the user's key,
 * the daily cap, the kill switch and the revoke. Nothing is mocked: every row is an HTTP answer from the server, and
 * every chain step is confirmed on the validator directly.
 *
 *   node scripts/e2e/smoke.mjs                                  # against the Docker stack on :8742 and the Mac validator
 *   node scripts/e2e/smoke.mjs --api http://127.0.0.1:8732      # any server
 *   node scripts/e2e/smoke.mjs --skip-llm --skip-chain --json /tmp/smoke.json
 *
 * Options (or environment):
 *   --api <url>      XORR_API        the server (default http://127.0.0.1:8742, the Docker stack)
 *   --rpc <url>      XORR_SMOKE_RPC  the chain the server is on, as reachable from here (default http://127.0.0.1:8899).
 *                                    Chain steps refuse to run unless its genesis is NOT Solana mainnet's.
 *   --skip-llm                       skip the two steps that call Anthropic (compose, /bot/say)
 *   --skip-chain                     skip the steps that sign and send local-chain transactions
 *   --json <path>                    also write the results as JSON
 *   --sections a,b                   run only these sections (probes, sign-in, markets, strategy market, crews, people,
 *                                    agent, money): CI runs `probes,sign-in,crews,people`, which need only the server
 *                                    and its Postgres
 *
 * Exit code 1 when any step FAILs. BLOCKED means the server answered "Setup required" (a key it does not have) and is
 * not counted as a pass. SKIP means the step was switched off or cannot apply on this chain, with the reason.
 *
 * Needs the server's dependencies installed (`cd server && npm ci`): the chain steps use its @solana/web3.js and
 * @solana/spl-token to build and sign the user's own transactions, as the app does (src/wallet/solanaGrant.ts).
 */
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireServer = createRequire(path.join(here, '../../server/package.json'));
const web3 = requireServer('@solana/web3.js');
const spl = requireServer('@solana/spl-token');

// ------------------------------------------------------------------------------------------------------------ options

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(`--${k}`);
const opt = (k, envName, d) => {
  const i = argv.indexOf(`--${k}`);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  return process.env[envName] ?? d;
};
const API = opt('api', 'XORR_API', 'http://127.0.0.1:8742').replace(/\/$/, '');
const RPC = opt('rpc', 'XORR_SMOKE_RPC', 'http://127.0.0.1:8899');
const SKIP_LLM = flag('skip-llm');
const SKIP_CHAIN = flag('skip-chain');
const JSON_OUT = opt('json', 'XORR_SMOKE_JSON', undefined);
const SECTIONS = opt('sections', 'XORR_SMOKE_SECTIONS', '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
const RUN = randomBytes(3).toString('hex');
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

// ------------------------------------------------------------------------------------------------------------ harness

/** @type {{section: string, step: string, result: 'PASS'|'FAIL'|'BLOCKED'|'SKIP', http: string, ms: number, note: string}[]} */
const rows = [];
let section = '';

class Blocked extends Error {}
class Skip extends Error {}

/** One step: `fn` returns a short note on success and throws on failure. */
async function step(name, fn) {
  if (SECTIONS.length && !SECTIONS.some((x) => section.startsWith(x))) return;
  const t0 = performance.now();
  const ctx = { http: '' };
  try {
    const note = (await fn(ctx)) ?? '';
    rows.push({ section, step: name, result: 'PASS', http: ctx.http, ms: Math.round(performance.now() - t0), note: String(note) });
  } catch (e) {
    const result = e instanceof Blocked ? 'BLOCKED' : e instanceof Skip ? 'SKIP' : 'FAIL';
    const note = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 160);
    rows.push({ section, step: name, result, http: ctx.http, ms: Math.round(performance.now() - t0), note });
  }
}

/** An HTTP call as a user (or anonymously). Returns {status, body}; never throws on a status. */
async function http(ctx, method, p, { as, body, headers, timeoutMs = 60_000 } = {}) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: {
      ...(as ? { authorization: `Bearer xorr-dev.${as.address}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (ctx) ctx.http = ctx.http ? `${ctx.http},${res.status}` : String(res.status);
  return { status: res.status, body: json, text };
}

/**
 * Fail unless the answer is 2xx. A refusal that says "Setup required" (a key or account this deployment does not have)
 * is BLOCKED, not FAIL. A 2xx is a pass even when part of it mentions setup (one venue of several, say): the note says so.
 */
function ok(r, what) {
  const detail = r.body?.error ?? r.body?.detail ?? r.body?.message ?? r.text?.slice(0, 120);
  const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
  if (r.status >= 200 && r.status < 300) return r.body;
  if (/setup required/i.test(text ?? '')) throw new Blocked(`${what}: HTTP ${r.status} ${text}`);
  throw new Error(`${what}: HTTP ${r.status} ${text}`);
}
/** Which parts of a 2xx answer said "Setup required", for the note. */
function setupNotes(body) {
  const out = new Set();
  const walk = (v, key) => {
    if (typeof v === 'string' && /setup required/i.test(v)) out.add((key ?? '') + ': ' + v.slice(0, 60));
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, v.venue ?? k);
  };
  walk(body);
  return [...out].slice(0, 3);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A real Solana keypair per role and run: the dev bearer names its address, and the chain steps sign with it. */
function identity(role) {
  const kp = web3.Keypair.fromSeed(createHash('sha256').update(`xorr-smoke-${RUN}-${role}`).digest());
  return { role, kp, address: kp.publicKey.toBase58() };
}
const A = identity('A');
const B = identity('B');

const firstArray = (o) => {
  if (Array.isArray(o)) return o;
  if (o && typeof o === 'object') for (const v of Object.values(o)) if (Array.isArray(v)) return v;
  return [];
};

// ------------------------------------------------------------------------------------------------------------ steps

async function main() {
  console.log(`XORR smoke ${RUN} against ${API}${SKIP_CHAIN ? '' : `, chain ${RPC}`}${SECTIONS.length ? `, sections ${SECTIONS.join(', ')}` : ''}`);
  console.log(`  user A ${A.address}\n  user B ${B.address}`);

  section = 'probes';
  await step('GET /livez', async (c) => {
    const b = ok(await http(c, 'GET', '/livez'), 'livez');
    return `role ${b.role}, up ${b.uptimeSec}s`;
  });
  await step('GET /readyz', async (c) => JSON.stringify(ok(await http(c, 'GET', '/readyz'), 'readyz')).slice(0, 100));
  await step('GET /health', async (c) => {
    const r = await http(c, 'GET', '/health');
    if (r.status !== 200) {
      const down = Object.entries(r.body?.checks ?? r.body ?? {})
        .filter(([, v]) => v && typeof v === 'object' && v.ok === false)
        .map(([k]) => k);
      throw new Error(`HTTP ${r.status}; failing: ${down.join(', ') || r.text.slice(0, 100)}`);
    }
    return `status ${r.body?.status ?? 'ok'}, chain ${r.body?.chain ?? r.body?.cluster ?? '?'}`;
  });
  await step('GET /metrics', async (c) => `${Object.keys(ok(await http(c, 'GET', '/metrics'), 'metrics')).length} keys`);

  section = 'sign-in';
  await step('POST /wallet/create (A, dev bearer)', async (c) => {
    const b = ok(await http(c, 'POST', '/wallet/create', { as: A, body: {} }), 'wallet create');
    if (b.address !== A.address) throw new Error(`bound ${b.address}, expected ${A.address}`);
    return `wallet ${b.id?.slice(0, 8)} on ${b.cluster}`;
  });
  await step('POST /wallet/create (B)', async (c) => {
    const b = ok(await http(c, 'POST', '/wallet/create', { as: B, body: {} }), 'wallet create');
    return `cluster ${b.cluster}`;
  });
  await step('PUT /profile (A: name + handle)', async (c) => {
    const b = ok(await http(c, 'PUT', '/profile', { as: A, body: { displayName: `Smoke ${RUN}`, handle: `smoke_${RUN}` } }), 'profile save');
    return `@${b.handle ?? b.profile?.handle}`;
  });
  await step('GET /profile (A)', async (c) => {
    const b = ok(await http(c, 'GET', '/profile', { as: A }), 'profile');
    return `wallet ${String(b.wallet ?? b.profile?.wallet ?? '').slice(0, 8)}…`;
  });
  await step('GET /wallet/balance (A)', async (c) => JSON.stringify(ok(await http(c, 'GET', '/wallet/balance', { as: A }), 'balance')).slice(0, 90));

  section = 'markets';
  let stockSymbol;
  await step('GET /market/xstocks', async (c) => {
    const list = firstArray(ok(await http(c, 'GET', '/market/xstocks'), 'xstocks'));
    if (list.length === 0) throw new Error('empty list');
    stockSymbol = list.find((x) => /NVDA/i.test(x.symbol ?? ''))?.symbol ?? list[0].symbol;
    return `${list.length} xStocks, e.g. ${stockSymbol} ${list[0].price ?? list[0].priceUsd ?? ''}`;
  });
  await step('GET /market/xstocks/quote (A, $10 buy)', async (c) => {
    if (!stockSymbol) throw new Skip('no xStock listed');
    const b = ok(await http(c, 'GET', `/market/xstocks/quote?symbol=${encodeURIComponent(stockSymbol)}&side=buy&usd=10`, { as: A }), 'quote');
    return JSON.stringify(b).slice(0, 110);
  });
  await step('GET /perps/venues', async (c) => `${firstArray(ok(await http(c, 'GET', '/perps/venues'), 'venues')).length} venues`);
  await step('GET /perps/markets', async (c) => {
    const b = ok(await http(c, 'GET', '/perps/markets', { timeoutMs: 90_000 }), 'markets');
    return `${firstArray(b).length} markets`;
  });
  await step('GET /perps/quote (SOL long $100 2x)', async (c) => {
    const b = ok(await http(c, 'GET', '/perps/quote?market=SOL&side=long&usd=100&leverage=2', { timeoutMs: 90_000 }), 'quote');
    const quotes = firstArray(b);
    const priced = quotes.filter((q) => q && (q.ok === true || q.entryPrice != null || q.price != null || q.fill != null));
    return `${quotes.length} venue answers, ${priced.length} priced${b.best ? `, best ${b.best.venue ?? b.best}` : ''}`;
  });
  await step('GET /predict/markets (A)', async (c) => {
    const b = ok(await http(c, 'GET', '/predict/markets?limit=10', { as: A, timeoutMs: 90_000 }), 'predict');
    const list = firstArray(b);
    const venues = [...new Set(list.map((m) => m.venue).filter(Boolean))];
    const setup = setupNotes(b);
    return `${list.length} markets from ${venues.join(', ') || '?'}${setup.length ? `; setup: ${setup.join(' | ')}` : ''}`;
  });
  await step('GET /predict/pmamm/markets', async (c) => `${firstArray(ok(await http(c, 'GET', '/predict/pmamm/markets', { timeoutMs: 90_000 }), 'pmamm')).length} markets`);
  await step('GET /predict/jupiter/events (A)', async (c) => `${firstArray(ok(await http(c, 'GET', '/predict/jupiter/events?category=all&start=0&end=10', { as: A, timeoutMs: 90_000 }), 'jupiter')).length} events`);
  await step('GET /predict/ours (XORR markets)', async (c) => `${firstArray(ok(await http(c, 'GET', '/predict/ours?cluster=devnet&includeClosed=true'), 'ours')).length} markets`);
  await step('GET /memes/feed (trending)', async (c) => {
    const list = firstArray(ok(await http(c, 'GET', '/memes/feed?kind=trending', { timeoutMs: 90_000 }), 'memes'));
    if (list.length === 0) throw new Error('empty feed');
    return `${list.length} tokens, e.g. ${list[0].symbol ?? list[0].name ?? '?'}`;
  });

  section = 'strategy market';
  let strategyId;
  await step('POST /strategies/compose (A, Anthropic)', async (c) => {
    if (SKIP_LLM) throw new Skip('--skip-llm');
    const b = ok(
      await http(c, 'POST', '/strategies/compose', {
        as: A,
        body: { prompt: 'Buy SOL spot on the daily chart when the 14-day RSI drops below 30. Take profit at 12%, stop at 8%, and sell after 15 days if neither hits. Use half the budget.' },
        timeoutMs: 180_000,
      }),
      'compose',
    );
    strategyId = b.strategy?.id;
    if (!strategyId) throw new Error(`no strategy in the answer: ${JSON.stringify(b).slice(0, 100)}`);
    return `${strategyId}: ${String(b.summary ?? '').slice(0, 80)}`;
  });
  await step('POST /strategies/backtest (real candles)', async (c) => {
    if (!strategyId) throw new Skip('nothing composed');
    const b = ok(await http(c, 'POST', '/strategies/backtest', { as: A, body: { strategyId }, timeoutMs: 180_000 }), 'backtest');
    const m = b.strategy?.backtest?.metrics ?? {};
    return `source ${b.strategy?.backtest?.source}, ${m.trades} trades, return ${m.totalReturnPct}%`;
  });
  await step('POST /strategies/:id/list', async (c) => {
    if (!strategyId) throw new Skip('nothing composed');
    const b = ok(
      await http(c, 'POST', `/strategies/${strategyId}/list`, {
        as: A,
        body: { price: { kind: 'monthly', usdc: 5 }, about: `Smoke test ${RUN}: buys SOL when it is oversold.` },
      }),
      'list',
    );
    return `status ${b.strategy?.status}`;
  });
  await step('GET /market/strategies', async (c) => {
    const list = firstArray(ok(await http(c, 'GET', '/market/strategies?limit=50'), 'list'));
    if (strategyId && !list.some((s) => s.id === strategyId)) throw new Error(`${list.length} listed, ours missing`);
    strategyId ??= list[0]?.id;
    if (!strategyId) throw new Error('no strategy listed (run with the LLM, or seed with server/scripts/seed-strategies.ts)');
    return `${list.length} listed`;
  });
  await step('GET /market/strategies/:id', async (c) => {
    if (!strategyId) throw new Skip('no strategy');
    const b = ok(await http(c, 'GET', `/market/strategies/${strategyId}`), 'detail');
    const s = b.strategy ?? b;
    return `${s.title ?? s.id}, luck ${JSON.stringify(s.luck ?? null).slice(0, 50)}`;
  });
  await step('GET /market/strategies/:id/verify', async (c) => {
    if (!strategyId) throw new Skip('no strategy');
    const b = ok(await http(c, 'GET', `/market/strategies/${strategyId}/verify`, { timeoutMs: 90_000 }), 'verify');
    const verdict = b.verdict ?? b.state ?? b.status ?? b.chain?.state;
    if (/mismatch/i.test(JSON.stringify(verdict ?? ''))) throw new Error(`verify says ${JSON.stringify(verdict)}`);
    return JSON.stringify(b).slice(0, 130);
  });

  section = 'crews';
  let crewId;
  let lastId = 0;
  let callId;
  await step('POST /crews (A)', async (c) => {
    const b = ok(
      await http(c, 'POST', '/crews', { as: A, body: { handle: `smoke_${RUN}`, name: `Smoke ${RUN}`, about: 'End-to-end smoke test', privacy: 'public' } }),
      'create crew',
    );
    crewId = b.crew?.id ?? b.id;
    if (!crewId) throw new Error(`no crew id: ${JSON.stringify(b).slice(0, 80)}`);
    return `crew ${crewId}`;
  });
  await step('POST /crews/:id/join (B)', async (c) => {
    if (!crewId) throw new Skip('no crew');
    ok(await http(c, 'POST', `/crews/${crewId}/join`, { as: B, body: {} }), 'join');
    return 'joined';
  });
  await step('GET /crews/:id/messages (B, plain)', async (c) => {
    if (!crewId) throw new Skip('no crew');
    const msgs = ok(await http(c, 'GET', `/crews/${crewId}/messages?limit=50`, { as: B }), 'messages').messages ?? [];
    lastId = Math.max(0, ...msgs.map((m) => m.id));
    return `${msgs.length} message(s), last ${lastId}`;
  });
  await step('call A → held read B (wait=25)', async (c) => {
    if (!crewId) throw new Skip('no crew');
    const t0 = Date.now();
    const held = http(c, 'GET', `/crews/${crewId}/messages?limit=50&after=${lastId}&wait=25`, { as: B, timeoutMs: 35_000 });
    await sleep(1_000);
    const posted = ok(
      await http(c, 'POST', `/crews/${crewId}/messages`, {
        as: A,
        body: { call: { kind: 'stocks', market: stockSymbol ?? 'NVDAx', venue: 'jupiter', side: 'buy', sizeUsd: 25, entryPrice: null, note: `smoke ${RUN}` } },
      }),
      'post call',
    );
    const postedAt = Date.now();
    callId = posted.message?.id ?? posted.id;
    const r = await held;
    const got = ok(r, 'held read').messages ?? [];
    const call = got.find((m) => m.kind === 'call');
    if (!call) throw new Error(`held read answered after ${Date.now() - t0} ms without the call`);
    callId ??= call.id;
    return `delivered ${Date.now() - postedAt} ms after the post answered (held ${Date.now() - t0} ms in all)`;
  });
  await step('GET /crews/feed (B sees the call)', async (c) => {
    const calls = ok(await http(c, 'GET', '/crews/feed?limit=30', { as: B }), 'feed').calls ?? [];
    if (callId && !calls.some((m) => m.id === callId)) throw new Error(`${calls.length} calls, ours missing`);
    return `${calls.length} call(s)`;
  });
  await step('GET /crews?scope=discover', async (c) => `${firstArray(ok(await http(c, 'GET', '/crews?scope=discover', { as: B }), 'discover')).length} crews`);
  await step('GET /crews/leaderboard', async (c) => JSON.stringify(ok(await http(c, 'GET', '/crews/leaderboard', { as: B }), 'leaderboard')).slice(0, 80));
  await step('POST /trade/prepare on this chain (copy needs a mainnet wallet)', async (c) => {
    const r = await http(c, 'POST', '/trade/prepare', {
      as: B,
      body: { kind: 'stocks', market: stockSymbol ?? 'NVDAx', action: 'buy', amount: '25', slippageBps: 100 },
    });
    if (r.status >= 500) throw new Error(`HTTP ${r.status}: a refusal must be a 4xx`);
    if (r.status < 300) return 'prepared (this server is on mainnet)';
    throw new Skip(`refused as designed off mainnet (HTTP ${r.status}: ${String(r.body?.error ?? '').slice(0, 60)}); a copy is recorded only with a real trade signature`);
  });

  section = 'people';
  await step('GET /people?q= (finds A by handle)', async (c) => {
    const list = firstArray(ok(await http(c, 'GET', `/people?q=smoke_${RUN}`, { as: B }), 'people'));
    if (!list.some((p) => (p.wallet ?? p.address) === A.address)) throw new Error(`${list.length} match(es), A missing`);
    return `${list.length} match(es)`;
  });
  await step('GET /people/:wallet', async (c) => {
    const b = ok(await http(c, 'GET', `/people/${A.address}`, { as: B }), 'person');
    return JSON.stringify(b).slice(0, 90);
  });

  section = 'agent';
  await step('POST /bot/say (Anthropic)', async (c) => {
    if (SKIP_LLM) throw new Skip('--skip-llm');
    const b = ok(
      await http(c, 'POST', '/bot/say', {
        as: A,
        body: { persona: 'momentum-scout', situation: 'The user opened the app and asks what is moving today.', tone: 'dry' },
        timeoutMs: 90_000,
      }),
      'bot say',
    );
    if (b.reason === 'no_key') throw new Blocked(b.detail);
    if (b.source !== 'model' || typeof b.text !== 'string' || !b.text.trim())
      throw new Error(`bot say returned no model reply (${b.reason ?? 'invalid response'})`);
    const text = b.text;
    return `"${String(text).slice(0, 90)}"${b.model ? ` (${b.model})` : ''}`;
  });
  await step('GET /agents/last-look', async (c) => JSON.stringify(ok(await http(c, 'GET', '/agents/last-look', { as: A }), 'last look')).slice(0, 80));
  await step('GET /runs', async (c) => `${firstArray(ok(await http(c, 'GET', '/runs?limit=20', { as: A }), 'runs')).length} run(s)`);

  section = 'money + limits (local chain)';
  const conn = new web3.Connection(RPC, 'confirmed');
  let chainOk = false;
  await step('chain guard: not Solana mainnet', async () => {
    if (SKIP_CHAIN) throw new Skip('--skip-chain');
    const genesis = await conn.getGenesisHash();
    if (genesis === MAINNET_GENESIS) throw new Error('this RPC is Solana mainnet: refusing to sign anything');
    chainOk = true;
    return `genesis ${genesis.slice(0, 10)}…`;
  });
  const needChain = () => {
    if (!chainOk) throw new Skip(SKIP_CHAIN ? '--skip-chain' : 'chain guard did not pass');
  };
  await step('SOL for fees (validator airdrop)', async () => {
    needChain();
    let lamports = await conn.getBalance(A.kp.publicKey);
    if (lamports < 0.05 * web3.LAMPORTS_PER_SOL) {
      const sig = await conn.requestAirdrop(A.kp.publicKey, web3.LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, 'confirmed');
      lamports = await conn.getBalance(A.kp.publicKey);
    }
    return `${(lamports / web3.LAMPORTS_PER_SOL).toFixed(3)} SOL`;
  });
  await step('GET /faucet (A)', async (c) => {
    needChain();
    const b = ok(await http(c, 'GET', '/faucet', { as: A }), 'faucet status');
    // A chain whose USDC keeps mainnet's mint authority cannot be minted on: the validator needs XORR's bootstrap.
    if (b.available === false && b.reason === 'mint_authority') throw new Blocked(`chain setup: ${b.detail}`);
    if (b.available === false) throw new Error(`${b.reason}: ${b.detail}`);
    return JSON.stringify(b).slice(0, 100);
  });
  await step('POST /faucet (test USDC, confirmed on chain)', async (c) => {
    needChain();
    const r = await http(c, 'POST', '/faucet', { as: A, timeoutMs: 90_000 });
    if (r.status === 409 && /mint authority/i.test(r.text)) throw new Blocked('chain setup: this validator\'s USDC keeps mainnet\'s mint authority');
    const b = ok(r, 'faucet');
    const sig = b.usdcTx ?? b.signature ?? b.tx ?? b.txHash;
    if (!sig) throw new Error(`no signature in ${JSON.stringify(b).slice(0, 80)}`);
    const st = (await conn.getSignatureStatuses([sig], { searchTransactionHistory: true })).value[0];
    if (!st || st.err) throw new Error(`the validator does not show ${sig.slice(0, 12)}… as landed`);
    return `${sig.slice(0, 16)}… ${st.confirmationStatus}`;
  });
  await step('GET /wallet/funds (A)', async (c) => JSON.stringify(ok(await http(c, 'GET', '/wallet/funds', { as: A }), 'funds')).slice(0, 110));

  let params;
  await step('GET /delegation/params', async (c) => {
    needChain();
    params = ok(await http(c, 'GET', '/delegation/params', { as: A }), 'params');
    return `delegate ${params.delegate?.slice(0, 8)}…, token ${params.token?.slice(0, 8)}…, venues ${params.venues}`;
  });

  const DAILY_CAP = 25;
  const DAYS = 7;
  await step(`sign delegation (${DAILY_CAP} USDC/day × ${DAYS}) + POST /delegation/record`, async (c) => {
    needChain();
    if (!params?.delegate) throw new Skip('no params');
    const mint = new web3.PublicKey(params.token);
    const delegate = new web3.PublicKey(params.delegate);
    const ata = spl.getAssociatedTokenAddressSync(mint, A.kp.publicKey, false, spl.TOKEN_PROGRAM_ID);
    const allowance = BigInt(DAILY_CAP) * 10n ** BigInt(params.decimals) * BigInt(DAYS);
    const tx = new web3.Transaction().add(
      spl.createAssociatedTokenAccountIdempotentInstruction(A.kp.publicKey, ata, A.kp.publicKey, mint, spl.TOKEN_PROGRAM_ID),
      spl.createApproveCheckedInstruction(ata, mint, delegate, A.kp.publicKey, allowance, params.decimals, [], spl.TOKEN_PROGRAM_ID),
    );
    const sig = await web3.sendAndConfirmTransaction(conn, tx, [A.kp], { commitment: 'confirmed' });
    const expiresAt = Date.now() + DAYS * 86_400_000;
    const b = ok(await http(c, 'POST', '/delegation/record', { as: A, body: { signature: sig, dailyCapUsd: DAILY_CAP, expiresAt } }), 'record');
    return `${sig.slice(0, 12)}… recorded cap ${b.dailyCapUsd ?? DAILY_CAP}`;
  });
  await step('GET /limits (cap read back)', async (c) => {
    needChain();
    const b = ok(await http(c, 'GET', '/limits', { as: A }), 'limits');
    if (Number(b.dailyCapUsd) !== DAILY_CAP) throw new Error(`dailyCapUsd ${b.dailyCapUsd}, expected ${DAILY_CAP}`);
    return `cap ${b.dailyCapUsd}, spent ${b.spentTodayUsd}, remaining ${b.remainingUsd}`;
  });
  await step('POST /limits/check $10 (inside) and $30 (over the cap)', async (c) => {
    needChain();
    const inside = ok(await http(c, 'POST', '/limits/check', { as: A, body: { usd: 10 } }), 'check 10');
    const over = ok(await http(c, 'POST', '/limits/check', { as: A, body: { usd: 30 } }), 'check 30');
    if (inside.allowed !== true) throw new Error(`$10 refused: ${inside.reason}`);
    if (over.allowed !== false) throw new Error('$30 allowed over a $25 cap');
    return `$10 allowed, $30 refused (${over.reason})`;
  });
  await step('kill switch: POST /agents/stop → check refused → resume', async (c) => {
    needChain();
    ok(await http(c, 'POST', '/agents/stop', { as: A, body: {} }), 'stop');
    const st = ok(await http(c, 'GET', '/agents/stopped', { as: A }), 'stopped');
    if (st.stopped !== true) throw new Error('not stopped after /agents/stop');
    const check = ok(await http(c, 'POST', '/limits/check', { as: A, body: { usd: 1 } }), 'check while stopped');
    ok(await http(c, 'POST', '/agents/resume', { as: A, body: {} }), 'resume');
    if (check.allowed !== false) throw new Error('$1 allowed while the agents are stopped');
    return `stopped: $1 refused (${check.reason}); resumed`;
  });
  await step('sign revoke + POST /delegation/revoke', async (c) => {
    needChain();
    if (!params?.token) throw new Skip('no params');
    const mint = new web3.PublicKey(params.token);
    const ata = spl.getAssociatedTokenAddressSync(mint, A.kp.publicKey, false, spl.TOKEN_PROGRAM_ID);
    const sig = await web3.sendAndConfirmTransaction(conn, new web3.Transaction().add(spl.createRevokeInstruction(ata, A.kp.publicKey)), [A.kp], {
      commitment: 'confirmed',
    });
    ok(await http(c, 'POST', '/delegation/revoke', { as: A, body: { signature: sig } }), 'revoke');
    const lim = ok(await http(c, 'GET', '/limits', { as: A }), 'limits after revoke');
    if (Number(lim.dailyCapUsd) !== 0) throw new Error(`cap ${lim.dailyCapUsd} after revoke`);
    return `${sig.slice(0, 12)}… revoked, cap now 0`;
  });

  // ---------------------------------------------------------------------------------------------------------- report
  const w = { section: 28, step: 58, result: 8, http: 12, ms: 7 };
  const line = (r) =>
    `${r.section.padEnd(w.section)}${r.step.slice(0, w.step - 1).padEnd(w.step)}${r.result.padEnd(w.result)}${String(r.http).padEnd(w.http)}${String(r.ms).padStart(w.ms)}  ${r.note}`;
  console.log(`\n${line({ section: 'section', step: 'step', result: 'result', http: 'http', ms: 'ms', note: 'note' })}`);
  for (const r of rows) console.log(line(r));
  const count = (k) => rows.filter((r) => r.result === k).length;
  const summary = `${rows.length} steps: ${count('PASS')} PASS, ${count('FAIL')} FAIL, ${count('BLOCKED')} BLOCKED, ${count('SKIP')} SKIP`;
  console.log(`\n${summary}`);
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ run: RUN, api: API, at: new Date().toISOString(), summary, rows }, null, 2));
  process.exit(count('FAIL') > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack : e);
  process.exit(1);
});
