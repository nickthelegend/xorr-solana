/**
 * A listed strategy's signals, fanned out to its subscribers through the executor's own paths (2026-11-18).
 *
 * For each active subscription a signal becomes exactly one delivery row (idempotent on subscription and signal):
 *
 *  - **refused**, when the subscriber's limits say no: a kind they did not allow, more leverage than their maximum, a
 *    size under a dollar, today's paper losses past their daily loss stop, or the copy down past its stop (`stopLossPct`
 *    of the budget, 2026-11-20). An exit that takes a copy past that stop also ends the copy.
 *  - **executed**, only for a spot entry or exit on a subscription set to auto-execute, and only when the existing
 *    gates allow it: an agent's subscription runs the autonomous agent's own cycle (`runAutonomousCycle` with this
 *    setup — kill switch, hired, on-chain permission, daily cap, the agent's policy, its own funded wallet, then
 *    `guardAndSpend`); a person's runs `guardAndSpend`, the single spend chokepoint, which reads the delegation, the
 *    cap and the rules engine. Nothing here touches a key or a balance itself.
 *  - **proposed**, otherwise: a row in `proposals`, the approve-before-execute flow. Approving it (`decideSignal`, from
 *    `POST /proposals/:id/decide`) places a spot order through `guardAndSpend`; a perp proposal answers with the
 *    order ticket to sign in the subscriber's own wallet, because perps on these venues are wallet-signed.
 *  - **noted**, for an exit whose entry the subscriber never took.
 *
 * Every delivery is also a line on the subscriber's activity (`audit_log`, under the agent's name for an agent's
 * subscription), so the chat says what each signal did and why.
 */
import { randomUUID } from 'node:crypto';
import { one, query, tx } from '../db/index.js';
import { append } from '../audit/log.js';
import { log } from '../http/request-id.js';
import { applyFill } from '../positions/index.js';
import { guardAndSpend } from '../executor/place.js';
import { corporateActionSignal, runAutonomousCycle, type CandidateSetup } from '../bot/autonomous.js';
import { PERSONAS, type PersonaId } from '../bot/personas.js';
import { evaluateOffHoursGuard, referenceFor } from '../market/nasdaq.js';
import { XSTOCKS } from '../venues/xstocks.js';
import { readAgentWallet } from '../agents/wallet.js';
import { accruePerformance, type SubscriptionRow } from './fees.js';
import type { SignalRow } from './chain.js';
import type { StrategyRow } from './store.js';

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const PROPOSAL_TTL_MINUTES = 15;

type SubWithWallet = SubscriptionRow & {
  wallet_address: string;
  agents_stopped: boolean | null;
  agent_name: string | null;
  agent_persona: string | null;
};

export type DeliveryOutcome = 'proposed' | 'executed' | 'ticket' | 'noted' | 'refused';

/** The size a subscriber's budget and limits give an entry with this margin share. */
export function sizeFor(sub: Pick<SubscriptionRow, 'budget_usdc' | 'limits'>, sizePct: number): number {
  const raw = Number(sub.budget_usdc) * (sizePct / 100);
  const capped = sub.limits.maxUsdcPerTrade ? Math.min(raw, sub.limits.maxUsdcPerTrade) : raw;
  return Math.floor(capped * 100) / 100;
}

/**
 * Whether a subscription's paper P&L has fallen past its stop: down `stopLossPct` percent of its budget or more.
 * Null when it has no stop or has not reached it; otherwise the sentence that says so.
 */
export function stopLossHit(sub: Pick<SubscriptionRow, 'limits' | 'budget_usdc' | 'paper_pnl_usdc'>): string | null {
  const pct = sub.limits.stopLossPct;
  if (pct === undefined) return null;
  const budget = Number(sub.budget_usdc);
  const pnl = Number(sub.paper_pnl_usdc);
  if (!(budget > 0) || pnl > -(budget * pct) / 100) return null;
  return `This copy is down ${money(-pnl)}, ${((-pnl / budget) * 100).toFixed(1)}% of its ${money(budget)} budget, past your ${pct}% stop.`;
}

