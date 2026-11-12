/**
 * A caller's record at today's prices (2026-11-13): of the calls that can be priced now, how many are in the caller's
 * favour, and the middle move. Live, from `callMove`, never a stored outcome — the server keeps none (see
 * `server/src/routes/crews.ts`), and a record that froze a call at its best moment would flatter every caller.
 */
import { callMove } from './callMove';
import type { CrewCall, CrewMessage } from './api';

export function traderRecord(
  calls: readonly Pick<CrewMessage, 'call'>[],
  nowOf: (call: CrewCall) => number | null,
): { priced: number; up: number; median: number | null } {
  const moves = calls
    .map((m) => (m.call ? callMove(m.call, nowOf(m.call)) : null))
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const mid = moves.length >> 1;
  return {
    priced: moves.length,
    up: moves.filter((v) => v > 0).length,
    median: moves.length ? (moves.length % 2 ? moves[mid]! : (moves[mid - 1]! + moves[mid]!) / 2) : null,
  };
}
