/**
 * A club's record over its last 30 days of calls (2026-11-21): how many of the calls that can be priced now are in the
 * caller's favour (the hit rate), and their average move since the call (the 30-day return). Priced live, like a
 * trader's record (`src/crew/traderRecord.ts`): the server stores no outcome, and a figure frozen at a call's best moment
 * would flatter every club. A call on a market with no live price is left out, never counted as flat.
 */
import { callMove } from '@/crew/callMove';
import type { CrewCall } from '@/crew/api';

export type ClubRecord = { calls: number; priced: number; up: number; hitPct: number | null; avgPct: number | null };

export function clubRecord(
  calls: readonly { call: CrewCall }[],
  nowOf: (call: CrewCall) => number | null,
): ClubRecord {
  const moves = calls
    .map((c) => callMove(c.call, nowOf(c.call)))
    .filter((v): v is number => v != null && Number.isFinite(v));
  const up = moves.filter((v) => v > 0).length;
  return {
    calls: calls.length,
    priced: moves.length,
    up,
    hitPct: moves.length ? (up / moves.length) * 100 : null,
    avgPct: moves.length ? moves.reduce((a, b) => a + b, 0) / moves.length : null,
  };
}

/**
 * Clubs ranked the way a board reads: those with a priced record by their 30-day return, best first, then the rest in
 * the order given (the server's: most members, then most recently active).
 */
export function ranked<T>(clubs: readonly T[], recordOf: (club: T) => ClubRecord): T[] {
  const withRecord = clubs.filter((c) => recordOf(c).avgPct != null);
  const without = clubs.filter((c) => recordOf(c).avgPct == null);
  return [...withRecord.sort((a, b) => recordOf(b).avgPct! - recordOf(a).avgPct!), ...without];
}
