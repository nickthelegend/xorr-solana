/**
 * The executor's HTTP app: middleware and every route, with nothing that needs a long-running process (2026-10-25).
 *
 * `index.ts` serves it from Node with the scheduler and the cache warm-up beside it (local, or any always-on host);
 * `api/index.ts` serves the same app as a Vercel function, where the scheduler runs as `POST /ops/tick` instead.
 */
import { rpcRelay } from './routes/rpcRelay.js';
import { ON_SOLANA, activeClusterKey, getClusterKey } from './solana/clusters.js';
import { connection as solanaConnection } from './solana/connection.js';
import { judgeGuard } from './runtime/judge.js';
import { Hono } from 'hono';
import 'dotenv/config';
import { ZodError } from 'zod';
import { routes } from './routes/index.js';
import { strategyRoutes } from './routes/strategies.js';
import { extra } from './routes/extra.js';
import { market, warmMarketCache } from './routes/market.js';
import { agents } from './agents/routes.js';
import { agentWalletRoutes } from './agents/wallet-routes.js';
import { agentSurface } from './routes/agent.js';
import { alerts } from './routes/alerts.js';
import { verifyRoutes } from './routes/verify.js';
import { libraryRoutes } from './strategies/library-routes.js';
import { tesseraRoutes } from './routes/tessera.js';
import { panic } from './routes/panic.js';
import { ops } from './routes/ops.js';
import { probes } from './routes/probes.js';
import { catchup } from './routes/catchup.js';
import { privyRoutes } from './routes/privy.js';
import { crosschainRoutes } from './routes/crosschain.js';
import { tokenRoutes } from './routes/tokens.js';
import { fundedByRoutes } from './routes/funded-by.js';
import { historyRoutes } from './routes/history.js';
import { limitOrderRoutes } from './routes/limit-orders.js';
import { mirrorRoutes, startMirrorSchedule } from './routes/mirror.js';
import { faucetRoutes } from './routes/faucet.js';
import { withdrawalRoutes } from './routes/withdrawals.js';
import { moonpayRoutes } from './routes/moonpay.js';
import { businessRoutes } from './routes/business.js';
import { xstockRoutes } from './routes/xstocks.js';
import { perpsRoutes } from './routes/perps.js';
import { keeperMarketReads } from './routes/keeper-market-reads.js';
import { predictRoutes } from './routes/predict.js';
import { memesRoutes } from './routes/memes.js';
import { memesDataRoutes } from './routes/memes-data.js';
import { marketWindowRoutes } from './routes/market-windows.js';
import { agentHistoryRoutes } from './routes/agent-history.js';
import { tradeRoutes } from './routes/trade.js';
import { crewRoutes } from './routes/crews.js';
import { meRoutes } from './routes/me.js';
import { profileRoutes } from './routes/profiles.js';
import { socialRoutes } from './routes/social.js';
import { clubRoutes } from './routes/clubs.js';
import { tickRoutes } from './routes/tick.js';
import { betaGate, betaRoutes } from './routes/beta.js';
import { strategyMarketRoutes } from './strategy-market/routes.js';
import { mcpRoutes } from './mcp/routes.js';
import { radarRoutes } from './radar/routes.js';
import { luckCheckRoutes } from './strategy-market/luck-check.js';
import { guardRequests } from './http/guards.js';
import { requestId, currentRequestId, log } from './http/request-id.js';
import { startScheduler } from './executor/scheduler.js';
import { inFlightRuns } from './executor/run.js';
import { reconcileInterruptedRuns } from './executor/reconcile.js';
import { CHAIN_KEY, rpcUrl } from './evm/chains.js';
import { DELEGATION_ADDRESS, delegatePublicKey } from './evm/delegation.js';
import { authMiddleware } from './auth/middleware.js';
import { errorResponse } from './http/errors.js';
import { DATABASE_URL, pool } from './db/index.js';
import { withoutPassword } from './db/redact.js';

// Real-money Solana needs ALLOW_MAINNET=yes, as the EVM side already requires; this guard existed and nothing called it.
if (ON_SOLANA) getClusterKey();

export const app = new Hono();

// Load-balancer probes first, ahead of every middleware: no auth, no rate limit, no access-log line per check (routes/probes.ts).
app.route('/', probes);

