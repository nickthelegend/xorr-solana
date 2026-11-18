/**
 * Forward stats from the signal chain alone (2026-11-18): paper P&L of the signals with the same costs the backtest
 * charges, the hit rate, the drawdown and the days live. Pure, so a reader of the public chain gets the same numbers.
 *
 * Each exit signal carries its trade's net return on margin (fees, slippage and, for a perp, the venue's funding over
 * the hours held, computed when the exit was signalled); each entry carries the size. Equity starts at 10,000 USDC on
 * the day the strategy was first listed, and an open position is marked at the last live price the runner read.
 */
import { maxDrawdownPct } from './stats.js';

export type ForwardSignal = { seq: number; kind: string; at: string; body: Record<string, unknown> };

export type ForwardStats = {
  daysLive: number;
  signals: number;
  closedTrades: number;
  wins: number;
  hitRatePct: number | null;
  returnPct: number;
  maxDrawdownPct: number;
  open: { side: string; entryPrice: number; markPrice: number | null; markedAt: string | null; unrealisedPct: number | null } | null;
  /** [time, equity] after each closed trade, starting at the first listing. */
  equity: [number, number][];
  lastSignalAt: string | null;
};

const START = 10_000;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v));

export function forwardStats(
  signals: readonly ForwardSignal[],
  opts: { firstListedAt: Date | null; endedAt?: Date | null; mark?: { price: number; at: string } | null; now?: number },
): ForwardStats {
  const now = opts.now ?? Date.now();
  const start = opts.firstListedAt?.getTime() ?? null;
  const end = opts.endedAt?.getTime() ?? now;
  const daysLive = start === null ? 0 : Math.max(0, (end - start) / 86_400_000);
  let equity = START;
  const curve: [number, number][] = start === null ? [] : [[start, START]];
  let open: { side: string; price: number; sizePct: number; leverage: number } | null = null;
  let closed = 0;
  let wins = 0;
  for (const s of signals) {
    if (s.kind === 'entry') {
      open = { side: String(s.body.side), price: num(s.body.price), sizePct: num(s.body.sizePct), leverage: num(s.body.leverage ?? 1) };
    } else if (s.kind === 'exit' && open) {
      const net = num(s.body.netPct);
      equity += equity * (open.sizePct / 100) * (net / 100);
      closed += 1;
      if (net > 0) wins += 1;
      curve.push([Date.parse(s.at), Number(equity.toFixed(2))]);
      open = null;
    }
  }
  let unrealised: number | null = null;
  let markEquity = equity;
  if (open && opts.mark && opts.mark.price > 0) {
    const dir = open.side === 'short' ? -1 : 1;
    unrealised = dir * (opts.mark.price / open.price - 1) * open.leverage * 100;
    markEquity = equity + equity * (open.sizePct / 100) * (Math.max(-100, unrealised) / 100);
  }
  const values = [...curve.map(([, v]) => v), markEquity];
  return {
    daysLive: Number(daysLive.toFixed(2)),
    signals: signals.filter((s) => s.kind === 'entry' || s.kind === 'exit').length,
    closedTrades: closed,
    wins,
    hitRatePct: closed ? Number(((wins / closed) * 100).toFixed(2)) : null,
    returnPct: Number(((markEquity / START - 1) * 100).toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct(values).toFixed(2)),
    open: open
      ? {
          side: open.side,
          entryPrice: open.price,
          markPrice: opts.mark?.price ?? null,
          markedAt: opts.mark?.at ?? null,
          unrealisedPct: unrealised === null ? null : Number(unrealised.toFixed(2)),
        }
      : null,
    equity: curve,
    lastSignalAt: signals.length ? signals[signals.length - 1]!.at : null,
  };
}
