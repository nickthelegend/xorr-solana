/**
 * Crew room helpers. `callMove` is copied from the Expo app's `src/crew/callMove.ts`, `callTitle` and `handleFrom`
 * from `src/crew/api.ts` (2026-11-14). Pure (crew.test.ts).
 */
import type { CrewCall, CrewMessage } from "./types";

const BUYS = ["long", "buy", "yes"];

/** The move since a call's entry in the caller's favour: a short that falls is a gain; a perp's at its leverage. */
export function callMove(call: CrewCall, now: number | null | undefined): number | null {
  if (call.entryPrice == null || now == null || !call.entryPrice) return null;
  const raw = ((now - call.entryPrice) / call.entryPrice) * 100;
  return (BUYS.includes(call.side) ? raw : -raw) * (call.kind === "perps" ? call.leverage ?? 1 : 1);
}

/** "LONG SOL 3x" — a call in the fewest words. */
export function callTitle(call: CrewCall) {
  const market = call.kind === "memes" ? `${call.market.slice(0, 4)}…` : call.market;
  return `${call.side.toUpperCase()} ${market}${call.leverage ? ` ${call.leverage}×` : ""}`;
}

/** The crew's handle as a lowercase slug of its name. */
export function handleFrom(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
}

/** Merge newer messages into a room's list by id, oldest first, without duplicates. */
export function mergeMessages(have: readonly CrewMessage[], incoming: readonly CrewMessage[]): CrewMessage[] {
  const byId = new Map<number, CrewMessage>();
  for (const m of have) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
