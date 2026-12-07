/**
 * XORR over MCP (2026-11-22): the Model Context Protocol, Streamable HTTP transport, at `POST /mcp`.
 *
 * An AI agent (Claude, ChatGPT, Cursor, any MCP client) can browse the Strategy Market, read a strategy's full report,
 * have a listing's sealed record recomputed and checked against its Solana anchors, read XORR's research book, and run
 * the luck check on any backtest, including ones made elsewhere. Every tool is a read of data that is already public
 * (`auth/middleware.ts`); none of them touches anyone's money, rules or wallet. Writes (composing, listing,
 * subscribing, trading) stay in the app, behind a session and the user's own signature.
 *
 * The tools call the same public routes the app calls, in process (`call`), so they answer exactly what the app shows
 * and pass through the same rate limit, keyed by the caller's address.
 *
 * Transport: JSON-RPC 2.0 over POST, answered as `application/json` (no streaming needed: every tool answers at once).
 * Notifications get 202. GET and DELETE are 405 (no server-initiated stream, no sessions). A request from a browser
 * page (an Origin header) is refused unless that origin is listed in `XORR_MCP_ALLOWED_ORIGINS`, so a web page cannot
 * use a visitor's browser to reach a local server.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { LuckArgs, luckCheck } from '../strategy-market/luck-check.js';
import { solanaCoinIndex } from '../radar/coingecko.js';
import { simulateBuy } from '../radar/simulate.js';

export { luckCheck };

export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const SERVER_INFO = { name: 'xorr', title: 'XORR', version: '0.1.0' };

const INSTRUCTIONS = [
  'XORR is a self-custody Solana trading app. Its Strategy Market lists trading strategies with a real backtest on real',
  'candles, a luck score (walk-forward plus the Deflated Sharpe Ratio, which discounts a Sharpe by how many variants were',
  'tried), and a sealed forward record: every live signal is hash-chained and anchored on Solana from the minute a',
  'strategy is listed, so it cannot be edited later. Prefer the luck verdict and the live record over raw backtest',
  'returns. Numbers are percentages unless a unit is named. Nothing here is investment advice.',
].join(' ');

type Call = (path: string, init?: { headers?: Record<string, string> }) => Promise<Response>;

type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>, ctx: { get: (path: string) => Promise<unknown>; webUrl: string | null }) => Promise<unknown>;
};

class ToolError extends Error {}

const SORTS = ['deflated_sharpe', 'forward_return', 'days_live', 'subscribers', 'drawdown', 'backtest_return', 'sharpe', 'win_rate', 'profit_factor', 'trades', 'newest'] as const;

const ListArgs = z.object({
  sort: z.enum(SORTS).default('deflated_sharpe'),
  kind: z.enum(['xstock', 'perp', 'sol']).optional(),
  verdict: z.enum(['robust', 'fragile', 'likely luck']).optional(),
  minSharpe: z.number().min(-100).max(100).optional(),
  maxDrawdown: z.number().min(0).max(100).optional(),
  minTrades: z.number().int().min(0).max(100_000).optional(),
  minWinRate: z.number().min(0).max(100).optional(),
  minReturn: z.number().min(-100).max(1_000_000).optional(),
  query: z.string().trim().max(60).optional(),
  limit: z.number().int().min(1).max(25).default(10),
});

const IdArgs = z.object({ id: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/, 'A strategy id from list_strategies.') });

/** Turn a zod schema's shape into the JSON Schema an MCP client reads. Small and explicit beats a dependency. */
const num = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'number', description, ...extra });
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });

type ListedLike = {
  id: string;
  title: string;
  instrument: { kind: string; label: string };
  timeframe: string;
  side: string;
  sealed: boolean;
  price: unknown;
  marketFeePct: number;
  subscribers: number;
  firstListedAt: string | null;
  author: { wallet: string | null; agent: boolean };
  luck: { verdict: string; deflatedSharpe: number; variantsTried: number; oosReturn: number; why: string } | null;
  forward: { daysLive: number; returnPct: number; closedTrades: number; hitRatePct: number | null; maxDrawdownPct: number; signals: number };
  backtest: {
    metrics: { totalReturnPct: number; cagrPct: number; sharpe: number; sortino: number; maxDrawdownPct: number; winRatePct: number; trades: number; from: number; to: number };
    profitFactor?: number | null;
  } | null;
};