/** Why the subscriber's limits refuse this entry, or null. */
export function limitRefusal(
  sub: Pick<SubscriptionRow, 'limits'> & Partial<Pick<SubscriptionRow, 'budget_usdc' | 'paper_pnl_usdc'>>,
  s: { kind: string; leverage: number; size: number; lossToday: number },
): string | null {
  const l = sub.limits;
  if (sub.budget_usdc !== undefined && sub.paper_pnl_usdc !== undefined) {
    const stopped = stopLossHit({ limits: l, budget_usdc: sub.budget_usdc, paper_pnl_usdc: sub.paper_pnl_usdc });
    if (stopped) return stopped;
  }
  if (l.kinds && l.kinds.length > 0 && !l.kinds.includes(s.kind as 'xstock')) return `Your limits allow ${l.kinds.join(', ')} only, and this is a ${s.kind} signal.`;
  if (l.maxLeverage !== undefined && s.leverage > l.maxLeverage) return `It is ${s.leverage}x, over your ${l.maxLeverage}x maximum.`;
  if (l.dailyLossStopUsdc !== undefined && -s.lossToday >= l.dailyLossStopUsdc) {
    return `Today's paper losses on this subscription (${money(-s.lossToday)}) reached your ${money(l.dailyLossStopUsdc)} daily loss stop.`;
  }
  if (s.size < 1) return `Your budget and limits size it at ${money(s.size)}, under the $1.00 smallest order.`;
  return null;
}

async function record(
  sub: SubWithWallet,
  strategy: StrategyRow,
  signal: SignalRow,
  d: { outcome: DeliveryOutcome; detail: string; proposalId?: string | null; usd?: number | null; units?: number | null; signature?: string | null; pnl?: number | null },
): Promise<void> {
  await query(
    `INSERT INTO strategy_deliveries (subscription_id, strategy_id, seq, outcome, proposal_id, detail, usd, filled_units, signature, pnl_usdc)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (subscription_id, seq) DO NOTHING`,
    [sub.id, strategy.id, signal.seq, d.outcome, d.proposalId ?? null, d.detail, d.usd ?? null, d.units ?? null, d.signature ?? null, d.pnl ?? null],
  );
  await append({
    walletId: sub.subscriber_wallet_id,
    agent: sub.agent_name ?? 'Strategy Market',
    action: `${signal.kind === 'entry' ? 'Entry' : 'Exit'} signal from ${strategy.title}`,
    detail: d.detail,
    amount: d.usd ? money(d.usd) : '',
    kind: d.outcome === 'executed' ? 'trade' : d.outcome === 'refused' ? 'block' : 'risk',
    signature: d.signature ?? undefined,
    payload: { source: 'strategy-market', strategyId: strategy.id, seq: signal.seq, subscriptionId: sub.id, outcome: d.outcome, proposalId: d.proposalId ?? null },
  }).catch((e: unknown) => log.error('[strategy-market] activity line failed:', e instanceof Error ? e.message : e));
}

async function propose(sub: SubWithWallet, payload: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  await query(
    `INSERT INTO proposals (id, wallet_id, agent, payload, expires_at) VALUES ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval)`,
    [id, sub.subscriber_wallet_id, sub.agent_name ?? 'Strategy Market', JSON.stringify(payload), String(PROPOSAL_TTL_MINUTES)],
  );
  return id;
}

