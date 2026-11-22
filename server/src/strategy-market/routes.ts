/**
 * The Strategy Market's routes (2026-11-18). Each one is public or authenticated on purpose:
 *
 * PUBLIC (in `auth/middleware.ts` and mirrored in `src/data/publicPaths.ts`) — reads that hold nobody's money:
 *   GET  /market/strategies                 listings, filtered (kind, verdict, KPI floors) and sorted
 *   GET  /market/strategies/stats           the market in counts: listed, backtests, verdicts, anchors, subscribers
 *   GET  /market/strategies/:id             public stats, forward record, backtest summary and luck
 *   GET  /market/strategies/:id/verify      the chain recomputed and its Solana anchors read back
 *   A token on a public read is still honoured, so the AUTHOR sees their sealed rules on the detail route; a token that
 *   does not verify is treated as no token (the read is public either way).
 *
 * AUTHENTICATED — everything that writes, and everything about the caller:
 *   POST /strategies/compose, /strategies/backtest, /strategies/:id/list, /strategies/:id/unlist, /strategies/:id/fork
 *   POST /market/strategies/:id/subscribe, DELETE /market/strategies/:id/subscribe
 *   POST /market/strategies/:id/try         the listing's rules on another period and amount ("play with it"); stores nothing
 *   GET  /market/strategies/:id/subscribers who copies it: short wallets and agent names, never budgets
 *   GET  /me/subscriptions, /me/strategy-earnings, /me/market-strategies
 *   POST /me/strategy-fees/prepare-settlement, /me/strategy-fees/confirm-settlement
 *   PUT  /agents/:id/signal-budget, GET /agents/:id/signal-budget
 *
 * Sealed rules leave the server only through `store.view()`, which includes them for the author alone (or for anyone
 * once the author listed unsealed). Another person's draft reads as missing, never as forbidden.
 */
import { explorerTx } from '../solana/connection.js';
import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { one, query, tx } from '../db/index.js';
import { append } from '../audit/log.js';
import { requireUser } from '../auth/middleware.js';
import { devUserFor } from '../auth/devSession.js';
import { verifyToken } from '../auth/privy.js';
import { currentWallet, requireWallet } from '../routes/wallet-context.js';
import { RulesSchema, INSTRUMENT_KINDS, rulesCommitment, rulesHash, summarize, instrumentLabel, type Rules } from './rules.js';
import { compose, ComposeUnavailable } from './compose.js';
import { backtest, LeverageTooHigh, phoenixFacts, tryRun, type BacktestReport } from './backtest.js';
import { SeriesUnavailable } from './candles.js';
import { luckScore } from './luck.js';
import { appendSignal, verifyChain } from './chain.js';
import { checkAnchor, rpcHost } from './anchor.js';
import { activeClusterKey } from '../solana/clusters.js';
import { closeForUnlist } from './forward.js';
import { deliver } from './delivery.js';
import { accrueMonthly, prepareSettlement, settlementLegs, SettlementBlocked, verifySettlementTransfer, type SubscriptionRow } from './fees.js';
import { marketFeePct, pctOf, SetupRequired, splitFee, treasuryAddress, type FeeSplit } from './market-fee.js';
import { hireSweep, LimitsSchema, SignalBudgetInput } from './hire.js';
import {
  authorWallets,
  canSeeRules,
  insertStrategy,
  newStrategyId,
  recordVariant,
  signalsOf,
  statsOf,
  strategyById,
  subscriberCounts,
  variantsFor,
  view,
  walletShort,
  type Price,
  type StrategyRow,
} from './store.js';
import { sparkOf } from './report.js';

export const strategyMarketRoutes = new Hono();

/** Who is reading a public route, if they presented a session. Never throws: a public read is public. */
async function viewerOf(c: Context): Promise<string | undefined> {
  const set = c.get('user');
  if (set?.userId) return set.userId;
  const header = c.req.header('authorization');
  const bearer = header?.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) return undefined;
  const dev = devUserFor(bearer);
  if (dev) return dev.userId;
  try {
    return (await verifyToken(header)).userId;
  } catch {
    return undefined;
  }
}

/** The failures this module raises, each with its status and a sentence. */
function failure(c: Context, e: unknown) {
  if (e instanceof ComposeUnavailable) return c.json({ error: e.reason, detail: e.message }, e.status);
  if (e instanceof SeriesUnavailable) return c.json({ error: 'series_unavailable', detail: e.message }, 422);
  if (e instanceof LeverageTooHigh) return c.json({ error: 'leverage_over_venue_max', detail: e.message }, 422);
  if (e instanceof SettlementBlocked) return c.json({ error: 'settlement_blocked', detail: e.message }, 409);
  if (e instanceof SetupRequired) return c.json({ error: 'setup_required', detail: e.message }, 503);
  throw e;
}

const PriceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('monthly'), usdc: z.number().min(0).max(10_000) }).strict(),
  z.object({ kind: z.literal('performance'), pctOfProfit: z.number().min(0).max(50) }).strict(),
]);

async function mustOwnAgent(walletId: string | undefined, agentId: string | undefined): Promise<{ id: string; name: string } | null | 'missing'> {
  if (!agentId) return null;
  if (!walletId) return 'missing';
  const a = await one<{ id: string; name: string }>(`SELECT id, name FROM agents WHERE id = $1 AND wallet_id = $2 AND hired AND fired_at IS NULL`, [agentId, walletId]);
  return a ?? 'missing';
}

async function detail(row: StrategyRow, viewerUserId: string | undefined) {
  const [signals, counts, wallets] = await Promise.all([signalsOf(row.id), subscriberCounts([row.id]), authorWallets([row.author_user_id])]);
  return view(row, { viewerUserId, stats: statsOf(row, signals), subscribers: counts.get(row.id) ?? 0, authorWallet: wallets.get(row.author_user_id) });
}

/** The author's own strategy, or undefined for anyone else's (which reads as missing). */
async function ownStrategy(c: Context, id: string): Promise<{ row: StrategyRow; userId: string } | undefined> {
  const { userId } = requireUser(c);
  const row = await strategyById(id);
  if (!row || row.author_user_id !== userId) return undefined;
  return { row, userId };
}

const notFound = (c: Context) => c.json({ error: 'not_found', detail: 'No such strategy.' }, 404);

// ── Make ─────────────────────────────────────────────────────────────────────

const ComposeInput = z
  .object({
    prompt: z.string().trim().min(8).max(2000),
    /** Compose a variant of one of your own strategies (or of an unsealed listing): it joins that lineage. */
    parentId: z.string().max(40).optional(),
    /** One of your agents, when it is the one making this strategy. */
    agentId: z.string().max(80).optional(),
  })
  .strict();