/*
 * First, so every line logged by anything downstream carries the id — including the error handler
 * and the rate limiter, which are the two places you most want it.
 */
app.use('*', requestId);

/*
 * One line per request, after it finishes, with the status and how long it took.
 *
 * There was no access log at all, so "the app was slow at 3pm" had nothing behind it. Logged after
 * `next()` because the status and the duration only exist once the handler is done.
 */
app.use('*', async (c, next) => {
  const t0 = Date.now();
  await next();
  const ms = Date.now() - t0;
  // Health checks and metrics run every few seconds; logging them buries everything else.
  const noisy = c.req.path === '/health' || c.req.path === '/metrics';
  if (!noisy || c.res.status >= 400) {
    log.info(`${c.req.method} ${c.req.path} ${c.res.status} ${ms}ms`);
  }
});

/**
 * Which origins may call this executor.
 *
 * `*` was the wrong answer once real state-changing routes existed: any page a user has open can
 * make a same-credentials request to a wildcard origin. It matters less than it looks here —
 * authentication is a bearer token rather than a cookie, so a hostile page cannot borrow the
 * session — but "less than it looks" is not a reason to leave it open, and CORS is the cheapest
 * control in the stack.
 *
 * Configurable, because the origins genuinely differ per deployment: Expo's dev server moves port
 * when 8081 is taken, and a device build has no origin at all. An unset list keeps the wildcard
 * and says so at boot rather than silently locking out the local client.
 */
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function originFor(requested: string | undefined): string {
  if (ALLOWED_ORIGINS.length === 0) return '*';
  if (requested && ALLOWED_ORIGINS.includes(requested)) return requested;
  // Deny by echoing the first allowed origin rather than the requested one: the browser compares
  // them and refuses. Echoing nothing at all produces a confusing "no CORS header" error instead
  // of the accurate "this origin is not allowed".
  return ALLOWED_ORIGINS[0]!;
}

app.use('*', async (c, next) => {
  const requested = c.req.header('origin');
  await next();
  c.header('access-control-allow-origin', originFor(requested));
  // Required whenever the origin is not `*`, or caches will serve one origin's response to another.
  if (ALLOWED_ORIGINS.length > 0) c.header('vary', 'Origin');
  // The web client sends `Authorization: Bearer <privy token>`; without it here the browser's
  // preflight rejects every authenticated request and the whole app looks logged-out.
  // `idempotency-key` and `x-request-id` are ours; without them here the browser preflight
  // strips exactly the two headers that make a retry safe and a failure traceable.
  // `solana-client` is web3.js's own header on every JSON-RPC call (2026-10-01): without it the browser refused every
  // read the web app sent to the /rpc relay, and fell back to a public node that cannot serve the indexed reads.
  c.header('access-control-allow-headers', 'content-type,authorization,idempotency-key,x-request-id,solana-client,x-xorr-prediction-eligibility');
  c.header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  c.header('access-control-expose-headers', 'x-request-id,idempotent-replay,retry-after');
});
app.options('*', (c) => c.body(null, 204));

// How a thrown error becomes a response. See `http/errors.ts`.
app.onError(errorResponse);

/**
 * A ceiling on the unauthenticated surface.
 *
 * The /market/* routes are public on purpose — a spot price is not user data — but public and
 * unlimited are different things: they proxy a rate-limited upstream on our key, so one script can
 * exhaust the quota for every real user. Everything served from cache is cheap; this only bites a
 * caller asking faster than a human could.
 *
 * Deliberately per-process and in memory. A distributed limiter is the right answer behind a load
 * balancer and the wrong answer to reach for before there is one.
 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 240;
const hits = new Map<string, { count: number; resetAt: number }>();

app.use('*', async (c, next) => {
  if (!c.req.path.startsWith('/market/') && c.req.path !== '/yield/supply') return next();

  const who =
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    c.req.header('x-real-ip') ??
    'local';
  const now = Date.now();
  const row = hits.get(who);
  if (!row || now > row.resetAt) {
    hits.set(who, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (++row.count > RATE_MAX) {
    c.header('retry-after', String(Math.ceil((row.resetAt - now) / 1000)));
    return c.json({ error: 'rate_limited', detail: 'Too many market requests.' }, 429);
  }

  // Keep the map from growing without bound on a long-running process.
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
  }
  return next();
});

/*
 * Auth, then the rate limiter, then idempotency — in front of every route.
 *
 * Idempotency sat in front of the limiter, so a 429 claimed its key and was replayed to every retry for a day. The order
 * is the fix; `http/guards.ts` keeps it, and says why each one sits where it does.
 */