async function lossToday(subId: string): Promise<number> {
  const r = await one<{ pnl: string | null }>(
    `SELECT COALESCE(sum(pnl_usdc), 0) AS pnl FROM strategy_deliveries
      WHERE subscription_id = $1 AND at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [subId],
  );
  return Math.min(0, Number(r?.pnl ?? 0));
}

function spotSymbol(strategy: StrategyRow): string | null {
  const i = strategy.rules.instrument;
  return i.kind === 'xstock' ? i.symbol : i.kind === 'sol' ? 'SOL' : null;
}

/** An agent subscription's entry, through the autonomous agent's own cycle and every gate in it. */
async function enterAsAgent(sub: SubWithWallet, strategy: StrategyRow, signal: SignalRow, usd: number) {
  const symbol = spotSymbol(strategy);
  const persona = sub.agent_persona;
  if (!symbol || strategy.rules.instrument.kind !== 'xstock') return { ok: false as const, detail: 'Only xStock entries run through an agent; SOL is proposed.' };
  if (!persona || !(persona in PERSONAS)) return { ok: false as const, detail: `${sub.agent_name ?? 'This agent'} is not one of the four personas the autonomous cycle runs.` };
  const stock = XSTOCKS[symbol]!;
  const price = Number(signal.body.price);
  const offHoursGuard = evaluateOffHoursGuard({ symbol, onChainPrice: price, reference: await referenceFor(symbol).catch(() => null) });
  if (offHoursGuard.action === 'hold') return { ok: false as const, detail: offHoursGuard.reason };
  const setup: CandidateSetup = {
    symbol,
    stock,
    strategyKind: 'strategy-signal',
    persona: persona as PersonaId,
    personaName: sub.agent_name ?? PERSONAS[persona as PersonaId].name,
    score: 0,
    currentPrice: price,
    // The listing manages its own exits through its exit signals; none is armed here, so a holding has one seller.
    stopPrice: 0,
    targetPrice: 0,
    reason: `${strategy.title} signalled an entry at ${money(price)}.`,
    marketCondition: `a Strategy Market signal from ${strategy.title}`,
    corporateAction: await corporateActionSignal(stock),
    offHoursGuard,
    suggestedSlippageBps: offHoursGuard.suggestedSlippageBps,
  };
  const res = await runAutonomousCycle(sub.subscriber_wallet_id, { only: persona, setup, fixedUsd: usd });
  if (!res.executed) return { ok: false as const, detail: res.detail };
  return { ok: true as const, units: res.receipt.filledUnits, usd: res.receipt.usd, signature: res.receipt.signature, price: res.receipt.fillPrice };
}

/** A person's own entry or exit, through `guardAndSpend`. Books the fill as the autonomous path does. */
export async function spendForSignal(p: {
  walletId: string;
  owner: string;
  symbol: string;
  side: 'buy' | 'sell';
  usd: number;
  units?: number;
  label: string;
  attributionId: string;
  agentWallet?: { address: string; name: string };
}) {
  const out = await guardAndSpend({ walletId: p.walletId, ownerPubkey: p.owner, symbol: p.symbol, usd: p.usd, side: p.side, units: p.units, agentWallet: p.agentWallet });
  if (!out.placed) return { ok: false as const, detail: out.detail };
  const signedUnits = out.side === 'sell' ? -out.filledUnits : out.filledUnits;
  const signedUsd = out.side === 'sell' ? -out.usd : out.usd;
  await tx((client) =>
    applyFill(client, { walletId: p.walletId, symbol: p.symbol, units: signedUnits, usd: signedUsd, attribution: { source: p.agentWallet ? 'agent' : 'manual', id: p.attributionId, label: p.label } }),
  ).catch((e: unknown) => log.error('[strategy-market] failed to book the fill:', e));
  return { ok: true as const, units: out.filledUnits, usd: out.usd, signature: out.signature, price: out.fillPrice };
}

function entryPayload(sub: SubWithWallet, strategy: StrategyRow, signal: SignalRow, usd: number): Record<string, unknown> {
  const i = strategy.rules.instrument;
  const price = Number(signal.body.price);
  const lev = Number(signal.body.leverage ?? 1);
  const common = {
    source: 'strategy-market',
    strategyId: strategy.id,
    strategyTitle: strategy.title,
    seq: String(signal.seq),
    subscriptionId: sub.id,
    signal: 'entry',
    status: `Following ${strategy.title}`,
    opening: null,
    entry: money(price),
    notional: money(usd),
    rationale: `${strategy.title} signalled ${signal.body.side === 'short' ? 'a short' : 'a buy'} at ${money(price)}. Sized at ${money(usd)} from your ${money(Number(sub.budget_usdc))} budget.`,
    onSkip: `Skipped. ${strategy.title}'s next signal will ask again.`,
  };
  if (i.kind === 'perp') {
    return {
      ...common,
      execution: 'wallet',
      action: `${signal.body.side === 'short' ? 'Short' : 'Long'} ${i.market}-PERP ${lev}x on Phoenix`,
      ticket: { kind: 'perps-open', venue: 'phoenix', market: i.market, side: signal.body.side, usd, leverage: lev },
      onApprove: `Opens the Phoenix ticket for ${money(usd)} of margin at ${lev}x; you sign it in your wallet.`,
    };
  }
  const symbol = spotSymbol(strategy)!;
  return {
    ...common,
    execution: 'delegated',
    symbol,
    usd: String(usd),
    action: `Buy ${money(usd)} of ${symbol}`,
    onApprove: `Buys ${money(usd)} of ${symbol} at market through your permission. ${strategy.title}'s exit signal will propose the sale.`,
  };
}