strategyMarketRoutes.post('/strategies/compose', async (c) => {
  const { userId } = requireUser(c);
  const body = ComposeInput.parse(await c.req.json());
  const wallet = await currentWallet(c);
  const agent = await mustOwnAgent(wallet?.id, body.agentId);
  if (agent === 'missing') return c.json({ error: 'agent_not_found', detail: 'No hired agent with that id on your wallet.' }, 404);
  let parent: StrategyRow | undefined;
  if (body.parentId) {
    parent = await strategyById(body.parentId);
    const visible = parent && (parent.author_user_id === userId || (!parent.sealed && parent.first_listed_at));
    if (!parent || !visible) return parent?.first_listed_at ? c.json({ error: 'sealed', detail: 'A sealed strategy cannot be built on by anyone but its author.' }, 403) : notFound(c);
  }
  let composed;
  try {
    composed = await compose(body.prompt);
  } catch (e) {
    return failure(c, e);
  }
  const id = newStrategyId();
  const hash = rulesHash(composed.rules);
  const row = await insertStrategy({
    id,
    authorUserId: userId,
    authorAgentId: agent?.id ?? null,
    title: composed.title,
    rules: composed.rules,
    rulesHash: hash,
    summary: composed.summary,
    prompt: body.prompt,
    lineageId: parent?.lineage_id ?? id,
    parentId: parent?.id ?? null,
  });
  await recordVariant({ authorUserId: userId, lineageId: row.lineage_id, strategyId: id, instrument: row.instrument, timeframe: row.timeframe, rulesHash: hash, source: 'compose' });
  return c.json(
    {
      strategy: await detail(row, userId),
      rules: composed.rules,
      title: composed.title,
      summary: composed.summary,
      model: composed.model,
      executed: false,
      next: 'Nothing was traded. Backtest it with POST /strategies/backtest {strategyId}.',
    },
    201,
  );
});

const BacktestInput = z
  .object({
    strategyId: z.string().max(40).optional(),
    rules: z.unknown().optional(),
    title: z.string().trim().min(1).max(60).optional(),
  })
  .strict()
  .refine((b) => b.strategyId || b.rules, 'Send a strategyId, rules, or both.');

/**
 * Shares its path with the DCA and grid replay in `routes/extra.ts` (`{kind, symbol, lookback}`), which the app already
 * calls. This router is mounted first and answers only a Strategy Market body (`strategyId` or `rules`); anything else
 * goes on to that route untouched. Hono caches the parsed body, so the next handler reads it again.
 */