function summary(s: ListedLike, webUrl: string | null) {
  const m = s.backtest?.metrics;
  return {
    id: s.id,
    title: s.title,
    instrument: s.instrument.label,
    kind: s.instrument.kind,
    timeframe: s.timeframe,
    side: s.side,
    sealedRules: s.sealed,
    price: s.price,
    xorrFeePctOfPrice: s.marketFeePct,
    author: s.author.agent ? `agent (${s.author.wallet ?? 'unknown wallet'})` : s.author.wallet,
    luck: s.luck ? { verdict: s.luck.verdict, deflatedSharpe: s.luck.deflatedSharpe, variantsTried: s.luck.variantsTried, outOfSampleReturnPct: s.luck.oosReturn } : null,
    live: { daysLive: Number(s.forward.daysLive.toFixed(1)), returnPct: s.forward.returnPct, closedTrades: s.forward.closedTrades, hitRatePct: s.forward.hitRatePct, maxDrawdownPct: s.forward.maxDrawdownPct },
    backtest: m
      ? {
          returnPct: m.totalReturnPct,
          cagrPct: m.cagrPct,
          sharpeAnnualised: m.sharpe,
          sortinoAnnualised: m.sortino,
          maxDrawdownPct: m.maxDrawdownPct,
          winRatePct: m.winRatePct,
          trades: m.trades,
          profitFactor: s.backtest?.profitFactor ?? null,
          from: new Date(m.from).toISOString().slice(0, 10),
          to: new Date(m.to).toISOString().slice(0, 10),
        }
      : null,
    subscribers: s.subscribers,
    listedAt: s.firstListedAt,
    url: webUrl ? `${webUrl}/strategies/${encodeURIComponent(s.id)}` : null,
  };
}

/** About `n` points of a [time, value] curve as [date, value] pairs: enough for an agent to describe its shape. */
function thin(points: unknown, n = 24): [string, number][] {
  if (!Array.isArray(points) || points.length === 0) return [];
  const pick = points.length <= n ? points : Array.from({ length: n }, (_, i) => points[Math.round((i * (points.length - 1)) / (n - 1))]);
  return (pick as [number, number][]).map(([t, v]) => [new Date(t).toISOString().slice(0, 10), Number(v.toFixed(2))]);
}

