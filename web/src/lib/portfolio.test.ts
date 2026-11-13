import { describe, expect, it } from "vitest";
import { distribution, unrealizedTotal, winLoss } from "./portfolio";
import type { Position } from "./types";

const pos = (unrealisedPct: number, unrealised = 1, feed: "live" | "unavailable" = "live"): Position => ({
  id: String(unrealisedPct),
  symbol: "X",
  side: "long",
  leverage: 1,
  entry: 1,
  mark: 1,
  notional: 1,
  unrealised,
  unrealisedPct,
  units: 1,
  feed,
});

describe("distribution", () => {
  it("bands live positions by unrealized return", () => {
    const d = distribution([pos(600), pos(250), pos(0), pos(10), pos(-20), pos(-80), pos(5, 1, "unavailable")]);
    expect(d.map((b) => b.count)).toEqual([1, 1, 2, 1, 1]);
  });
});

describe("totals", () => {
  it("sums live unrealized and says nothing when no mark is live", () => {
    expect(unrealizedTotal([pos(1, 2), pos(1, -0.5)])).toBe(1.5);
    expect(unrealizedTotal([])).toBe(0);
    expect(unrealizedTotal([pos(1, 2, "unavailable")])).toBeNull();
  });
  it("counts wins and losses per symbol sold", () => {
    expect(winLoss({ total: 1, bySymbol: [{ symbol: "A", realised: 2, unitsSold: 1 }, { symbol: "B", realised: -1, unitsSold: 1 }, { symbol: "C", realised: 0, unitsSold: 1 }] })).toEqual({ wins: 1, losses: 1 });
    expect(winLoss(undefined)).toBeNull();
  });
});
