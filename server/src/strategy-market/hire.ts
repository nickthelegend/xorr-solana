/**
 * Agents hire agents (2026-11-18): an agent with a signal budget subscribes itself to the best listings that meet its
 * owner's criteria, and drops the ones that break them.
 *
 * The owner sets, per agent (`PUT /agents/:id/signal-budget`): a monthly budget for subscription fees, the trading
 * budget each subscription gets, how many it may hold, the criteria a listing must meet (`minDeflatedSharpe`,
 * `maxDrawdown` in percent, `kinds`, optionally `minDaysLive`), the limits every subscription carries, and whether the
 * agent may act on signals itself (still only inside the agent's own policy, wallet and the owner's permission).
 *
 * The leader's sweep, every `HIRE_EVERY_MS`:
 *  - unsubscribes the agent from any listing that is no longer listed, whose forward drawdown passed `maxDrawdown`, or
 *    that no longer meets the criteria;
 *  - then subscribes it to the best qualifying listings by deflated Sharpe (then forward return), while the monthly
 *    fees fit the budget and it holds fewer than `maxSubscriptions`. A performance-fee listing costs nothing up front.
 *
 * Every subscribe and unsubscribe is an activity line under the agent's name, so the owner reads it in chat.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { one, query, tx } from '../db/index.js';
import { append } from '../audit/log.js';
import { log } from '../http/request-id.js';
import { INSTRUMENT_KINDS } from './rules.js';
import { signalsOf, statsOf, type StrategyRow } from './store.js';
import { accrueMonthly, type SubscriptionLimits, type SubscriptionRow } from './fees.js';

export const HIRE_EVERY_MS = Number(process.env.STRATEGY_HIRE_EVERY_MS ?? 10 * 60_000);

export const LimitsSchema = z
  .object({
    maxUsdcPerTrade: z.number().positive().max(1_000_000).optional(),
    maxLeverage: z.number().min(1).max(100).optional(),
    kinds: z.array(z.enum(INSTRUMENT_KINDS)).min(1).max(3).optional(),
    dailyLossStopUsdc: z.number().positive().max(1_000_000).optional(),
    /** Stop copying once the subscription's paper P&L is down this share of its budget. */
    stopLossPct: z.number().positive().max(100).optional(),
  })
  .strict();

export const SignalBudgetInput = z
  .object({
    enabled: z.boolean().default(true),
    monthlyUsdc: z.number().min(0).max(100_000),
    perStrategyUsdc: z.number().positive().max(1_000_000),
    maxSubscriptions: z.number().int().min(1).max(20).default(3),
    autoExecute: z.boolean().default(false),
    criteria: z
      .object({
        minDeflatedSharpe: z.number().min(0).max(1).default(0.95),
        maxDrawdown: z.number().positive().max(100).default(25),
        kinds: z.array(z.enum(INSTRUMENT_KINDS)).min(1).max(3).default(['xstock', 'perp', 'sol']),
        minDaysLive: z.number().min(0).max(3650).default(0),
      })
      .strict()
      .default({ minDeflatedSharpe: 0.95, maxDrawdown: 25, kinds: ['xstock', 'perp', 'sol'], minDaysLive: 0 }),
    limits: LimitsSchema.default({}),
  })
  .strict();
export type SignalBudget = z.infer<typeof SignalBudgetInput>;

type BudgetRow = {
  agent_id: string;
  wallet_id: string;
  enabled: boolean;
  monthly_usdc: string;
  per_strategy_usdc: string;
  max_subscriptions: number;
  auto_execute: boolean;
  criteria: SignalBudget['criteria'];
  limits: SubscriptionLimits;
  agent_name: string;
  user_id: string;
};

/** Whether a listing meets an agent's criteria, and if not, why. Pure. */
export function qualifies(
  s: { kind: string; deflatedSharpe: number | null; backtestDrawdown: number | null; forwardDrawdown: number; daysLive: number },
  c: SignalBudget['criteria'],
): { ok: true } | { ok: false; why: string } {
  if (!c.kinds.includes(s.kind as 'xstock')) return { ok: false, why: `it trades ${s.kind}, which this agent does not` };
  if (s.deflatedSharpe === null || s.deflatedSharpe < c.minDeflatedSharpe) {
    return { ok: false, why: `its deflated Sharpe ${s.deflatedSharpe?.toFixed(2) ?? 'is unknown'}, under ${c.minDeflatedSharpe}` };
  }
  if (s.backtestDrawdown === null || s.backtestDrawdown > c.maxDrawdown) return { ok: false, why: `its backtest drew down ${s.backtestDrawdown ?? '?'}%, past ${c.maxDrawdown}%` };
  if (s.forwardDrawdown > c.maxDrawdown) return { ok: false, why: `its forward record drew down ${s.forwardDrawdown}%, past ${c.maxDrawdown}%` };
  if (s.daysLive < c.minDaysLive) return { ok: false, why: `it has ${s.daysLive} days live, under ${c.minDaysLive}` };
  return { ok: true };
}

function monthlyCost(price: StrategyRow['price']): number {
  return price?.kind === 'monthly' ? price.usdc : 0;
}