app.use('*', judgeGuard);
guardRequests(app, authMiddleware);
// Closed beta (2026-11-12): off unless XORR_BETA_GATE=1, then a signed-in non-member reaches only /beta/* and /feedback.
app.use('*', betaGate);

app.route('/', rpcRelay);
/*
 * XORR Strategy Market (2026-11-18): make, prove, sell and hire strategies; public reads under /market/strategies.
 * Ahead of `extra` on purpose: `POST /strategies/backtest` is shared with the DCA/grid replay there, and this router
 * answers only its own bodies and passes the rest on (strategy-market/routes.ts).
 */
app.route('/', strategyMarketRoutes);
// The public luck check (GET /market/luck-check): the Deflated Sharpe for any backtest, for the web app's /luck page.
app.route('/', luckCheckRoutes);
// Radar (2026-12-05): CoinGecko scan of Solana long-tail tokens, one-token detail with a Jupiter quote, and Ask Radar (radar/routes.ts).
app.route('/', radarRoutes);
/*
 * XORR over MCP (2026-11-22): read-only tools for AI agents at POST /mcp (mcp/routes.ts). The tools answer through the
 * same public routes in process. XORR_WEB_URL makes the answers link to the web app; XORR_MCP_ALLOWED_ORIGINS lists
 * browser origins allowed to call it (none by default: MCP clients are not web pages).
 */
app.route(
  '/',
  mcpRoutes((path, init) => Promise.resolve(app.request(path, init)), {
    webUrl: process.env.XORR_WEB_URL ?? null,
    allowedOrigins: (process.env.XORR_MCP_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  }),
);
app.route('/', routes);
app.route('/', strategyRoutes);
app.route('/', agentSurface);
app.route('/', extra);
app.route('/', market);
app.route('/', agentWalletRoutes);
app.route('/', agents);
app.route('/', alerts);
app.route('/', verifyRoutes);
app.route('/', libraryRoutes);
app.route('/', tesseraRoutes);
app.route('/', panic);
app.route('/', ops);
app.route('/', catchup);
app.route('/', privyRoutes);
app.route('/', crosschainRoutes);
app.route('/', tokenRoutes);
// Where the wallet was first funded from, for Return funds (2026-09-26).
app.route('/', fundedByRoutes);
app.route('/', historyRoutes);
app.route('/', limitOrderRoutes);
app.route('/', mirrorRoutes);
app.route('/', faucetRoutes);
app.route('/', withdrawalRoutes);
app.route('/', moonpayRoutes);
app.route('/', businessRoutes);
app.route('/', xstockRoutes);
app.route('/', tickRoutes);
app.route('/', perpsRoutes);
app.route('/', keeperMarketReads);
app.route('/', predictRoutes);
app.route('/', memesRoutes);
// Web terminal data (2026-11-14): meme sparklines, token info, holders and trades; per-window changes; agent history.
app.route('/', memesDataRoutes);
app.route('/', marketWindowRoutes);
app.route('/', agentHistoryRoutes);
app.route('/', tradeRoutes);
// XORR Crew (2026-11-12): calls and chat over each member's own wallet. Every path needs a session.
app.route('/', crewRoutes);
// The signed-in person's own records: trade history and receipts, the watchlist, and the Home checklist's counts.
app.route('/', meRoutes);
// Profiles (2026-11-19): the name, handle and bio a person picks, and finding people by them. Every path needs a session.
app.route('/', profileRoutes);
// Follows and direct messages (2026-11-19): Instagram's inbox, for traders. Every path needs a session.
app.route('/', socialRoutes);
// Chats and clubs (2026-11-21): the chat list's reads, pins and mutes, and agents in clubs. Every path needs a session.
app.route('/', clubRoutes);
// Closed beta: invite codes, each member's codes to share, feedback, and the operator's view of them.
app.route('/', betaRoutes);
