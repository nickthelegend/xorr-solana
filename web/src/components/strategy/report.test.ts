import { describe, expect, it } from "vitest";
import {
  allSide,
  browseQuery,
  bucketTone,
  edge,
  exitRows,
  isBrowseSort,
  kpiCount,
  kpiFromParams,
  parseKpi,
  pfShort,
  pfTrades,
  profitFactorText,
  shareOf,
  sortTrades,
  sparkPath,
  sparkTone,
  startEquity,
  structureRows,
  type BacktestTrade,
  type TradeStats,
} from "./report";

const stats = (over: Partial<TradeStats> = {}): TradeStats => ({
  basis: "all",
  trades: 6,
  wins: 2,
  losses: 4,
  profitFactor: 1.29,
  avgWinPct: 41.36,
  avgLossPct: -16.07,
  expectancyPct: 3.07,
  bestPct: 41.42,
  worstPct: -16.48,
  avgBars: 16,
  maxWinStreak: 1,
  maxLossStreak: 3,
  long: { trades: 0, wins: 0, winRatePct: null, netSumPct: 0, avgPct: null },
  short: { trades: 6, wins: 2, winRatePct: 33.33, netSumPct: 18.44, avgPct: 3.07 },
  exits: { stop: 4, take_profit: 2, trailing: 0, time: 0, liquidation: 0 },
  structure: { grossSumPct: 14.82, feesSumPct: 0.83, fundingSumPct: -4.46, netSumPct: 18.44 },
  distribution: [],
  ...over,
});

describe("browse filters", () => {
  it("parses a KPI field inside the server's bounds", () => {
    expect(parseKpi("minSharpe", "")).toEqual({ ok: true });
    expect(parseKpi("minSharpe", "0.5")).toEqual({ ok: true, value: 0.5 });
    expect(parseKpi("minSharpe", "-1")).toEqual({ ok: true, value: -1 });
    expect(parseKpi("maxDrawdown", "20%")).toEqual({ ok: true, value: 20 });
    expect(parseKpi("minReturn", "−5")).toEqual({ ok: true, value: -5 });
    expect(parseKpi("maxDrawdown", "120").ok).toBe(false);
    expect(parseKpi("minTrades", "2.5").ok).toBe(false);
    expect(parseKpi("minWinRate", "abc").ok).toBe(false);
  });

  it("reads only valid filters from a URL and writes one stable query", () => {
    const k = kpiFromParams(new URLSearchParams("minSharpe=0.2&maxDrawdown=500&minTrades=3&junk=1"));
    expect(k).toEqual({ minSharpe: 0.2, minTrades: 3 });
    expect(kpiCount(k)).toBe(2);
    expect(browseQuery({ sort: "sharpe", kind: "perp", sealed: true, ...k })).toBe("sort=sharpe&limit=100&kind=perp&sealed=true&minSharpe=0.2&minTrades=3");
    expect(browseQuery({ sort: "deflated_sharpe" })).toBe("sort=deflated_sharpe&limit=100");
  });

  it("knows the server's sorts", () => {
    for (const s of ["backtest_return", "sharpe", "win_rate", "profit_factor", "trades", "newest", "deflated_sharpe"]) expect(isBrowseSort(s)).toBe(true);
    expect(isBrowseSort("best")).toBe(false);
  });
});

describe("card figures", () => {
  it("says a null profit factor is no losing trade, and a dash with no trades", () => {
    expect(profitFactorText(1.294, 6)).toBe("1.29");
    expect(profitFactorText(0, 4)).toBe("0.00");
    expect(profitFactorText(null, 3)).toBe("No losing trade");
    expect(profitFactorText(null, 0)).toBe("—");
    expect(pfTrades(1.29, 6)).toBe("1.29 / 6");
    expect(pfTrades(null, 3)).toBe("No loss / 3");
    expect(pfTrades(undefined, 0)).toBe("— / 0");
    expect(pfShort(null, 2)).toBe("No loss");
    expect(pfShort(0.567, 4)).toBe("0.57");
  });

  it("tones and draws a sparkline, and draws nothing from one point", () => {
    expect(sparkTone([10000, 9000, 10413])).toBe("up");
    expect(sparkTone([10000, 9051])).toBe("down");
    expect(sparkTone([10000, 10000])).toBe("flat");
    expect(sparkTone([10000])).toBe("flat");
    expect(sparkPath([1], 100, 40)).toBeNull();
    const p = sparkPath([0, 10], 100, 40, 2)!;
    expect(p.line).toBe("M0.0,38.0L100.0,2.0");
    expect(p.base).toBe(38);
    expect(sparkPath([5, 5], 100, 40)!.line).toBe("M0.0,20.0L100.0,20.0");
  });
});

