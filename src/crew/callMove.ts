/** The move since a call's entry in the caller's favour: a short that falls is a gain; a perp's at its leverage. */
import type { CrewCall } from './api';

const BUYS = ['long', 'buy', 'yes'];

export function callMove(call: CrewCall, now: number | null | undefined): number | null {
  if (call.entryPrice == null || now == null || !call.entryPrice) return null;
  const raw = ((now - call.entryPrice) / call.entryPrice) * 100;
  return (
    (BUYS.includes(call.side) ? raw : -raw) * (call.kind === 'perps' ? (call.leverage ?? 1) : 1)
  );
}