async function deliverEntry(sub: SubWithWallet, strategy: StrategyRow, signal: SignalRow): Promise<DeliveryOutcome> {
  const usd = sizeFor(sub, Number(signal.body.sizePct));
  const refusal = limitRefusal(sub, { kind: strategy.instrument_kind, leverage: Number(signal.body.leverage ?? 1), size: usd, lossToday: await lossToday(sub.id) });
  if (refusal) {
    await record(sub, strategy, signal, { outcome: 'refused', detail: `Nothing placed. ${refusal}`, usd });
    return 'refused';
  }
  const payload = entryPayload(sub, strategy, signal, usd);
  let autoNote = '';
  if (sub.auto_execute && payload.execution === 'delegated') {
    const symbol = String(payload.symbol);
    const res = sub.agent_id
      ? await enterAsAgent(sub, strategy, signal, usd)
      : await spendForSignal({ walletId: sub.subscriber_wallet_id, owner: sub.wallet_address, symbol, side: 'buy', usd, label: strategy.title, attributionId: `${strategy.id}:${signal.seq}` });
    if (res.ok) {
      await record(sub, strategy, signal, {
        outcome: 'executed',
        detail: `Bought ${res.units.toFixed(6)} ${symbol} for ${money(res.usd)} at ${money(res.price)}, inside your limits. ${strategy.title}'s exit signal will sell it.`,
        usd: res.usd,
        units: res.units,
        signature: res.signature,
      });
      return 'executed';
    }
    autoNote = ` Not placed automatically: ${res.detail}`;
  } else if (sub.auto_execute) {
    autoNote = ' Perps are signed in your own wallet, so this one waits for you.';
  }
  const proposalId = await propose(sub, payload);
  await record(sub, strategy, signal, { outcome: 'proposed', detail: `${String(payload.action)}, waiting for your approval for ${PROPOSAL_TTL_MINUTES} minutes.${autoNote}`, proposalId, usd });
  return 'proposed';
}