export const TOOLS: Tool[] = [
  {
    name: 'market_stats',
    title: 'Strategy Market in numbers',
    description: 'Counts for the whole Strategy Market: strategies listed and sealed, backtests run, variants tried, luck verdicts (robust / fragile / likely luck), live signals, Solana anchors and active subscribers.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async (_a, { get }) => get('/market/strategies/stats'),
  },
  {
    name: 'list_strategies',
    title: 'Browse strategies',
    description:
      'Listed strategies with their luck verdict, live (sealed, forward) record and backtest KPIs. Filter by asset kind, verdict and KPI floors; sort by luck-adjusted skill (default), live return, backtest return, Sharpe, win rate, profit factor, drawdown, trades, subscribers or newest.',
    inputSchema: {
      type: 'object',
      properties: {
        sort: str('Order.', { enum: [...SORTS], default: 'deflated_sharpe' }),
        kind: str('Asset kind: tokenized stocks, Solana perps, or SOL spot.', { enum: ['xstock', 'perp', 'sol'] }),
        verdict: str('Luck verdict.', { enum: ['robust', 'fragile', 'likely luck'] }),
        minSharpe: num('Lowest annualised backtest Sharpe.'),
        maxDrawdown: num('Deepest backtest drawdown allowed, in percent (positive number).'),
        minTrades: num('Fewest backtest trades.', { minimum: 0 }),
        minWinRate: num('Lowest backtest win rate, in percent.'),
        minReturn: num('Lowest backtest return, in percent.'),
        query: str('Words in the title, the instrument or the author.'),
        limit: num('How many to return (1-25).', { minimum: 1, maximum: 25, default: 10 }),
      },
      additionalProperties: false,
    },
    run: async (args, { get, webUrl }) => {
      const a = ListArgs.parse(args);
      const qs = new URLSearchParams({ sort: a.sort, limit: String(a.limit) });
      if (a.kind) qs.set('kind', a.kind);
      if (a.verdict) qs.set('verdict', a.verdict);
      if (a.minSharpe !== undefined) qs.set('minSharpe', String(a.minSharpe));
      if (a.maxDrawdown !== undefined) qs.set('maxDrawdown', String(a.maxDrawdown));
      if (a.minTrades !== undefined) qs.set('minTrades', String(a.minTrades));
      if (a.minWinRate !== undefined) qs.set('minWinRate', String(a.minWinRate));
      if (a.minReturn !== undefined) qs.set('minReturn', String(a.minReturn));
      if (a.query) qs.set('q', a.query);
      const d = (await get(`/market/strategies?${qs}`)) as { total: number; listed: number; strategies: ListedLike[] };
      return { matched: d.total, listed: d.listed, sort: a.sort, strategies: d.strategies.map((s) => summary(s, webUrl)) };
    },
  },
  {
    name: 'strategy_report',
    title: 'Strategy report',
    description:
      'One strategy in full: backtest KPIs (return, CAGR, Sharpe, Sortino, drawdown, exposure), trade statistics (profit factor, average win and loss, long vs short, exit reasons, cost structure, return distribution, streaks), the walk-forward (in-sample vs out-of-sample), the luck score and why, the live sealed record, costs and assumptions, and the equity and drawdown curves (thinned). Sealed listings keep their rules and individual trades private.',
    inputSchema: { type: 'object', properties: { id: str('Strategy id from list_strategies.') }, required: ['id'], additionalProperties: false },
    run: async (args, { get, webUrl }) => {
      const { id } = IdArgs.parse(args);
      const d = (await get(`/market/strategies/${encodeURIComponent(id)}`)) as { strategy?: Record<string, unknown> } & Record<string, unknown>;
      const s = (d.strategy ?? d) as ListedLike & {
        about: string | null;
        commitment: string | null;
        backtest: (ListedLike['backtest'] & {
          equity?: unknown;
          drawdown?: unknown;
          tradeStats?: unknown;
          walkForward?: { inSample: unknown; outOfSample: unknown; outOfSampleAsWritten: unknown; variantsSwept: number; splitAt: number; chosenIsAsWritten: boolean };
          costs?: unknown;
          range?: unknown;
          source?: string;
        }) | null;
        forward: ListedLike['forward'] & { equity?: unknown; open?: unknown; lastSignalAt?: string | null };
        rules?: unknown;
        summary?: string;
      };
      const b = s.backtest;
      return {
        ...summary(s, webUrl),
        about: s.about,
        commitment: s.commitment,
        rules: s.rules ?? 'sealed: only the author sees the rules; the commitment above binds them',
        rulesSummary: s.summary ?? null,
        luckWhy: s.luck?.why ?? null,
        backtestDetail: b
          ? {
              source: b.source,
              range: b.range,
              tradeStats: b.tradeStats ?? null,
              walkForward: b.walkForward
                ? { ...b.walkForward, splitAt: new Date(b.walkForward.splitAt).toISOString().slice(0, 10) }
                : null,
              costs: b.costs,
              equity: thin(b.equity),
              drawdownPct: thin(b.drawdown),
            }
          : null,
        liveDetail: { open: s.forward.open ?? null, lastSignalAt: s.forward.lastSignalAt ?? null, signals: s.forward.signals, equity: thin(s.forward.equity) },
      };
    },
  },
  {
    name: 'verify_strategy',
    title: 'Verify a sealed record',
    description:
      "Recompute a listing's hash-chained forward record from its signals and read each Solana anchor back from the chain, so you can confirm nothing was edited, inserted or removed after the fact.",
    inputSchema: { type: 'object', properties: { id: str('Strategy id from list_strategies.') }, required: ['id'], additionalProperties: false },
    run: async (args, { get }) => {
      const { id } = IdArgs.parse(args);
      return get(`/market/strategies/${encodeURIComponent(id)}/verify`);
    },
  },
  {
    name: 'radar',
    title: 'Radar: Solana long-tail tokens moving now (CoinGecko)',
    description:
      'Scan CoinGecko for Solana-native long-tail tokens moving now: CoinGecko trending searches, the Solana Meme and Solana Ecosystem categories, and onchain pool liquidity and buyer/seller flow. Each row has a 0-100 score, a verdict (take / watch / pass / avoid), plain reasons, risk flags and a pitched trade size capped at 0.2% of pool liquidity. Data provided by CoinGecko.',
    inputSchema: {
      type: 'object',
      properties: {
        sizeUsd: num('Trade size in USD the pitches start from.', { default: 25, minimum: 1, maximum: 10000 }),
        limit: num('How many tokens to return.', { default: 10, minimum: 1, maximum: 50 }),
      },
      additionalProperties: false,
    },
    run: async (args, { get }) => {
      const size = Math.min(10_000, Math.max(1, Number(args.sizeUsd) || 25));
      const limit = Math.min(50, Math.max(1, Math.round(Number(args.limit) || 10)));
      return get(`/market/radar?size=${size}&limit=${limit}`);
    },
  },
  {
    name: 'radar_token',
    title: 'Radar: one Solana token (CoinGecko + Jupiter)',
    description:
      "Everything Radar knows about one Solana token, by CoinGecko coin id or Solana mint: CoinGecko market data, score, flags, 7-day hourly prices, the exchanges it trades on, its Solana pools, and a live Jupiter quote on mainnet for the pitched size (a read; nothing is signed). Data provided by CoinGecko.",
    inputSchema: {
      type: 'object',
      properties: {
        token: { type: 'string', description: 'CoinGecko coin id (e.g. "dogwifcoin") or Solana mint.' },
        sizeUsd: num('Trade size in USD to quote.', { default: 25, minimum: 1, maximum: 10000 }),
      },
      required: ['token'],
      additionalProperties: false,
    },
    run: async (args, { get }) => {
      const token = String(args.token ?? '').trim();
      if (!/^[A-Za-z0-9._-]{2,64}$/.test(token)) throw new ToolError('token must be a CoinGecko coin id or a Solana mint');
      const size = Math.min(10_000, Math.max(1, Number(args.sizeUsd) || 25));
      return get(`/market/radar/${encodeURIComponent(token)}?size=${size}`);
    },
  },
  {
    name: 'radar_dry_run',
    title: 'Radar: dry-run a buy on Solana mainnet (Jupiter)',
    description:
      'Builds the real Jupiter swap transaction for buying sizeUsd of a Solana token with USDC and simulates it on Solana mainnet (simulateTransaction, signature check off). Nothing is signed or sent. Returns ok or the program error, the slot, compute units, programs invoked, the route and the SHA-256 of the transaction bytes. Runs as a public USDC-holding wallet that it names.',
    inputSchema: {
      type: 'object',
      properties: {
        token: { type: 'string', description: 'CoinGecko coin id (e.g. "dogwifcoin") or Solana mint.' },
        sizeUsd: num('USDC to spend in the simulated buy.', { default: 25, minimum: 1, maximum: 1000 }),
      },
      required: ['token'],
      additionalProperties: false,
    },
    run: async (args) => {
      const token = String(args.token ?? '').trim();
      if (!/^[A-Za-z0-9._-]{2,64}$/.test(token)) throw new ToolError('token must be a CoinGecko coin id or a Solana mint');
      const index = await solanaCoinIndex();
      const mint = index.byId.get(token) ?? (index.byMint.has(token) ? token : null);
      if (!mint) throw new ToolError(`CoinGecko lists no Solana token for ${token}`);
      return simulateBuy(mint, Math.min(1_000, Math.max(1, Number(args.sizeUsd) || 25)));
    },
  },
  {
    name: 'radar_track_record',
    title: "Radar's track record (CoinGecko onchain OHLCV)",
    description:
      "How Radar's past scans did afterwards, out of sample: each scan is written down when made and graded later on CoinGecko's onchain hourly OHLCV for the token's top Solana pool, 1h, 4h and 24h on (entry and exit from finished candles only). Median move and share up for Radar's #1, Take+Watch, Pass, Avoid and every row, the data window, and rows still waiting. Data provided by CoinGecko.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async (_args, { get }) => get('/market/radar/track-record'),
  },
  {
    name: 'research_book',
    title: "XORR's research book",
    description:
      "XORR's own published research: every strategy it tested through a walk-forward gauntlet (in/out-of-sample, a parameter sweep, doubled commission, other assets), including how many failed. Survivors only by default.",
    inputSchema: {
      type: 'object',
      properties: { includeFailed: { type: 'boolean', description: 'Also list the strategies that failed.', default: false } },
      additionalProperties: false,
    },
    run: async (args, { get }) => {
      const includeFailed = args.includeFailed === true;
      const d = (await get('/strategies/library')) as { provenance?: unknown; counts?: unknown; strategies?: { survives?: boolean }[] };
      const list = d.strategies ?? [];
      return { provenance: d.provenance, counts: d.counts, strategies: includeFailed ? list : list.filter((s) => s.survives) };
    },
  },
  {
    name: 'luck_check',
    title: 'Luck check (Deflated Sharpe)',
    description:
      'Is a backtest skill or luck? Give its annualised Sharpe, how many return observations it was measured on, how often those come per year, and how many strategies or variants were tried before this one was picked. Returns the Deflated Sharpe Ratio (Bailey and López de Prado, 2014): the probability that the true Sharpe beats what the best of that many lucky tries would show. Works on any backtest, including ones from other platforms. Pass trialSharpeStdev (the spread of the tried variants\' annualised Sharpes) when known; without it the check uses the estimate\'s own noise, the most lenient choice.',
    inputSchema: {
      type: 'object',
      properties: {
        sharpe: num('Annualised Sharpe ratio of the chosen strategy.'),
        periodsPerYear: num('Return observations per year: 365 for daily crypto, 252 for daily stocks, 8760 for hourly, 4380 for 2-hour bars.', { default: 365 }),
        observations: num('How many returns the Sharpe was measured on (bars or days).', { minimum: 10 }),
        trials: num('How many strategies or variants were tried before picking this one (1 if none).', { minimum: 1, default: 1 }),
        skew: num('Skewness of the returns (0 if unknown).', { default: 0 }),
        kurtosis: num('Kurtosis of the returns, non-excess (3 = normal, the default).', { default: 3 }),
        trialSharpeStdev: num("Standard deviation of the tried variants' annualised Sharpe ratios, if known.", { minimum: 0 }),
      },
      required: ['sharpe', 'observations'],
      additionalProperties: false,
    },
    run: async (args) => luckCheck(LuckArgs.parse(args)),
  },
];

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export function mcpRoutes(call: Call, opts: { webUrl?: string | null; allowedOrigins?: readonly string[] } = {}) {
  const r = new Hono();
  const webUrl = opts.webUrl?.replace(/\/+$/, '') || null;
  const allowed = new Set(opts.allowedOrigins ?? []);

  r.get('/mcp', (c) => c.json(rpcError(null, -32000, 'This MCP server answers POST only (no server-sent stream).'), 405, { allow: 'POST' }));
  r.delete('/mcp', (c) => c.json(rpcError(null, -32000, 'This MCP server keeps no sessions.'), 405, { allow: 'POST' }));

  r.post('/mcp', async (c) => {
    const origin = c.req.header('origin');
    if (origin && !allowed.has(origin)) return c.json(rpcError(null, -32000, `Origin ${origin} is not allowed.`), 403);

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(rpcError(null, -32700, 'Parse error: the body is not JSON.'), 400);
    }
    // Forward the caller's address so the market rate limit counts each client, not this server.
    const fwd = c.req.header('x-forwarded-for') ?? c.req.header('x-real-ip');
    const headers: Record<string, string> = fwd ? { 'x-forwarded-for': fwd } : {};
    const get = async (path: string) => {
      const res = await call(path, { headers });
      const text = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      if (!res.ok) {
        const detail = (data as { detail?: string; error?: string })?.detail ?? (data as { error?: string })?.error ?? `HTTP ${res.status}`;
        throw new ToolError(res.status === 404 ? 'Not found: no listed strategy has that id.' : String(detail));
      }
      return data;
    };

    const handle = async (msg: unknown): Promise<unknown | null> => {
      const m = msg as { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
      if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return rpcError(m?.id, -32600, 'Invalid request: expected JSON-RPC 2.0.');
      const isNotification = m.id === undefined;
      if (isNotification) return null;
      switch (m.method) {
        case 'initialize': {
          const asked = String(m.params?.protocolVersion ?? '');
          const version = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0];
          return { jsonrpc: '2.0', id: m.id, result: { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } };
        }
        case 'ping':
          return { jsonrpc: '2.0', id: m.id, result: {} };
        case 'tools/list':
          return {
            jsonrpc: '2.0',
            id: m.id,
            result: {
              tools: TOOLS.map((t) => ({
                name: t.name,
                title: t.title,
                description: t.description,
                inputSchema: t.inputSchema,
                annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
              })),
            },
          };
        case 'tools/call': {
          const name = String(m.params?.name ?? '');
          const tool = TOOLS.find((t) => t.name === name);
          if (!tool) return rpcError(m.id, -32602, `Unknown tool: ${name}`);
          try {
            const out = await tool.run((m.params?.arguments as Record<string, unknown>) ?? {}, { get, webUrl });
            return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false } };
          } catch (e) {
            const text =
              e instanceof z.ZodError
                ? `Invalid arguments: ${e.issues.map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; ')}`
                : e instanceof ToolError
                  ? e.message
                  : 'The tool failed on the server. Try again shortly.';
            return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text }], isError: true } };
          }
        }
        default:
          return rpcError(m.id, -32601, `Method not found: ${m.method}`);
      }
    };

    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map(handle))).filter((x) => x !== null);
      return out.length ? c.json(out) : c.body(null, 202);
    }
    const out = await handle(body);
    return out === null ? c.body(null, 202) : c.json(out);
  });

  return r;
}