describe("report math", () => {
  it("builds the All column from the totals", () => {
    expect(allSide(stats())).toEqual({ trades: 6, wins: 2, winRatePct: 33.33, netSumPct: 18.44, avgPct: 3.07 });
    expect(allSide(stats({ trades: 0, wins: 0 })).winRatePct).toBeNull();
  });

  it("signs the profit structure: fees cost, funding paid costs, funding received adds", () => {
    expect(structureRows(stats().structure, true)).toEqual([
      { key: "gross", label: "Gross move", value: 14.82 },
      { key: "fees", label: "Fees", value: -0.83 },
      { key: "funding", label: "Funding received", value: 4.46 },
      { key: "net", label: "Net", value: 18.44 },
    ]);
    const paid = structureRows({ grossSumPct: 5, feesSumPct: 1, fundingSumPct: 2, netSumPct: 2 }, true);
    expect(paid[2]).toEqual({ key: "funding", label: "Funding paid", value: -2 });
    // Spot: no funding row.
    expect(structureRows({ grossSumPct: 5, feesSumPct: 1, fundingSumPct: 0, netSumPct: 4 }, false).map((r) => r.key)).toEqual(["gross", "fees", "net"]);
  });

  it("scales bars against the widest value", () => {
    expect(shareOf(-5, [10, -5, 2])).toBe(0.5);
    expect(shareOf(3, [0, 0])).toBe(0);
  });

  it("orders exits and shares them out", () => {
    const rows = exitRows(stats().exits);
    expect(rows.map((r) => r.key)).toEqual(["take_profit", "stop", "trailing", "time", "liquidation"]);
    expect(rows[1]).toMatchObject({ label: "Stop loss", count: 4 });
    expect(rows[1]!.share).toBeCloseTo(4 / 6);
    expect(exitRows(null).every((r) => r.count === 0 && r.share === 0)).toBe(true);
  });

  it("labels and tones distribution buckets", () => {
    expect(edge(-20)).toBe("-20");
    expect(edge(40)).toBe("+40");
    expect(edge(0)).toBe("0");
    expect(bucketTone({ fromPct: -20, toPct: -10 })).toBe("down");
    expect(bucketTone({ fromPct: -10, toPct: 0 })).toBe("down");
    expect(bucketTone({ fromPct: 0, toPct: 10 })).toBe("up");
    expect(bucketTone({ fromPct: -5, toPct: 5 })).toBe("flat");
  });

  it("sorts trades by a column with a stable tie-break", () => {
    const t = (entryT: number, netPct: number, bars = 1): BacktestTrade => ({
      entryT,
      exitT: entryT + 1,
      side: "long",
      entryPrice: 1,
      exitPrice: 1,
      exit: "stop",
      bars,
      grossPct: netPct,
      feesPct: 0,
      fundingPct: 0,
      netPct,
    });
    const rows = [t(3, 1), t(1, 5), t(2, 1)];
    expect(sortTrades(rows, "netPct", "desc").map((r) => r.entryT)).toEqual([1, 2, 3]);
    expect(sortTrades(rows, "entryT", "asc").map((r) => r.entryT)).toEqual([1, 2, 3]);
    expect(sortTrades(rows, "entryT", "desc").map((r) => r.entryT)).toEqual([3, 2, 1]);
  });

  it("reads the start equity off the curve", () => {
    expect(startEquity([[1, 10000], [2, 10413]])).toBe(10000);
    expect(startEquity([])).toBeNull();
    expect(startEquity(undefined)).toBeNull();
  });
});
