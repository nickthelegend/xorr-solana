/**
 * The forward runner: every listed strategy, evaluated on live prices, by the scheduler's leader only (2026-11-18).
 *
 * Each tick, for each listed strategy:
 *
 *  1. Read the live price from the source that would fill it (`live.ts`). No price, no evaluation: the failure is kept
 *     on the strategy (`forward_state.lastError`) and shown on its page.
 *  2. With a position open, check the stop, target, trailing stop and liquidation line against that price — the same
 *     `exitCheck` the backtest runs — and signal the exit at the live price if one is crossed.
 *  3. When a new bar has closed, read the real candles and, flat, evaluate the entry rules on that bar with the same
 *     `entrySignal` the backtest uses; in a position, count the bar towards the time stop. The first pass after
 *     listing only records which bar is the latest, so the record starts with the first bar that closes after listing.
 *
 * A signal is appended to the hash chain and the runner's state saved in one transaction; then it is delivered to
 * subscribers (`delivery.ts`). The leader lock (`executor/leader.ts`) is what makes this one runner, not N.
 */
import { tx, query } from '../db/index.js';
import { log } from '../http/request-id.js';
import { appendSignal, type SignalRow } from './chain.js';
import { candles, phoenixFunding } from './candles.js';
import { entrySignal, exitCheck, prepare, tradeReturns, type Costs, type ExitKind } from './engine.js';
import { PERP_SLIPPAGE_PCT, SPOT_COSTS, phoenixFacts } from './backtest.js';
import { livePrice, type LivePrice } from './live.js';
import { TIMEFRAME_MS, instrumentLabel, type Rules } from './rules.js';
import { deliver } from './delivery.js';
import type { ForwardState, StrategyRow } from './store.js';

const r8 = (n: number) => Number(n.toFixed(8));
const r6 = (n: number) => Number(n.toFixed(6));

async function costsFor(rules: Rules): Promise<Costs> {
  if (rules.instrument.kind !== 'perp') return SPOT_COSTS;
  const facts = await phoenixFacts(rules.instrument.market);
  return { feePct: Number(facts.takerFeePct.toFixed(4)), slippagePct: PERP_SLIPPAGE_PCT, maintenanceShare: 0.1, feeSource: 'phoenix', fundingSource: 'phoenix' };
}

/** The open time of the newest bar that has closed. Bars are aligned to UTC on every source used here. */
export function latestClosedBar(now: number, timeframe: Rules['timeframe']): number {
  const span = TIMEFRAME_MS[timeframe];
  return Math.floor(now / span) * span - span;
}

type Pending = { kind: 'entry' | 'exit'; fields: Record<string, unknown> };

async function exitFields(rules: Rules, pos: NonNullable<ForwardState['position']>, live: LivePrice, exit: ExitKind | 'unlisted'): Promise<Record<string, unknown>> {
  const costs = await costsFor(rules);
  let fundingSum = 0;
  if (rules.instrument.kind === 'perp') {
    const f = await phoenixFunding(rules.instrument.market, Date.parse(pos.entryAt), Date.parse(live.at));
    fundingSum = f.points.reduce((a, p) => a + p.ratePct, 0);
  }
  const r = tradeReturns(rules, pos.side, pos.reference, live.price, exit === 'unlisted' ? 'time' : exit, costs, fundingSum);
  return {
    instrument: instrumentLabel(rules.instrument),
    side: pos.side,
    price: r8(live.price),
    priceSource: live.source,
    exit,
    entrySeq: pos.entrySeq,
    entryPrice: r8(pos.reference),
    barsHeld: pos.barsHeld,
    grossPct: r6(r.grossPct),
    feesPct: r6(r.feesPct),
    fundingPct: r6(r.fundingPct),
    netPct: r6(r.netPct),
  };
}