async function sweepAgent(b: BudgetRow): Promise<{ subscribed: number; unsubscribed: number }> {
  const listings = await query<StrategyRow>(`SELECT * FROM market_strategies WHERE status = 'listed' AND chain = current_setting('xorr.chain_key')`);
  const facts = new Map<string, { row: StrategyRow; q: ReturnType<typeof qualifies>; dsr: number; fwdReturn: number }>();
  for (const row of listings) {
    const stats = statsOf(row, await signalsOf(row.id));
    const dsr = row.backtest?.luck.deflatedSharpe ?? null;
    const q = qualifies(
      { kind: row.instrument_kind, deflatedSharpe: dsr, backtestDrawdown: row.backtest?.metrics.maxDrawdownPct ?? null, forwardDrawdown: stats.maxDrawdownPct, daysLive: stats.daysLive },
      b.criteria,
    );
    facts.set(row.id, { row, q, dsr: dsr ?? 0, fwdReturn: stats.returnPct });
  }

  const mine = await query<SubscriptionRow & { title: string; status_now: string }>(
    `SELECT s.*, m.title, m.status AS status_now FROM strategy_subscriptions s JOIN market_strategies m ON m.id = s.strategy_id
      WHERE s.agent_id = $1 AND s.status = 'active'`,
    [b.agent_id],
  );
  let unsubscribed = 0;
  const kept: typeof mine = [];
  for (const s of mine) {
    const f = facts.get(s.strategy_id);
    const why = !f ? 'it is no longer listed' : !f.q.ok ? f.q.why : null;
    if (!why) {
      kept.push(s);
      continue;
    }
    await query(`UPDATE strategy_subscriptions SET status = 'cancelled', cancelled_at = now(), cancel_reason = $2 WHERE id = $1`, [s.id, `criteria: ${why}`]);
    await append({
      walletId: b.wallet_id,
      agent: b.agent_name,
      action: `Unsubscribed from ${s.title}`,
      detail: `${b.agent_name} dropped ${s.title} because ${why}. Anything it bought on this strategy's signals stays in its wallet, unmanaged.`,
      kind: 'risk',
      payload: { source: 'strategy-market', strategyId: s.strategy_id, subscriptionId: s.id },
    });
    unsubscribed += 1;
  }

  let spend = kept.reduce((a, s) => a + monthlyCost(s.price), 0);
  let held = kept.length;
  const heldIds = new Set(kept.map((s) => s.strategy_id));
  const candidates = [...facts.values()]
    .filter((f) => f.q.ok && !heldIds.has(f.row.id) && f.row.author_user_id !== b.user_id)
    .sort((a, z2) => z2.dsr - a.dsr || z2.fwdReturn - a.fwdReturn);
  let subscribed = 0;
  for (const f of candidates) {
    if (held >= b.max_subscriptions) break;
    const cost = monthlyCost(f.row.price);
    if (spend + cost > Number(b.monthly_usdc)) continue;
    const id = randomUUID();
    const user = await one<{ user_id: string }>(`SELECT user_id FROM wallets WHERE id = $1`, [b.wallet_id]);
    const inserted = await tx(async (client) => {
      const res = await client.query<SubscriptionRow>(
        `INSERT INTO strategy_subscriptions (id, strategy_id, subscriber_user_id, subscriber_wallet_id, agent_id, budget_usdc, limits, auto_execute, price)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING *`,
        [id, f.row.id, user!.user_id, b.wallet_id, b.agent_id, b.per_strategy_usdc, JSON.stringify(b.limits), b.auto_execute, JSON.stringify(f.row.price)],
      );
      const sub = res.rows[0];
      if (sub) await accrueMonthly(client, sub, f.row.author_user_id);
      return sub;
    });
    if (!inserted) continue;
    spend += cost;
    held += 1;
    subscribed += 1;
    await append({
      walletId: b.wallet_id,
      agent: b.agent_name,
      action: `Subscribed to ${f.row.title}`,
      detail: `${b.agent_name} hired ${f.row.title}: deflated Sharpe ${f.dsr.toFixed(2)}, ${f.row.backtest?.luck.verdict ?? 'unscored'}, ${cost > 0 ? `$${cost.toFixed(2)} a month` : f.row.price?.kind === 'performance' ? `${f.row.price.pctOfProfit}% of profit` : 'free'}. It trades $${Number(b.per_strategy_usdc).toFixed(2)} of its budget on this strategy's signals${b.auto_execute ? ', inside its own limits' : ', and asks you first'}.`,
      kind: 'risk',
      payload: { source: 'strategy-market', strategyId: f.row.id, subscriptionId: id },
    });
  }
  await query(`UPDATE agent_signal_budgets SET last_swept_at = now() WHERE agent_id = $1`, [b.agent_id]);
  return { subscribed, unsubscribed };
}

let lastSweepAt = 0;

/** The leader's sweep across every enabled signal budget. `force` for a fresh budget and for tests. */
export async function hireSweep(force = false, onlyAgent?: string): Promise<{ agents: number; subscribed: number; unsubscribed: number } | undefined> {
  if (!force && Date.now() - lastSweepAt < HIRE_EVERY_MS) return undefined;
  if (!onlyAgent) lastSweepAt = Date.now();
  const budgets = await query<BudgetRow>(
    `SELECT b.*, a.name AS agent_name, w.user_id FROM agent_signal_budgets b
       JOIN agents a ON a.id = b.agent_id AND a.hired AND a.fired_at IS NULL
       JOIN wallets w ON w.id = b.wallet_id
      WHERE b.enabled ${onlyAgent ? 'AND b.agent_id = $1' : ''}`,
    onlyAgent ? [onlyAgent] : [],
  );
  const total = { agents: budgets.length, subscribed: 0, unsubscribed: 0 };
  for (const b of budgets) {
    try {
      const r = await sweepAgent(b);
      total.subscribed += r.subscribed;
      total.unsubscribed += r.unsubscribed;
    } catch (e) {
      log.error(`[strategy-market] hire sweep for ${b.agent_id} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return total;
}