async function deliverExit(sub: SubWithWallet, strategy: StrategyRow, signal: SignalRow): Promise<DeliveryOutcome> {
  const entrySeq = Number(signal.body.entrySeq);
  const entry = await one<{ outcome: DeliveryOutcome; usd: string | null; filled_units: string | null; proposal_id: string | null }>(
    `SELECT outcome, usd, filled_units, proposal_id FROM strategy_deliveries WHERE subscription_id = $1 AND seq = $2`,
    [sub.id, entrySeq],
  );
  // Paper P&L for every subscriber the entry was delivered to, whether they took it or not: it is the record they paid for.
  const delivered = entry && entry.outcome !== 'refused' && entry.outcome !== 'noted';
  const margin = delivered ? Number(entry.usd ?? 0) : 0;
  const pnl = Number((margin * (Number(signal.body.netPct) / 100)).toFixed(6));
  let fee = 0;
  if (delivered) {
    const creator = strategy.author_user_id;
    fee = await tx((client) => accruePerformance(client, sub, creator, pnl, signal.seq));
  }
  const feeNote = fee > 0 ? ` A ${money(fee)} performance fee accrued to the creator.` : '';
  const result = `${strategy.title} closed (${String(signal.body.exit)}) at ${money(Number(signal.body.price))}: ${Number(signal.body.netPct).toFixed(2)}% on margin after costs, ${pnl >= 0 ? '+' : ''}${money(pnl)} on your size.${feeNote}`;

  if (!delivered) {
    await record(sub, strategy, signal, { outcome: 'noted', detail: `${result} You were not in this trade.`, pnl: 0 });
    return 'noted';
  }
  const i = strategy.rules.instrument;
  const units = Number(entry.filled_units ?? 0);
  if (i.kind === 'perp') {
    const proposalId = await propose(sub, {
      source: 'strategy-market',
      strategyId: strategy.id,
      strategyTitle: strategy.title,
      seq: String(signal.seq),
      subscriptionId: sub.id,
      signal: 'exit',
      execution: 'wallet',
      status: `Following ${strategy.title}`,
      opening: null,
      action: `Close ${i.market}-PERP on Phoenix`,
      entry: money(Number(signal.body.price)),
      notional: money(margin),
      rationale: result,
      ticket: { kind: 'perps-close', venue: 'phoenix', market: i.market },
      onApprove: 'Opens the Phoenix close ticket; you sign it in your wallet.',
      onSkip: 'Skipped. The position stays open and is no longer managed by this strategy.',
    });
    await record(sub, strategy, signal, { outcome: 'proposed', detail: `${result} Close it from the Phoenix ticket.`, proposalId, pnl });
    return 'proposed';
  }
  if (!(units > 0)) {
    await record(sub, strategy, signal, { outcome: 'noted', detail: `${result} Nothing was bought on the entry, so there is nothing to sell.`, pnl });
    return 'noted';
  }
  const symbol = spotSymbol(strategy)!;
  if (sub.auto_execute) {
    let agentWallet: { address: string; name: string } | undefined;
    if (sub.agent_id) {
      const held = await readAgentWallet(sub.wallet_address, sub.agent_id).catch(() => null);
      if (held?.exists) agentWallet = { address: held.address, name: sub.agent_name ?? 'Agent' };
    }
    const res = await spendForSignal({ walletId: sub.subscriber_wallet_id, owner: sub.wallet_address, symbol, side: 'sell', usd: 0, units, label: strategy.title, attributionId: `${strategy.id}:${signal.seq}`, agentWallet });
    if (res.ok) {
      await record(sub, strategy, signal, { outcome: 'executed', detail: `${result} Sold ${res.units.toFixed(6)} ${symbol} for ${money(res.usd)}.`, usd: res.usd, units: res.units, signature: res.signature, pnl });
      return 'executed';
    }
  }
  const proposalId = await propose(sub, {
    source: 'strategy-market',
    strategyId: strategy.id,
    strategyTitle: strategy.title,
    seq: String(signal.seq),
    subscriptionId: sub.id,
    signal: 'exit',
    execution: 'delegated',
    symbol,
    units: String(units),
    status: `Following ${strategy.title}`,
    opening: null,
    action: `Sell ${units.toFixed(6)} ${symbol}`,
    entry: money(Number(signal.body.price)),
    notional: '',
    rationale: result,
    onApprove: `Sells the ${units.toFixed(6)} ${symbol} this strategy's entry bought, at market.`,
    onSkip: 'Skipped. You keep the shares; this strategy no longer manages them.',
  });
  await record(sub, strategy, signal, { outcome: 'proposed', detail: `${result} Approve the sale to close it.`, proposalId, pnl });
  return 'proposed';
}

/** End a copy whose paper P&L is past the subscriber's stop, and say so on their activity. */
async function endIfStopped(sub: SubWithWallet, strategy: StrategyRow): Promise<void> {
  const why = stopLossHit(sub);
  if (!why) return;
  const ended = await query<{ id: string }>(
    `UPDATE strategy_subscriptions SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'stop_loss' WHERE id = $1 AND status = 'active' RETURNING id`,
    [sub.id],
  );
  if (ended.length === 0) return;
  await append({
    walletId: sub.subscriber_wallet_id,
    agent: sub.agent_name ?? 'Strategy Market',
    action: `Stopped copying ${strategy.title}`,
    detail: `${why} No more signals will come from it.`,
    kind: 'risk',
    payload: { source: 'strategy-market', strategyId: strategy.id, subscriptionId: sub.id, reason: 'stop_loss' },
  }).catch((e: unknown) => log.error('[strategy-market] activity line failed:', e instanceof Error ? e.message : e));
}