/** One strategy, one tick. Returns the signals it wrote. */
export async function evaluateStrategy(row: StrategyRow, now = Date.now(), read: (r: Rules) => Promise<LivePrice> = (r) => livePrice(r.instrument)): Promise<SignalRow[]> {
  const rules = row.rules;
  const st: ForwardState = { ...(row.forward_state ?? {}) };
  let live: LivePrice;
  try {
    live = await read(rules);
  } catch (e) {
    st.lastError = `No live price: ${e instanceof Error ? e.message : String(e)}`;
    await query(`UPDATE market_strategies SET forward_state = $2 WHERE id = $1`, [row.id, JSON.stringify(st)]);
    return [];
  }
  st.lastPrice = live.price;
  st.lastPriceAt = live.at;
  st.lastPriceSource = live.source;
  st.lastError = null;

  const pending: Pending[] = [];
  let pos = st.position ?? null;
  let exitedThisTick = false;
  const costs = await costsFor(rules);

  if (pos) {
    const p = live.price;
    const hit = exitCheck(rules, pos, { o: p, h: p, l: p, c: p }, costs.maintenanceShare, false);
    if (hit) {
      pending.push({ kind: 'exit', fields: await exitFields(rules, pos, live, hit.exit) });
      pos = null;
      exitedThisTick = true;
    } else {
      pos = { ...pos, peak: pos.side === 'long' ? Math.max(pos.peak, p) : Math.min(pos.peak, p) };
    }
  }

  const latest = latestClosedBar(now, rules.timeframe);
  if (st.lastBarT === undefined) {
    // The first pass after listing: the record starts with the next bar to close.
    st.lastBarT = latest;
  } else if (latest > st.lastBarT) {
    const series = await candles(rules.instrument, rules.timeframe, now);
    const p = prepare(series.bars);
    const span = TIMEFRAME_MS[rules.timeframe];
    for (let i = 0; i < series.bars.length; i++) {
      const bar = series.bars[i]!;
      if (bar.t <= st.lastBarT) continue;
      if (pos) {
        if (rules.exits.timeStopBars !== undefined && pos.barsHeld + 1 >= rules.exits.timeStopBars) {
          pending.push({ kind: 'exit', fields: await exitFields(rules, { ...pos, barsHeld: pos.barsHeld + 1 }, live, 'time') });
          pos = null;
          exitedThisTick = true;
        } else {
          pos = { ...pos, barsHeld: pos.barsHeld + 1 };
        }
      } else if (!exitedThisTick) {
        let fundingAvg: number | null | undefined;
        if (rules.instrument.kind === 'perp') {
          const f = await phoenixFunding(rules.instrument.market, bar.t, bar.t + span);
          fundingAvg = f.points.length ? f.points.reduce((a, x) => a + x.ratePct, 0) / f.points.length : null;
        }
        if (entrySignal(rules, p, i, fundingAvg)) {
          pending.push({
            kind: 'entry',
            fields: {
              instrument: instrumentLabel(rules.instrument),
              timeframe: rules.timeframe,
              side: rules.side,
              price: r8(live.price),
              priceSource: live.source,
              sizePct: rules.sizePct,
              leverage: rules.leverage,
              barOpen: new Date(bar.t).toISOString(),
              barClose: r8(bar.c),
              barSource: series.source,
            },
          });
          // entrySeq is filled in once the row has its number.
          pos = { side: rules.side, reference: live.price, peak: live.price, barsHeld: 0, entrySeq: -1, entryAt: live.at };
        }
      }
      st.lastBarT = bar.t;
    }
  }

  const written: SignalRow[] = [];
  await tx(async (client) => {
    for (const s of pending) {
      const sig = await appendSignal(client, row.id, s.kind, { ...(s.fields as { instrument: string }), at: live.at });
      written.push(sig);
      if (s.kind === 'entry' && pos && pos.entrySeq === -1) pos = { ...pos, entrySeq: sig.seq };
    }
    st.position = pos;
    await client.query(`UPDATE market_strategies SET forward_state = $2, updated_at = now() WHERE id = $1`, [row.id, JSON.stringify(st)]);
  });
  for (const sig of written) {
    await deliver(row, sig).catch((e: unknown) => log.error(`[strategy-market] deliver ${row.id}/${sig.seq}:`, e instanceof Error ? e.message : e));
  }
  return written;
}

/** Close the paper position at the live price when a strategy is unlisted, inside the caller's transaction. */
export async function closeForUnlist(row: StrategyRow): Promise<Record<string, unknown> | null> {
  const pos = row.forward_state?.position;
  if (!pos) return null;
  const live = await livePrice(row.rules.instrument);
  return exitFields(row.rules, pos, live, 'unlisted');
}

let running = false;

/** Every listed strategy on this chain, one at a time. Called from the leader's tick. */
export async function forwardSweep(now = Date.now()): Promise<{ evaluated: number; signals: number }> {
  if (running) return { evaluated: 0, signals: 0 };
  running = true;
  try {
    const rows = await query<StrategyRow>(
      `SELECT * FROM market_strategies WHERE status = 'listed' AND chain = current_setting('xorr.chain_key') ORDER BY listed_at ASC LIMIT 200`,
    );
    let signals = 0;
    for (const row of rows) {
      try {
        signals += (await evaluateStrategy(row, now)).length;
      } catch (e) {
        const detail = e instanceof Error ? e.message : String(e);
        log.error(`[strategy-market] ${row.id} forward evaluation failed:`, detail);
        await query(`UPDATE market_strategies SET forward_state = forward_state || $2::jsonb WHERE id = $1`, [row.id, JSON.stringify({ lastError: detail })]).catch(() => undefined);
      }
    }
    return { evaluated: rows.length, signals };
  } finally {
    running = false;
  }
}
