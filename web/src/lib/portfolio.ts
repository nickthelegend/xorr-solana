/** Portfolio figures computed from the executor's own records. Pure (portfolio.test.ts). */
import type { Position, Realised } from "./types";

export const BUCKETS = [
  { key: "gt500", label: ">500%", tone: "up", test: (p: number) => p > 500 },
  { key: "200to500", label: "200% ~ 500%", tone: "up", test: (p: number) => p > 200 && p <= 500 },
  { key: "0to200", label: "0% ~ 200%", tone: "up", test: (p: number) => p >= 0 && p <= 200 },
  { key: "0toM50", label: "0% ~ -50%", tone: "down", test: (p: number) => p < 0 && p >= -50 },
  { key: "ltM50", label: "< -50%", tone: "down", test: (p: number) => p < -50 },
] as const;

/** How many open positions sit in each unrealized-return band; a position without a live mark is left out. */
export function distribution(positions: readonly Position[]): { key: string; label: string; tone: string; count: number }[] {
  const live = positions.filter((p) => p.feed === "live" && Number.isFinite(p.unrealisedPct));
  return BUCKETS.map((b) => ({ key: b.key, label: b.label, tone: b.tone, count: live.filter((p) => b.test(p.unrealisedPct)).length }));
}

export function unrealizedTotal(positions: readonly Position[]): number | null {
  const live = positions.filter((p) => p.feed === "live");
  if (live.length === 0) return positions.length === 0 ? 0 : null;
  return live.reduce((a, p) => a + p.unrealised, 0);
}

/** Wins and losses by realised result per symbol sold. */
export function winLoss(r: Realised | undefined): { wins: number; losses: number } | null {
  if (!r) return null;
  return {
    wins: r.bySymbol.filter((s) => s.realised > 0).length,
    losses: r.bySymbol.filter((s) => s.realised < 0).length,
  };
}