/** Fan one signal out to every active subscription of its strategy. */
export async function deliver(strategy: StrategyRow, signal: SignalRow): Promise<Record<DeliveryOutcome, number>> {
  const counts: Record<DeliveryOutcome, number> = { proposed: 0, executed: 0, ticket: 0, noted: 0, refused: 0 };
  if (signal.kind !== 'entry' && signal.kind !== 'exit') return counts;
  const subs = await query<SubWithWallet>(
    `SELECT s.*, w.address AS wallet_address, w.agents_stopped, a.name AS agent_name, a.persona_id AS agent_persona
       FROM strategy_subscriptions s
       JOIN wallets w ON w.id = s.subscriber_wallet_id
       LEFT JOIN agents a ON a.id = s.agent_id
      WHERE s.strategy_id = $1 AND s.status = 'active' AND s.started_at <= $2
        AND NOT EXISTS (SELECT 1 FROM strategy_deliveries d WHERE d.subscription_id = s.id AND d.seq = $3)`,
    [strategy.id, signal.at, signal.seq],
  );
  for (const sub of subs) {
    try {
      const out = signal.kind === 'entry' ? await deliverEntry(sub, strategy, signal) : await deliverExit(sub, strategy, signal);
      counts[out] += 1;
      // The subscriber's stop: an exit that leaves the copy down past it ends the copy, after the exit was delivered.
      if (signal.kind === 'exit') await endIfStopped(sub, strategy);
    } catch (e) {
      log.error(`[strategy-market] delivery ${sub.id}/${signal.seq} failed:`, e instanceof Error ? e.message : e);
      await record(sub, strategy, signal, { outcome: 'refused', detail: `This signal could not be delivered: ${e instanceof Error ? e.message : String(e)}` }).catch(() => undefined);
      counts.refused += 1;
    }
  }
  return counts;
}

/**
 * Approving or skipping a Strategy Market proposal, from `POST /proposals/:id/decide` once the decision has committed.
 * A spot proposal places through `guardAndSpend`; a perp proposal returns its ticket to sign.
 */
export async function decideSignal(
  w: { id: string; address: string },
  row: { id: string; agent: string; payload: Record<string, unknown> },
  decision: 'approve' | 'skip',
): Promise<{ status: string; message: string; signature?: string; ticket?: unknown }> {
  const p = row.payload;
  const text = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  const subId = text('subscriptionId');
  const seq = Number(text('seq'));
  const note = async (detail: string, kind: 'trade' | 'block' | 'risk', signature?: string) =>
    append({ walletId: w.id, agent: row.agent, action: decision === 'approve' ? 'Approved a signal' : 'Skipped a signal', detail, kind, signature, payload: { proposalId: row.id, source: 'strategy-market', strategyId: text('strategyId'), seq } });

  if (decision === 'skip') {
    const message = text('onSkip') || 'Skipped.';
    await note(message, 'block');
    return { status: 'skip', message };
  }
  if (text('execution') === 'wallet') {
    const message = `Sign it in your wallet: ${text('action')}. Nothing was placed for you.`;
    await note(message, 'risk');
    return { status: 'ticket', message, ticket: p.ticket };
  }
  const symbol = text('symbol');
  const sell = text('signal') === 'exit';
  const res = await spendForSignal({
    walletId: w.id,
    owner: w.address,
    symbol,
    side: sell ? 'sell' : 'buy',
    usd: sell ? 0 : Number(text('usd')),
    units: sell ? Number(text('units')) : undefined,
    label: text('strategyTitle') || 'Strategy Market',
    attributionId: `${text('strategyId')}:${seq}`,
  });
  if (!res.ok) {
    const message = `I placed nothing. ${res.detail}`;
    await note(message, 'block');
    return { status: 'blocked', message };
  }
  if (subId && Number.isFinite(seq)) {
    await query(
      `UPDATE strategy_deliveries SET outcome = 'executed', filled_units = $3, signature = $4, usd = COALESCE(usd, $5) WHERE subscription_id = $1 AND seq = $2`,
      [subId, seq, res.units, res.signature, res.usd],
    );
  }
  const message = `${sell ? 'Sold' : 'Bought'} ${res.units.toFixed(6)} ${symbol} at ${money(res.price)}.`;
  await note(message, 'trade', res.signature);
  return { status: 'filled', message, signature: res.signature };
}