strategyMarketRoutes.post('/strategies/backtest', async (c, next) => {
  const raw = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || typeof raw !== 'object' || (!('strategyId' in raw) && !('rules' in raw))) return next();
  const { userId } = requireUser(c);
  const body = BacktestInput.parse(raw);
  const rules: Rules | undefined = body.rules === undefined ? undefined : RulesSchema.parse(body.rules);
  let row: StrategyRow;
  if (body.strategyId) {
    const own = await ownStrategy(c, body.strategyId);
    if (!own) return notFound(c);
    row = own.row;
    if (rules && rulesHash(rules) !== row.rules_hash) {
      // A listing's rules are its commitment: once listed they are fixed, and a change is a fork.
      if (row.first_listed_at) {
        return c.json({ error: 'listed_rules_are_fixed', detail: 'This strategy has been listed, so its rules cannot change. Fork it to try a variant.' }, 409);
      }
      row = (await one<StrategyRow>(
        `UPDATE market_strategies SET rules = $2, rules_hash = $3, summary = $4, instrument_kind = $5, instrument = $6, timeframe = $7,
            title = COALESCE($8, title), updated_at = now() WHERE id = $1 RETURNING *`,
        [row.id, JSON.stringify(rules), rulesHash(rules), summarize(rules), rules.instrument.kind, instrumentLabel(rules.instrument), rules.timeframe, body.title ?? null],
      ))!;
    }
  } else {
    const id = newStrategyId();
    row = await insertStrategy({
      id,
      authorUserId: userId,
      title: body.title ?? `${instrumentLabel(rules!.instrument)} ${rules!.timeframe} ${rules!.side}`,
      rules: rules!,
      rulesHash: rulesHash(rules!),
      summary: summarize(rules!),
      lineageId: id,
    });
  }
  // This variant counts towards its own deflation: it is one of the trials.
  const prior = await variantsFor(row);
  const variantsTried = prior.hashes.size + (prior.hashes.has(row.rules_hash) ? 0 : 1);
  let report: BacktestReport;
  try {
    report = await backtest(row.rules, { variantsTried, trialSharpes: prior.sharpes });
  } catch (e) {
    await recordVariant({ authorUserId: userId, lineageId: row.lineage_id, strategyId: row.id, instrument: row.instrument, timeframe: row.timeframe, rulesHash: row.rules_hash, source: 'backtest' });
    return failure(c, e);
  }
  await recordVariant({
    authorUserId: userId,
    lineageId: row.lineage_id,
    strategyId: row.id,
    instrument: row.instrument,
    timeframe: row.timeframe,
    rulesHash: row.rules_hash,
    source: 'backtest',
    sharpe: report.metrics.sr,
    periods: report.metrics.T,
  });
  row = (await one<StrategyRow>(
    `UPDATE market_strategies SET backtest = $2, backtest_rules_hash = rules_hash, backtested_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
    [row.id, JSON.stringify(report)],
  ))!;
  return c.json({ strategy: await detail(row, userId), backtest: report, luck: report.luck, executed: false });
});

// ── Prove: list, unlist, fork ────────────────────────────────────────────────

const ListInput = z
  .object({
    price: PriceSchema,
    sealed: z.boolean().default(true),
    title: z.string().trim().min(1).max(60).optional(),
    about: z.string().trim().max(280).optional(),
  })
  .strict();

strategyMarketRoutes.post('/strategies/:id/list', async (c) => {
  const body = ListInput.parse(await c.req.json());
  const own = await ownStrategy(c, c.req.param('id'));
  if (!own) return notFound(c);
  let row = own.row;
  if (row.status === 'listed') return c.json({ error: 'already_listed', detail: 'It is already listed.' }, 409);
  if (!row.backtest || row.backtest_rules_hash !== row.rules_hash) {
    return c.json({ error: 'backtest_required', detail: 'Backtest these exact rules before listing them.' }, 409);
  }
  if (row.rules.instrument.kind === 'perp') {
    try {
      const facts = await phoenixFacts(row.rules.instrument.market);
      if (row.rules.leverage > facts.maxLeverage) {
        return c.json({ error: 'leverage_over_venue_max', detail: `Phoenix now allows at most ${facts.maxLeverage}x on ${row.rules.instrument.market}.` }, 422);
      }
    } catch (e) {
      return failure(c, e);
    }
  }
  // The luck score again, now: the author may have tried more variants since this backtest ran.
  const variants = await variantsFor(row);
  const m = row.backtest.metrics;
  const luck = luckScore({ sr: m.sr, T: m.T, skew: m.skew, kurtosis: m.kurtosis, trades: m.trades, variantsTried: variants.count, trialSharpes: variants.sharpes, oosReturn: row.backtest.walkForward.outOfSample.totalReturnPct });
  const salt = row.salt ?? randomBytes(32).toString('hex');
  const commitment = rulesCommitment(row.rules, salt);
  const result = await tx(async (client) => {
    const updated = await client.query<StrategyRow>(
      `UPDATE market_strategies SET status = 'listed', sealed = $2, price = $3, salt = $4, commitment = $5, title = COALESCE($6, title),
          about = COALESCE($7, about), backtest = jsonb_set(backtest, '{luck}', $8::jsonb), listed_at = now(),
          first_listed_at = COALESCE(first_listed_at, now()), unlisted_at = NULL,
          forward_state = '{}'::jsonb, updated_at = now()
        WHERE id = $1 AND status <> 'listed' RETURNING *`,
      [row.id, body.sealed, JSON.stringify(body.price), salt, commitment, body.title ?? null, body.about ?? null, JSON.stringify(luck)],
    );
    if (!updated.rows[0]) return null;
    await appendSignal(client, row.id, 'listed', {
      instrument: row.instrument,
      timeframe: row.timeframe,
      side: row.rules.side,
      leverage: row.rules.leverage,
      sealed: body.sealed,
      price: body.price,
      rulesCommitment: commitment,
      backtest: { verdict: luck.verdict, deflatedSharpe: luck.deflatedSharpe, variantsTried: luck.variantsTried, oosReturn: luck.oosReturn, totalReturnPct: m.totalReturnPct },
    });
    return updated.rows[0];
  });
  if (!result) return c.json({ error: 'already_listed', detail: 'It is already listed.' }, 409);
  row = result;
  return c.json({ strategy: await detail(row, own.userId) });
});

strategyMarketRoutes.post('/strategies/:id/unlist', async (c) => {
  const own = await ownStrategy(c, c.req.param('id'));
  if (!own) return notFound(c);
  if (own.row.status !== 'listed') return c.json({ error: 'not_listed', detail: 'It is not listed.' }, 409);
  let exit: Record<string, unknown> | null = null;
  try {
    exit = await closeForUnlist(own.row);
  } catch (e) {
    return c.json({ error: 'no_live_price', detail: `It holds a position, and closing it needs a live price: ${e instanceof Error ? e.message : String(e)}` }, 503);
  }
  const written = await tx(async (client) => {
    const sigs = [];
    if (exit) sigs.push(await appendSignal(client, own.row.id, 'exit', exit as { instrument: string }));
    sigs.push(await appendSignal(client, own.row.id, 'unlisted', { instrument: own.row.instrument }));
    await client.query(
      `UPDATE market_strategies SET status = 'unlisted', unlisted_at = now(), forward_state = forward_state || '{"position":null}'::jsonb, updated_at = now() WHERE id = $1`,
      [own.row.id],
    );
    return sigs;
  });
  const row = (await strategyById(own.row.id))!;
  for (const s of written) await deliver(row, s);
  const cancelled = await query<{ id: string; subscriber_wallet_id: string }>(
    `UPDATE strategy_subscriptions SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'unlisted' WHERE strategy_id = $1 AND status = 'active' RETURNING id, subscriber_wallet_id`,
    [row.id],
  );
  for (const s of cancelled) {
    await append({ walletId: s.subscriber_wallet_id, agent: 'Strategy Market', action: `${row.title} was unlisted`, detail: 'Its creator unlisted it, so your subscription ended and no more signals will come.', kind: 'risk', payload: { source: 'strategy-market', strategyId: row.id, subscriptionId: s.id } });
  }
  return c.json({ strategy: await detail(row, own.userId), subscriptionsEnded: cancelled.length });
});

strategyMarketRoutes.post('/strategies/:id/fork', async (c) => {
  const { userId } = requireUser(c);
  const body = z.object({ title: z.string().trim().min(1).max(60).optional() }).strict().parse(await c.req.json().catch(() => ({})));
  const src = await strategyById(c.req.param('id'));
  if (!src) return notFound(c);
  if (src.author_user_id !== userId) {
    if (!src.first_listed_at) return notFound(c);
    if (src.sealed) return c.json({ error: 'sealed', detail: 'Sealed strategies can only be forked by their author.' }, 403);
  }
  const id = newStrategyId();
  const row = await insertStrategy({
    id,
    authorUserId: userId,
    title: body.title ?? `${src.title} (fork)`.slice(0, 60),
    rules: src.rules,
    rulesHash: src.rules_hash,
    summary: src.summary,
    lineageId: src.lineage_id,
    parentId: src.id,
  });
  await recordVariant({ authorUserId: userId, lineageId: row.lineage_id, strategyId: id, instrument: row.instrument, timeframe: row.timeframe, rulesHash: row.rules_hash, source: 'fork' });
  return c.json({ strategy: await detail(row, userId) }, 201);
});

// ── Public reads ─────────────────────────────────────────────────────────────

const SORTS = [
  'forward_return',
  'deflated_sharpe',
  'days_live',
  'subscribers',
  'drawdown',
  'backtest_return',
  'sharpe',
  'win_rate',
  'profit_factor',
  'trades',
  'newest',
] as const;
const optNum = (min: number, max: number) => z.coerce.number().min(min).max(max).optional();
const ListQuery = z.object({
  kind: z.enum(INSTRUMENT_KINDS).optional(),
  instrument: z.string().trim().max(20).optional(),
  verdict: z.enum(['robust', 'fragile', 'likely luck']).optional(),
  sort: z.enum(SORTS).default('deflated_sharpe'),
  /** KPI floors and ceilings on the backtest, as a buyer would filter them. */
  minSharpe: optNum(-100, 100),
  maxDrawdown: optNum(0, 100),
  minTrades: optNum(0, 100_000),
  minWinRate: optNum(0, 100),
  minReturn: optNum(-100, 1_000_000),
  sealed: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

strategyMarketRoutes.get('/market/strategies', async (c) => {
  const q = ListQuery.parse(c.req.query());
  const viewer = await viewerOf(c);
  const rows = await query<StrategyRow>(
    `SELECT * FROM market_strategies WHERE status = 'listed' AND chain = current_setting('xorr.chain_key')
       AND ($1::text IS NULL OR instrument_kind = $1) AND ($2::text IS NULL OR upper(instrument) = upper($2))
       AND ($3::text IS NULL OR backtest->'luck'->>'verdict' = $3)`,
    [q.kind ?? null, q.instrument ?? null, q.verdict ?? null],
  );
  const ids = rows.map((r) => r.id);
  const [counts, wallets, sigs] = await Promise.all([
    subscriberCounts(ids),
    authorWallets([...new Set(rows.map((r) => r.author_user_id))]),
    ids.length
      ? query<{ strategy_id: string; seq: number; kind: string; at: Date; body: Record<string, unknown> }>(
          `SELECT strategy_id, seq, kind, at, body FROM strategy_signals WHERE strategy_id = ANY($1) ORDER BY strategy_id, seq`,
          [ids],
        )
      : Promise.resolve([]),
  ]);
  const bySid = new Map<string, { seq: number; kind: string; at: string; body: Record<string, unknown> }[]>();
  for (const s of sigs) {
    const list = bySid.get(s.strategy_id) ?? [];
    list.push({ seq: s.seq, kind: s.kind, at: new Date(s.at).toISOString(), body: s.body });
    bySid.set(s.strategy_id, list);
  }
  const all = rows.map((r) => {
    const v = view(r, { viewerUserId: viewer, stats: statsOf(r, bySid.get(r.id) ?? []), subscribers: counts.get(r.id) ?? 0, authorWallet: wallets.get(r.author_user_id) });
    // The list carries the curve's shape and the headline KPIs, not every point of the backtest; the detail route has the rest.
    const b = v.backtest;
    return {
      ...v,
      backtest: b
        ? {
            metrics: b.metrics,
            range: b.range,
            source: b.source,
            profitFactor: b.tradeStats?.profitFactor ?? null,
            spark: sparkOf(b.equity.map(([, e]) => e)),
          }
        : null,
    };
  });
  const needle = q.q?.toLowerCase();
  const views = all.filter((v) => {
    const m = v.backtest?.metrics;
    if (q.sealed && String(v.sealed) !== q.sealed) return false;
    if (needle && ![v.title, v.instrument.label, v.author.wallet ?? ''].some((s) => s.toLowerCase().includes(needle))) return false;
    if (q.minSharpe !== undefined && !(m && m.sharpe >= q.minSharpe)) return false;
    if (q.maxDrawdown !== undefined && !(m && m.maxDrawdownPct <= q.maxDrawdown)) return false;
    if (q.minTrades !== undefined && !(m && m.trades >= q.minTrades)) return false;
    if (q.minWinRate !== undefined && !(m && m.winRatePct >= q.minWinRate)) return false;
    if (q.minReturn !== undefined && !(m && m.totalReturnPct >= q.minReturn)) return false;
    return true;
  });
  const key: Record<(typeof SORTS)[number], (v: (typeof views)[number]) => number> = {
    forward_return: (v) => v.forward.returnPct,
    deflated_sharpe: (v) => v.luck?.deflatedSharpe ?? -1,
    days_live: (v) => v.forward.daysLive,
    subscribers: (v) => v.subscribers,
    // Shallowest first.
    drawdown: (v) => -Math.max(v.forward.maxDrawdownPct, v.backtest?.metrics.maxDrawdownPct ?? 0),
    backtest_return: (v) => v.backtest?.metrics.totalReturnPct ?? -Infinity,
    sharpe: (v) => v.backtest?.metrics.sharpe ?? -Infinity,
    win_rate: (v) => v.backtest?.metrics.winRatePct ?? -Infinity,
    profit_factor: (v) => v.backtest?.profitFactor ?? -Infinity,
    trades: (v) => v.backtest?.metrics.trades ?? -Infinity,
    newest: (v) => (v.firstListedAt ? Date.parse(v.firstListedAt) : 0),
  };
  views.sort((a, b) => key[q.sort](b) - key[q.sort](a) || a.id.localeCompare(b.id));
  return c.json({
    total: views.length,
    listed: all.length,
    sort: q.sort,
    filters: {
      kind: q.kind ?? null,
      instrument: q.instrument ?? null,
      verdict: q.verdict ?? null,
      minSharpe: q.minSharpe ?? null,
      maxDrawdown: q.maxDrawdown ?? null,
      minTrades: q.minTrades ?? null,
      minWinRate: q.minWinRate ?? null,
      minReturn: q.minReturn ?? null,
      sealed: q.sealed ?? null,
      q: q.q ?? null,
    },
    strategies: views.slice(q.offset, q.offset + q.limit),
  });
});

/**
 * The market in numbers, for the header of the browse screens: how much was tested, how much survived, what is sealed
 * and anchored. Counts only; every one is a row the database holds on this chain.
 */
strategyMarketRoutes.get('/market/strategies/stats', async (c) => {
  const [m, v, a, s] = await Promise.all([
    one<{ listed: number; sealed: number; robust: number; fragile: number; luck: number; drafts: number; tested: number }>(
      `SELECT count(*) FILTER (WHERE status = 'listed')::int AS listed,
              count(*) FILTER (WHERE status = 'listed' AND sealed)::int AS sealed,
              count(*) FILTER (WHERE status = 'listed' AND backtest->'luck'->>'verdict' = 'robust')::int AS robust,
              count(*) FILTER (WHERE status = 'listed' AND backtest->'luck'->>'verdict' = 'fragile')::int AS fragile,
              count(*) FILTER (WHERE status = 'listed' AND backtest->'luck'->>'verdict' = 'likely luck')::int AS luck,
              count(*) FILTER (WHERE status <> 'listed')::int AS drafts,
              count(*) FILTER (WHERE backtest IS NOT NULL)::int AS tested
         FROM market_strategies WHERE chain = current_setting('xorr.chain_key')`,
    ),
    one<{ variants: number; swept: number }>(
      `SELECT (SELECT count(*)::int FROM strategy_variants v JOIN market_strategies m ON m.id = v.strategy_id
                WHERE m.chain = current_setting('xorr.chain_key')) AS variants,
              COALESCE((SELECT sum((backtest->'walkForward'->>'variantsSwept')::int)::int FROM market_strategies
                WHERE chain = current_setting('xorr.chain_key') AND backtest IS NOT NULL), 0) AS swept`,
    ),
    one<{ anchors: number; signals: number }>(
      `SELECT (SELECT count(*)::int FROM strategy_anchors a JOIN market_strategies m ON m.id = a.strategy_id
                WHERE m.chain = current_setting('xorr.chain_key')) AS anchors,
              (SELECT count(*)::int FROM strategy_signals g JOIN market_strategies m ON m.id = g.strategy_id
                WHERE m.chain = current_setting('xorr.chain_key')) AS signals`,
    ),
    one<{ subscribers: number }>(
      `SELECT count(*)::int AS subscribers FROM strategy_subscriptions s JOIN market_strategies m ON m.id = s.strategy_id
        WHERE s.status = 'active' AND m.chain = current_setting('xorr.chain_key')`,
    ),
  ]);
  return c.json({
    listed: m?.listed ?? 0,
    sealed: m?.sealed ?? 0,
    verdicts: { robust: m?.robust ?? 0, fragile: m?.fragile ?? 0, likelyLuck: m?.luck ?? 0 },
    drafts: m?.drafts ?? 0,
    /** Rule sets backtested on real bars, plus the walk-forward variants swept around them. */
    backtests: (m?.tested ?? 0) + (v?.swept ?? 0),
    /** Every version anyone composed, backtested or forked: the "tries" the luck score counts. */
    variantsTried: v?.variants ?? 0,
    signals: a?.signals ?? 0,
    anchors: a?.anchors ?? 0,
    subscribers: s?.subscribers ?? 0,
  });
});

strategyMarketRoutes.get('/market/strategies/:id', async (c) => {
  const viewer = await viewerOf(c);
  const row = await strategyById(c.req.param('id'));
  // A draft is its author's alone.
  if (!row || (!row.first_listed_at && row.author_user_id !== viewer)) return notFound(c);
  const signals = await signalsOf(row.id);
  const v = await detail(row, viewer);
  return c.json({ ...v, signals: signals.map(({ seq, kind, at, body, hash }) => ({ seq, kind, at, body, hash })) });
});

strategyMarketRoutes.get('/market/strategies/:id/verify', async (c) => {
  const row = await strategyById(c.req.param('id'));
  if (!row || !row.first_listed_at) return notFound(c);
  const signals = await signalsOf(row.id);
  const chain = verifyChain(row.id, signals.map((s) => ({ seq: s.seq, body: s.body as never, prev_hash: s.prev_hash, hash: s.hash })));
  const anchors = await query<{ seq: number; signature: string; cluster: string; signer: string; memo: string; head: string; slot: string | null; genesis_hash: string | null; at: Date }>(
    `SELECT seq, signature, cluster, signer, memo, head, slot, genesis_hash, at FROM strategy_anchors WHERE strategy_id = $1 ORDER BY seq DESC, at DESC, id DESC LIMIT 20`,
    [row.id],
  );
  const hashAt = new Map(signals.map((s) => [s.seq, s.hash]));
  const checks = [];
  // Each anchor carries its explorer link, built from the cluster it was written to, so clients never guess it.
  for (const a of anchors)
    checks.push({
      ...(await checkAnchor(a, row.id, hashAt.get(a.seq))),
      recordedAt: new Date(a.at).toISOString(),
      explorerUrl: explorerTx(a.signature),
    });
  // A found anchor that disagrees is evidence; one this cluster cannot find (reset, pruned, elsewhere) proves nothing
  // either way. The newest anchor that matches commits to every signal up to its seq, so one is enough.
  const mismatched = checks.filter((x) => x.status === 'mismatch');
  const matched = checks.filter((x) => x.status === 'match');
  const latestAnchored = matched[0]?.seq ?? 0;
  const anchorState = checks.length === 0 ? 'none' : mismatched.length > 0 ? 'mismatch' : matched.length > 0 ? 'verified' : 'unfindable';
  const ok = chain.ok && (anchorState === 'none' || anchorState === 'verified');
  // Older anchors that can no longer be read are listed in `anchors`; the newest one is worth a sentence.
  const newestNote = anchorState === 'verified' && checks[0]!.status !== 'match' ? ` The newest anchor, at signal ${checks[0]!.seq}, could not be read back: ${checks[0]!.detail}` : '';
  return c.json({
    strategyId: row.id,
    ok,
    anchorState,
    cluster: { key: activeClusterKey(), rpcHost: rpcHost() },
    verdict: !chain.ok
      ? `The chain is broken at signal ${chain.brokenAt}: ${chain.reason}.`
      : anchorState === 'none'
        ? `All ${chain.length} signals hash correctly from genesis; none is anchored on Solana yet.`
        : anchorState === 'mismatch'
          ? `An anchor on Solana does not match the chain held here: signal ${mismatched[0]!.seq}. ${mismatched[0]!.detail}`
          : anchorState === 'unfindable'
            ? `All ${chain.length} signals hash correctly from genesis, but no anchor can be read back. ${checks[0]!.detail}`
            : `All ${chain.length} signals hash correctly from genesis, and the chain matches its Solana anchor at signal ${latestAnchored}${chain.length > latestAnchored ? ` (${chain.length - latestAnchored} written since)` : ''}.${newestNote}`,
    chain,
    rulesCommitment: row.commitment,
    anchors: checks,
    method: {
      genesis: 'sha256("xorr-strategy-market:genesis:" + strategyId)',
      hash: 'sha256(canonicalJSON([prevHash, body])), canonical JSON = object keys sorted at every level',
      anchor: 'an SPL Memo "xorr-strategy-market:v1:<strategyId>:<seq>:<hash>" signed by the executor delegate key',
    },
    signals: signals.map(({ seq, kind, at, body, prev_hash, hash }) => ({ seq, kind, at, body, prevHash: prev_hash, hash })),
  });
});

const TryInput = z
  .object({
    days: z.number().int().min(7).max(730),
    startUsdc: z.number().min(10).max(1_000_000),
  })
  .strict();

/**
 * Play with a listing: its own rules replayed on the period and starting amount you pick, on real bars. Nothing is
 * stored, and it is not a variant: the rules are the author's, unchanged. A sealed listing keeps its rules sealed here
 * too: the trades come back as side, result and length only, without the dates and prices that would trace the rules.
 */
strategyMarketRoutes.post('/market/strategies/:id/try', async (c) => {
  const { userId } = requireUser(c);
  const body = TryInput.parse(await c.req.json());
  const row = await strategyById(c.req.param('id'));
  if (!row || (!row.first_listed_at && row.author_user_id !== userId)) return notFound(c);
  let report;
  try {
    report = await tryRun(row.rules, { days: body.days, startUsdc: body.startUsdc });
  } catch (e) {
    return failure(c, e);
  }
  const open = canSeeRules(row, userId);
  return c.json({
    strategyId: row.id,
    sealed: !open,
    ...report,
    trades: open
      ? report.trades
      : report.trades.map((t) => ({ side: t.side, exit: t.exit, bars: t.bars, netPct: t.netPct })),
    executed: false,
  });
});

strategyMarketRoutes.get('/market/strategies/:id/subscribers', async (c) => {
  const { userId } = requireUser(c);
  const row = await strategyById(c.req.param('id'));
  if (!row || (!row.first_listed_at && row.author_user_id !== userId)) return notFound(c);
  const subs = await query<{ subscriber_user_id: string; agent_name: string | null; address: string | null; started_at: Date }>(
    `SELECT s.subscriber_user_id, a.name AS agent_name, w.address, s.started_at
       FROM strategy_subscriptions s
       LEFT JOIN agents a ON a.id = s.agent_id
       LEFT JOIN wallets w ON w.id = s.subscriber_wallet_id
      WHERE s.strategy_id = $1 AND s.status = 'active' ORDER BY s.started_at ASC LIMIT 200`,
    [row.id],
  );
  return c.json({
    strategyId: row.id,
    total: subs.length,
    agents: subs.filter((s) => s.agent_name !== null).length,
    subscribers: subs.map((s) => ({
      wallet: walletShort(s.address),
      agent: s.agent_name,
      since: new Date(s.started_at).toISOString(),
      isYou: s.subscriber_user_id === userId,
    })),
  });
});

// ── The caller's own ─────────────────────────────────────────────────────────

strategyMarketRoutes.get('/me/market-strategies', async (c) => {
  const { userId } = requireUser(c);
  const rows = await query<StrategyRow>(
    `SELECT * FROM market_strategies WHERE author_user_id = $1 AND chain = current_setting('xorr.chain_key') ORDER BY updated_at DESC LIMIT 200`,
    [userId],
  );
  const out = [];
  for (const r of rows) out.push(await detail(r, userId));
  return c.json({ strategies: out });
});

// ── Sell and hire ────────────────────────────────────────────────────────────

const SubscribeInput = z
  .object({
    budgetUsdc: z.number().positive().max(1_000_000),
    limits: LimitsSchema.default({}),
    agentId: z.string().max(80).optional(),
    autoExecute: z.boolean().default(false),
  })
  .strict();

strategyMarketRoutes.post('/market/strategies/:id/subscribe', async (c) => {
  const { userId } = requireUser(c);
  const w = await requireWallet(c);
  const body = SubscribeInput.parse(await c.req.json());
  const row = await strategyById(c.req.param('id'));
  if (!row || !row.first_listed_at) return notFound(c);
  if (row.status !== 'listed') return c.json({ error: 'not_listed', detail: 'It is not listed right now.' }, 409);
  if (row.author_user_id === userId) return c.json({ error: 'own_strategy', detail: 'You cannot subscribe to your own strategy.' }, 409);
  const agent = await mustOwnAgent(w.id, body.agentId);
  if (agent === 'missing') return c.json({ error: 'agent_not_found', detail: 'No hired agent with that id on your wallet.' }, 404);
  if (body.limits.kinds && !body.limits.kinds.includes(row.instrument_kind)) {
    return c.json({ error: 'kind_not_allowed', detail: `It trades ${row.instrument_kind}, which your limits leave out.` }, 409);
  }
  if (body.limits.maxLeverage !== undefined && row.rules.leverage > body.limits.maxLeverage) {
    return c.json({ error: 'leverage_over_limit', detail: `It trades at ${row.rules.leverage}x, over your ${body.limits.maxLeverage}x maximum.` }, 409);
  }
  const sub = await tx(async (client) => {
    const res = await client.query<SubscriptionRow>(
      `INSERT INTO strategy_subscriptions (id, strategy_id, subscriber_user_id, subscriber_wallet_id, agent_id, budget_usdc, limits, auto_execute, price)
       VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING *`,
      [row.id, userId, w.id, agent?.id ?? null, body.budgetUsdc, JSON.stringify(body.limits), body.autoExecute, JSON.stringify(row.price)],
    );
    const s = res.rows[0];
    if (s) await accrueMonthly(client, s, row.author_user_id);
    return s;
  });
  if (!sub) return c.json({ error: 'already_subscribed', detail: 'You already follow this strategy with that wallet and agent.' }, 409);
  await append({
    walletId: w.id,
    agent: agent?.name ?? 'Strategy Market',
    action: `Subscribed to ${row.title}`,
    detail: `${agent ? `${agent.name} follows` : 'You follow'} ${row.title} with a $${body.budgetUsdc.toFixed(2)} budget. ${body.autoExecute ? 'Spot signals run inside your existing permission and limits; anything they refuse is proposed instead.' : 'Every signal is proposed for your approval.'}`,
    kind: 'risk',
    payload: { source: 'strategy-market', strategyId: row.id, subscriptionId: sub.id },
  });
  return c.json({ subscription: subscriptionView(sub, row) }, 201);
});

strategyMarketRoutes.delete('/market/strategies/:id/subscribe', async (c) => {
  requireUser(c);
  const w = await requireWallet(c);
  const agentId = c.req.query('agentId') ?? null;
  const ended = await query<SubscriptionRow>(
    `UPDATE strategy_subscriptions SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'unsubscribed'
      WHERE strategy_id = $1 AND subscriber_wallet_id = $2 AND COALESCE(agent_id, '') = COALESCE($3, '') AND status = 'active' RETURNING *`,
    [c.req.param('id'), w.id, agentId],
  );
  if (ended.length === 0) return c.json({ error: 'not_subscribed', detail: 'No active subscription to that strategy here.' }, 404);
  const row = await strategyById(c.req.param('id'));
  await append({
    walletId: w.id,
    agent: 'Strategy Market',
    action: `Unsubscribed from ${row?.title ?? 'a strategy'}`,
    detail: 'No more signals will come from it. Anything bought on its signals stays in your wallet, unmanaged.',
    kind: 'risk',
    payload: { source: 'strategy-market', strategyId: c.req.param('id'), subscriptionId: ended[0]!.id },
  });
  return c.json({ ok: true, subscription: subscriptionView(ended[0]!, row) });
});

function subscriptionView(s: SubscriptionRow, row: StrategyRow | undefined) {
  return {
    id: s.id,
    strategyId: s.strategy_id,
    strategyTitle: row?.title ?? null,
    instrument: row ? { kind: row.instrument_kind, label: row.instrument } : null,
    agentId: s.agent_id,
    budgetUsdc: Number(s.budget_usdc),
    limits: s.limits,
    autoExecute: s.auto_execute,
    price: s.price,
    marketFeePct: marketFeePct(),
    status: s.status,
    paperPnlUsdc: Number(s.paper_pnl_usdc),
    startedAt: new Date(s.started_at).toISOString(),
    cancelledAt: s.cancelled_at ? new Date(s.cancelled_at).toISOString() : null,
    cancelReason: s.cancel_reason,
  };
}

strategyMarketRoutes.get('/me/subscriptions', async (c) => {
  const { userId } = requireUser(c);
  const status = z.enum(['active', 'cancelled', 'all']).default('active').parse(c.req.query('status') ?? undefined);
  const subs = await query<SubscriptionRow>(
    `SELECT * FROM strategy_subscriptions WHERE subscriber_user_id = $1 AND ($2 = 'all' OR status = $2) ORDER BY started_at DESC LIMIT 200`,
    [userId, status],
  );
  const out = [];
  for (const s of subs) {
    const row = await strategyById(s.strategy_id);
    const deliveries = await query<{ seq: number; outcome: string; detail: string; proposal_id: string | null; usd: string | null; signature: string | null; pnl_usdc: string | null; at: Date }>(
      `SELECT seq, outcome, detail, proposal_id, usd, signature, pnl_usdc, at FROM strategy_deliveries WHERE subscription_id = $1 ORDER BY seq DESC LIMIT 20`,
      [s.id],
    );
    const fees = await one<{ owed: string; settled: string }>(
      `SELECT COALESCE(sum(usdc) FILTER (WHERE status = 'accrued'), 0) AS owed, COALESCE(sum(usdc) FILTER (WHERE status = 'settled'), 0) AS settled FROM strategy_fees WHERE subscription_id = $1`,
      [s.id],
    );
    out.push({
      ...subscriptionView(s, row),
      strategy: row ? await detail(row, userId) : null,
      fees: { owedUsdc: Number(fees?.owed ?? 0), settledUsdc: Number(fees?.settled ?? 0) },
      deliveries: deliveries.map((d) => ({ seq: d.seq, outcome: d.outcome, detail: d.detail, proposalId: d.proposal_id, usd: d.usd === null ? null : Number(d.usd), signature: d.signature, pnlUsdc: d.pnl_usdc === null ? null : Number(d.pnl_usdc), at: new Date(d.at).toISOString() })),
    });
  }
  return c.json({ subscriptions: out });
});

const r6 = (n: number) => Number(n.toFixed(6));

strategyMarketRoutes.get('/me/strategy-earnings', async (c) => {
  const { userId } = requireUser(c);
  const pct = marketFeePct();
  // Each fee row's marketplace share is the one recorded when it accrued; a row from before that was recorded uses today's.
  const asCreator = await query<{ strategy_id: string; title: string; kind: string; accrued: string; settled: string; market_fee: string; subscribers: number }>(
    `SELECT m.id AS strategy_id, m.title, f.kind,
            COALESCE(sum(f.usdc) FILTER (WHERE f.status = 'accrued'), 0) AS accrued,
            COALESCE(sum(f.usdc) FILTER (WHERE f.status = 'settled'), 0) AS settled,
            COALESCE(sum(f.usdc * COALESCE((f.basis->>'marketFeePct')::numeric, $2) / 100), 0) AS market_fee,
            (SELECT count(*)::int FROM strategy_subscriptions s WHERE s.strategy_id = m.id AND s.status = 'active') AS subscribers
       FROM market_strategies m JOIN strategy_fees f ON f.strategy_id = m.id
      WHERE m.author_user_id = $1 GROUP BY m.id, m.title, f.kind ORDER BY m.title`,
    [userId, pct],
  );
  const owed = await query<{ id: string; strategy_id: string; title: string; kind: string; period: string; usdc: string; status: string; basis: unknown; created_at: Date }>(
    `SELECT f.id, f.strategy_id, m.title, f.kind, f.period, f.usdc, f.status, f.basis, f.created_at
       FROM strategy_fees f JOIN market_strategies m ON m.id = f.strategy_id
       JOIN wallets w ON w.id = f.subscriber_wallet_id
      WHERE w.user_id = $1 ORDER BY f.created_at DESC LIMIT 200`,
    [userId],
  );
  const creatorRows = asCreator.map((r) => {
    const gross = r6(Number(r.accrued) + Number(r.settled));
    const marketFee = r6(Math.min(gross, Number(r.market_fee)));
    return {
      strategyId: r.strategy_id,
      title: r.title,
      kind: r.kind,
      accruedUsdc: Number(r.accrued),
      settledUsdc: Number(r.settled),
      gross,
      marketFee,
      net: r6(gross - marketFee),
      subscribers: r.subscribers,
    };
  });
  const sum = (rows: { gross: number; marketFee: number; net: number }[]) => ({
    gross: r6(rows.reduce((a, r) => a + r.gross, 0)),
    marketFee: r6(rows.reduce((a, r) => a + r.marketFee, 0)),
    net: r6(rows.reduce((a, r) => a + r.net, 0)),
  });
  const subscriberRows = owed.map((f) => {
    const split = splitFee(Number(f.usdc), pctOf(f.basis, pct));
    return { id: f.id, strategyId: f.strategy_id, title: f.title, kind: f.kind, period: f.period, usdc: Number(f.usdc), gross: split.gross, marketFee: split.marketFee, net: split.net, marketFeePct: split.marketFeePct, status: f.status, at: new Date(f.created_at).toISOString() };
  });
  let treasuryConfigured = true;
  try {
    treasuryAddress();
  } catch {
    treasuryConfigured = false;
  }
  return c.json({
    marketFeePct: pct,
    treasuryConfigured,
    asCreator: {
      accruedUsdc: r6(asCreator.reduce((a, r) => a + Number(r.accrued), 0)),
      settledUsdc: r6(asCreator.reduce((a, r) => a + Number(r.settled), 0)),
      ...sum(creatorRows),
      byStrategy: creatorRows,
    },
    asSubscriber: {
      owedUsdc: r6(owed.filter((f) => f.status === 'accrued').reduce((a, f) => a + Number(f.usdc), 0)),
      fees: subscriberRows,
    },
    settlement: `Fees accrue here. Paying them is a USDC transfer you sign: POST /me/strategy-fees/prepare-settlement builds it unsigned, the creator's share to the creator and XORR's ${pct}% marketplace fee to its treasury, and nothing is ever sent for you.`,
  });
});

async function feesToSettle(walletId: string, ids: readonly string[]) {
  const fees = await query<{ id: string; usdc: string; creator_user_id: string; status: string; basis: unknown }>(
    `SELECT f.id, f.usdc, f.creator_user_id, f.status, f.basis FROM strategy_fees f WHERE f.id = ANY($1) AND f.subscriber_wallet_id = $2`,
    [ids, walletId],
  );
  if (fees.length !== ids.length) return { error: 'Some of those fees are not yours, or do not exist.' } as const;
  if (fees.some((f) => f.status !== 'accrued')) return { error: 'Some of those fees are already settled.' } as const;
  const creators = new Set(fees.map((f) => f.creator_user_id));
  if (creators.size !== 1) return { error: 'Settle one creator at a time: these fees are owed to more than one.' } as const;
  const creator = [...creators][0]!;
  const to = (await authorWallets([creator])).get(creator);
  if (!to) return { error: 'The creator has no wallet on file to be paid into.' } as const;
  const current = marketFeePct();
  const parts = fees.map((f) => splitFee(Number(f.usdc), pctOf(f.basis, current)));
  const gross = r6(parts.reduce((a, p) => a + p.gross, 0));
  const marketFee = r6(parts.reduce((a, p) => a + p.marketFee, 0));
  const split: FeeSplit = { gross, marketFee, net: r6(gross - marketFee), marketFeePct: gross > 0 ? r6((marketFee / gross) * 100) : current };
  return { split, to } as const;
}

const SettleInput = z.object({ feeIds: z.array(z.string().max(60)).min(1).max(50) }).strict();

strategyMarketRoutes.post('/me/strategy-fees/prepare-settlement', async (c) => {
  requireUser(c);
  const w = await requireWallet(c);
  const body = SettleInput.parse(await c.req.json());
  const plan = await feesToSettle(w.id, body.feeIds);
  if ('error' in plan) return c.json({ error: 'not_settleable', detail: plan.error }, 409);
  try {
    // The treasury is checked before anything is built: with it unset, settlement says so and prepares nothing.
    const treasury = plan.split.marketFee > 0 ? treasuryAddress() : null;
    return c.json(await prepareSettlement({ fromAddress: w.address, creatorAddress: plan.to, treasuryAddress: treasury, split: plan.split, feeIds: body.feeIds }));
  } catch (e) {
    return failure(c, e);
  }
});

strategyMarketRoutes.post('/me/strategy-fees/confirm-settlement', async (c) => {
  requireUser(c);
  const w = await requireWallet(c);
  const body = SettleInput.extend({ signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/) }).parse(await c.req.json());
  const plan = await feesToSettle(w.id, body.feeIds);
  if ('error' in plan) return c.json({ error: 'not_settleable', detail: plan.error }, 409);
  let legs;
  try {
    legs = settlementLegs(plan.split, plan.to, plan.split.marketFee > 0 ? treasuryAddress() : null);
  } catch (e) {
    return failure(c, e);
  }
  const check = await verifySettlementTransfer(body.signature, w.address, legs);
  if (!check.ok) return c.json({ error: 'transfer_not_found', detail: check.detail }, 409);
  await query(`UPDATE strategy_fees SET status = 'settled', settled_signature = $2 WHERE id = ANY($1) AND status = 'accrued'`, [body.feeIds, body.signature]);
  return c.json({ ok: true, settledUsdc: plan.split.gross, gross: plan.split.gross, marketFee: plan.split.marketFee, net: plan.split.net, signature: body.signature });
});

strategyMarketRoutes.put('/agents/:id/signal-budget', async (c) => {
  requireUser(c);
  const w = await requireWallet(c);
  const body = SignalBudgetInput.parse(await c.req.json());
  const agent = await mustOwnAgent(w.id, c.req.param('id'));
  if (!agent || agent === 'missing') return c.json({ error: 'not_found', detail: 'No hired agent with that id on your wallet.' }, 404);
  await query(
    `INSERT INTO agent_signal_budgets (agent_id, wallet_id, enabled, monthly_usdc, per_strategy_usdc, max_subscriptions, auto_execute, criteria, limits, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
     ON CONFLICT (agent_id) DO UPDATE SET enabled = EXCLUDED.enabled, monthly_usdc = EXCLUDED.monthly_usdc, per_strategy_usdc = EXCLUDED.per_strategy_usdc,
       max_subscriptions = EXCLUDED.max_subscriptions, auto_execute = EXCLUDED.auto_execute, criteria = EXCLUDED.criteria, limits = EXCLUDED.limits, updated_at = now()`,
    [agent.id, w.id, body.enabled, body.monthlyUsdc, body.perStrategyUsdc, body.maxSubscriptions, body.autoExecute, JSON.stringify(body.criteria), JSON.stringify(body.limits)],
  );
  await append({
    walletId: w.id,
    agent: agent.name,
    action: body.enabled ? 'Set a signal budget' : 'Paused its signal budget',
    detail: body.enabled
      ? `${agent.name} may spend up to $${body.monthlyUsdc.toFixed(2)} a month hiring strategies with a deflated Sharpe of at least ${body.criteria.minDeflatedSharpe} and drawdowns under ${body.criteria.maxDrawdown}%, $${body.perStrategyUsdc.toFixed(2)} each, at most ${body.maxSubscriptions}.`
      : `${agent.name} will not hire new strategies.`,
    kind: 'risk',
    payload: { source: 'strategy-market', agentId: agent.id },
  });
  // The first look now, so the owner sees what it hired without waiting for the sweep.
  const swept = body.enabled ? await hireSweep(true, agent.id) : undefined;
  return c.json({ agentId: agent.id, budget: body, swept: swept ?? null });
});

strategyMarketRoutes.get('/agents/:id/signal-budget', async (c) => {
  requireUser(c);
  const w = await requireWallet(c);
  const row = await one<Record<string, unknown>>(`SELECT * FROM agent_signal_budgets WHERE agent_id = $1 AND wallet_id = $2`, [c.req.param('id'), w.id]);
  if (!row) return c.json({ error: 'not_found', detail: 'This agent has no signal budget.' }, 404);
  const subs = await query<SubscriptionRow>(`SELECT * FROM strategy_subscriptions WHERE agent_id = $1 AND status = 'active'`, [c.req.param('id')]);
  // The listings an agent hired, so each subscription names its strategy instead of leaving the client to look it up.
  const listings = subs.length
    ? await query<StrategyRow>(`SELECT * FROM market_strategies WHERE id = ANY($1)`, [subs.map((s) => s.strategy_id)])
    : [];
  const byId = new Map(listings.map((l) => [l.id, l]));
  return c.json({
    agentId: row.agent_id,
    enabled: row.enabled,
    monthlyUsdc: Number(row.monthly_usdc),
    perStrategyUsdc: Number(row.per_strategy_usdc),
    maxSubscriptions: row.max_subscriptions,
    autoExecute: row.auto_execute,
    criteria: row.criteria,
    limits: row.limits,
    lastSweptAt: row.last_swept_at ? new Date(row.last_swept_at as string).toISOString() : null,
    subscriptions: subs.map((s) => subscriptionView(s, byId.get(s.strategy_id))),
  });
});

export type { Price };
