import { describe, expect, it } from "vitest";
import {
  creatorNet,
  feeSplit,
  marketFee,
  periodOf,
  variantRules,
  amountInput,
  anchorStatus,
  asReturnSeries,
  bestOf,
  compareIds,
  composeCheck,
  conditionText,
  daysLive,
  daysShort,
  day,
  dollars,
  explorerTx,
  instrumentSymbol,
  instrumentVenue,
  leverageOf,
  listPrice,
  orderRows,
  plainPct,
  priceLabel,
  priceShort,
  proofState,
  ratio,
  receipts,
  returnPct,
  ruleChips,
  searchRows,
  serverSort,
  shortHash,
  sideText,
  signalLine,
  sortFigure,
  subscribeBody,
  typedPositive,
  worstDrawdown,
  type ListedStrategy,
  type Rules,
  type Verification,
} from "./strategies";

function listing(over: Partial<ListedStrategy> = {}): ListedStrategy {
  return {
    id: "ms_a",
    title: "SOL Short EMA10/30 Cross Daily",
    about: "Trend-turn short on SOL perps",
    instrument: { kind: "perp", label: "SOL-PERP" },
    timeframe: "1d",
    side: "short",
    status: "listed",
    sealed: true,
    price: { kind: "performance", pctOfProfit: 20 },
    author: { wallet: "CDRs…m7No", isYou: false, agent: false },
    parentId: null,
    commitment: "9eb1837712ee680ab559fd97a1b9d321da98f74a495220de82a66bfc481d919c",
    createdAt: "2026-11-18T07:31:13.066Z",
    firstListedAt: "2026-11-18T07:34:49.268Z",
    listedAt: "2026-11-18T07:34:49.268Z",
    subscribers: 2,
    backtestCurrent: true,
    luck: { why: "Promising", verdict: "fragile", oosReturn: 14.73, variantsTried: 1, deflatedSharpe: 0.6203, luckBenchmarkSharpe: 0 },
    forward: { daysLive: 0.67, signals: 0, closedTrades: 0, wins: 0, hitRatePct: null, returnPct: 0, maxDrawdownPct: 0, open: null, equity: [[1, 10000]], lastSignalAt: null },
    runner: null,
    backtest: {
      metrics: { totalReturnPct: 4.13, cagrPct: 5.53, sharpe: 0.35, sortino: 0.52, maxDrawdownPct: 19.12, winRatePct: 33.33, trades: 6, exposurePct: 35.04, sr: 0.0185, T: 274, from: 0, to: 1 },
      range: { from: 0, to: 1, bars: 274, warmupBars: 91 },
      source: "Phoenix perps SOL 1d exchange candles",
    },
    ...over,
  };
}

const rules: Rules = {
  version: 1,
  instrument: { kind: "perp", market: "SOL", venue: "phoenix" },
  timeframe: "1d",
  entry: { all: [{ type: "ma_cross", ma: "ema", fast: 10, slow: 30, direction: "below" }] },
  side: "short",
  sizePct: 40,
  leverage: 2,
  exits: { stopPct: 8, timeStopBars: 20 },
};

describe("figures", () => {
  it("formats ratios, shares and returns without inventing values", () => {
    expect(ratio(0.6203)).toBe("0.62");
    expect(ratio(null)).toBe("—");
    expect(plainPct(-19.123)).toBe("19.1%");
    expect(plainPct(undefined)).toBe("—");
    expect(returnPct(4.13)).toBe("+4.13%");
    expect(returnPct(-9.5)).toBe("-9.50%");
    expect(returnPct(0)).toBe("0.00%");
  });

  it("says prices the way the phone does", () => {
    expect(priceLabel({ kind: "monthly", usdc: 5 })).toBe("$5 a month");
    expect(priceLabel({ kind: "monthly", usdc: 7.5 })).toBe("$7.50 a month");
    expect(priceLabel({ kind: "monthly", usdc: 0 })).toBe("Free");
    expect(priceLabel({ kind: "performance", pctOfProfit: 20 })).toBe("20% of profit");
    expect(priceShort({ kind: "monthly", usdc: 10 })).toBe("$10/mo");
    expect(priceShort(null)).toBe("Not priced");
    expect(dollars(1250)).toBe("$1,250");
  });

  it("says how long a record has run, never as zero days", () => {
    expect(daysLive(0)).toBe("Not started");
    expect(daysLive(0.67)).toBe("Under a day live");
    expect(daysLive(1.2)).toBe("1 day live");
    expect(daysLive(12.9)).toBe("12 days live");
    expect(daysShort(0.4)).toBe("<1d");
    expect(daysShort(0)).toBe("—");
    expect(day("2026-11-18T07:34:49.268Z")).toBe("Nov 18, 2026");
    expect(day(null)).toBe("—");
  });

  it("names the instrument, its venue and its side", () => {
    expect(instrumentSymbol("SOL-PERP", "perp")).toBe("SOL");
    expect(instrumentSymbol("NVDAx", "xstock")).toBe("NVDAx");
    expect(instrumentVenue("perp")).toBe("phoenix");
    expect(instrumentVenue("sol")).toBeNull();
    expect(sideText("short", 2)).toBe("short 2×");
    expect(sideText("long", 1)).toBe("long");
    expect(shortHash("9eb1837712ee680ab559fd97a1b9d321da98f74a495220de82a66bfc481d919c")).toBe("9eb183…919c");
    expect(shortHash(null)).toBe("—");
  });

  it("reads the leverage from the rules, or from the public listed signal", () => {
    expect(leverageOf({ rules })).toBe(2);
    expect(leverageOf({ signals: [{ seq: 1, kind: "listed", at: "", body: { leverage: 3 }, hash: "h" }] })).toBe(3);
    expect(leverageOf({ signals: [] })).toBeUndefined();
  });
});

describe("rules in words", () => {
  it("splits the rules into chips in reading order", () => {
    expect(ruleChips(rules)).toEqual([
      { group: "trades", text: "SOL-PERP on Phoenix, 1d bars" },
      { group: "when", text: "10-bar EMA crosses below the 30-bar" },
      { group: "size", text: "Short 40% of budget at 2x" },
      { group: "exit", text: "Stop 8%" },
      { group: "exit", text: "Exit after 20 bars" },
    ]);
    // Rounded to four places, as the server's summary is.
    expect(conditionText({ type: "funding", op: "above", ratePct: 0.00125 })).toBe("Funding above 0.0013% an hour");
    expect(conditionText({ type: "breakout", bars: 20, direction: "high" })).toBe("Close breaks the 20-bar high");
  });

  it("says each signal in a line", () => {
    expect(signalLine("listed", { sealed: true })).toBe("Listed with sealed rules");
    expect(signalLine("listed", { sealed: false })).toBe("Listed with open rules");
    expect(signalLine("entry", { side: "short", price: 141.2 })).toBe("Short at $141.20");
    expect(signalLine("exit", { price: 0.5, netPct: -3.2 })).toBe("Closed at $0.5000, -3.20% on margin");
    expect(signalLine("weird", {})).toBe("weird");
  });
});

describe("the market", () => {
  const a = listing({ id: "ms_a", firstListedAt: "2026-11-18T07:00:00Z" });
  const b = listing({ id: "ms_b", title: "NVDAx 20-day high breakout", instrument: { kind: "xstock", label: "NVDAx" }, about: null, side: "long", firstListedAt: "2026-11-18T09:00:00Z", author: { wallet: "CsHK…91Mx", isYou: false, agent: false } });
  const c = listing({ id: "ms_c", firstListedAt: null });

  it("keeps the server's order, or orders newest first itself", () => {
    expect(orderRows([a, b, c], "deflated_sharpe").map((r) => r.id)).toEqual(["ms_a", "ms_b", "ms_c"]);
    expect(orderRows([a, b, c], "newest").map((r) => r.id)).toEqual(["ms_b", "ms_a", "ms_c"]);
    expect(serverSort("newest")).toBe("days_live");
    expect(serverSort("drawdown")).toBe("drawdown");
  });

  it("searches every word across title, instrument, kind and author", () => {
    expect(searchRows([a, b], "nvda").map((r) => r.id)).toEqual(["ms_b"]);
    expect(searchRows([a, b], "perps short").map((r) => r.id)).toEqual(["ms_a"]);
    expect(searchRows([a, b], "csHK").map((r) => r.id)).toEqual(["ms_b"]);
    expect(searchRows([a, b], "  ").length).toBe(2);
    expect(searchRows([a, b], "nothing-like-this")).toEqual([]);
  });

  it("shows the figure a listing is ranked by", () => {
    expect(sortFigure(a, "deflated_sharpe")).toMatchObject({ label: "Skill score", value: "0.62", tone: "flat", n: 0.6203 });
    expect(sortFigure(a, "deflated_sharpe").fmt?.(0.3)).toBe("0.30");
    expect(sortFigure(listing({ luck: null }), "deflated_sharpe")).toEqual({ label: "Skill score", value: "—", tone: "flat" });
    expect(sortFigure(listing({ forward: { ...a.forward, returnPct: -2 } }), "forward_return").tone).toBe("down");
    expect(sortFigure(a, "drawdown").value).toBe("19.1%");
    expect(sortFigure(a, "newest").value).toBe("Nov 18, 2026");
    expect(worstDrawdown(listing({ forward: { ...a.forward, maxDrawdownPct: 25 } }))).toBe(25);
    expect(worstDrawdown(listing({ backtest: null }))).toBe(0);
  });

  it("counts the receipts over what the server returned", () => {
    const r = receipts([a, b, listing({ id: "ms_d", luck: null, sealed: false, commitment: null, subscribers: 0, forward: { ...a.forward, closedTrades: 3, signals: 7, daysLive: 4 } })]);
    expect(r.listed).toBe(3);
    expect(r.closedTrades).toBe(3);
    expect(r.signals).toBe(7);
    expect(r.subscribers).toBe(4);
    expect(r.sealed).toBe(2);
    expect(r.committed).toBe(2);
    expect(r.verdicts).toEqual({ robust: 0, fragile: 2, "likely luck": 0 });
    expect(r.unscored).toBe(1);
    expect(r.longestLiveDays).toBe(4);
  });
});

describe("proof", () => {
  const v = (over: Partial<Verification>): Verification => ({
    strategyId: "ms_a",
    ok: true,
    verdict: "",
    chain: { ok: true, length: 1, head: "h" },
    rulesCommitment: null,
    anchors: [],
    method: { genesis: "", hash: "", anchor: "" },
    ...over,
  });

  it("says what the server judged, a broken chain above all", () => {
    expect(proofState(undefined, false)).toBe("checking");
    expect(proofState(undefined, true)).toBe("unchecked");
    expect(proofState(v({ anchorState: "verified" }), false)).toBe("verified");
    expect(proofState(v({ anchorState: "none" }), false)).toBe("none");
    expect(proofState(v({ anchorState: "verified", chain: { ok: false, length: 2, brokenAt: 2 } }), false)).toBe("broken");
    expect(proofState(v({ ok: false }), false)).toBe("mismatch");
  });

  it("labels each anchor and links it on its own cluster", () => {
    expect(anchorStatus({ ok: true, status: "match" })).toEqual({ label: "Matches", tone: "ok" });
    expect(anchorStatus({ ok: false, status: "not_found", why: "pruned" })).toEqual({ label: "Pruned", tone: "mute" });
    expect(anchorStatus({ ok: false, status: "mismatch" }).tone).toBe("bad");
    expect(explorerTx({ signature: "abc", cluster: "solana-devnet" })).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
    expect(explorerTx({ signature: "abc", cluster: "solana-localnet" })).toContain("customUrl=http%3A%2F%2F127.0.0.1%3A8899");
    expect(explorerTx({ signature: "abc", cluster: "x", explorerUrl: "https://server/link" })).toBe("https://server/link");
  });
});

describe("forms", () => {
  it("reads typed amounts", () => {
    expect(typedPositive("$1,250")).toBe(1250);
    expect(typedPositive("0")).toBeUndefined();
    expect(typedPositive("")).toBeUndefined();
    expect(amountInput("12a.5.0")).toBe("12.50");
  });

  it("builds the phone's subscribe body", () => {
    expect(subscribeBody({ budget: "", perTrade: "", lossStop: "", mode: "ask" }, { kind: "sol" })).toEqual({ ok: false, reason: "Set a budget first" });
    expect(subscribeBody({ budget: "500", perTrade: "100", lossStop: "50", mode: "auto" }, { kind: "sol" })).toEqual({
      ok: true,
      body: { budgetUsdc: 500, limits: { maxUsdcPerTrade: 100, dailyLossStopUsdc: 50 }, autoExecute: true },
    });
    // A perp always asks first, and carries its leverage cap.
    expect(subscribeBody({ budget: "500", perTrade: "", lossStop: "", mode: "auto", maxLeverage: 3 }, { kind: "perp", leverage: 2 })).toEqual({
      ok: true,
      body: { budgetUsdc: 500, limits: { maxLeverage: 3 }, autoExecute: false },
    });
    expect(subscribeBody({ budget: "500", perTrade: "", lossStop: "", mode: "ask", maxLeverage: 1 }, { kind: "perp", leverage: 2 })).toEqual({
      ok: false,
      reason: "It trades at 2x, over your 1x cap",
    });
    expect(subscribeBody({ budget: "100", perTrade: "200", lossStop: "", mode: "ask" }, { kind: "sol" }).ok).toBe(false);
    expect(subscribeBody({ budget: "100", perTrade: "abc", lossStop: "", mode: "ask" }, { kind: "sol" }).ok).toBe(false);
  });

  it("checks a listing price against the server's bounds", () => {
    expect(listPrice("monthly", "0")).toEqual({ ok: true, price: { kind: "monthly", usdc: 0 } });
    expect(listPrice("monthly", "10")).toEqual({ ok: true, price: { kind: "monthly", usdc: 10 } });
    expect(listPrice("monthly", "10001").ok).toBe(false);
    expect(listPrice("monthly", "").ok).toBe(false);
    expect(listPrice("performance", "20")).toEqual({ ok: true, price: { kind: "performance", pctOfProfit: 20 } });
    expect(listPrice("performance", "51").ok).toBe(false);
  });

  it("checks a description before composing", () => {
    expect(composeCheck("short").ok).toBe(false);
    expect(composeCheck("  Buy SOL when RSI is under 30  ")).toEqual({ ok: true, prompt: "Buy SOL when RSI is under 30" });
    expect(composeCheck("x".repeat(2001)).ok).toBe(false);
  });

  it("turns equity into a move from the start", () => {
    const s = asReturnSeries([[1, 10000], [2, 10412.55]]);
    expect(s.map((p) => p.at)).toEqual([1, 2]);
    expect(s[0]!.value).toBe(0);
    expect(s[1]!.value).toBeCloseTo(4.1255, 6);
    expect(asReturnSeries([])).toEqual([]);
  });
});

describe("compare", () => {
  it("reads up to three ids, each once", () => {
    expect(compareIds("ms_a,ms_b,ms_a,ms_c,ms_d")).toEqual(["ms_a", "ms_b", "ms_c"]);
    expect(compareIds(" ms_a , ,bad id!,ms_b")).toEqual(["ms_a", "ms_b"]);
    expect(compareIds(null)).toEqual([]);
  });

  it("marks the best figure in a row, and nothing when all tie", () => {
    expect(bestOf([0.62, 0.35, 0.23], "high")).toEqual([0]);
    expect(bestOf([19.1, 4.3, null], "low")).toEqual([1]);
    expect(bestOf([0, 0, 0], "high")).toEqual([]);
    expect(bestOf([5, null], "high")).toEqual([]);
    expect(bestOf([2, 2, 1], "high")).toEqual([0, 1]);
  });
});


describe("marketplace fee", () => {
  it("is absent when the server sent none", () => {
    expect(marketFee(undefined)).toBeNull();
    expect(feeSplit({ kind: "monthly", usdc: 5 }, undefined)).toBeNull();
    expect(creatorNet(10, null)).toBe(10);
  });
  it("splits a monthly price", () => {
    expect(feeSplit({ kind: "monthly", usdc: 5 }, 10)).toEqual({ pct: 10, marketplace: "$0.50 a month", creator: "$4.50 a month" });
  });
  it("splits a share of profit", () => {
    expect(feeSplit({ kind: "performance", pctOfProfit: 20 }, 10)).toEqual({ pct: 10, marketplace: "2% of new profit", creator: "18% of new profit" });
  });
  it("leaves a free listing alone", () => {
    expect(feeSplit({ kind: "monthly", usdc: 0 }, 10)).toBeNull();
  });
  it("nets a creator's earnings", () => {
    expect(creatorNet(10, 15)).toBe(8.5);
  });
});

describe("periodOf", () => {
  const day = 86_400_000;
  const eq: [number, number][] = [
    [0, 100],
    [10 * day, 120],
    [20 * day, 90],
    [40 * day, 110],
  ];
  it("reads the whole curve", () => {
    const p = periodOf(eq, null, 500)!;
    expect(p.returnPct).toBeCloseTo(10);
    expect(p.maxDrawdownPct).toBeCloseTo(25);
    expect(p.endValue).toBeCloseTo(550);
    expect(p.series[0]).toEqual({ at: 0, value: 0 });
  });
  it("reads only the last days", () => {
    const p = periodOf(eq, 30, 100)!;
    expect(p.from).toBe(10 * day);
    expect(p.returnPct).toBeCloseTo(-8.333, 2);
  });
  it("says nothing for too few points", () => {
    expect(periodOf(eq, 1, 100)).toBeNull();
    expect(periodOf([], null, 100)).toBeNull();
  });
});

describe("variantRules", () => {
  const r: Rules = {
    version: 1,
    instrument: { kind: "perp", market: "SOL", venue: "phoenix" },
    timeframe: "1d",
    entry: { all: [{ type: "rsi", period: 14, op: "below", value: 30 }] },
    side: "long",
    sizePct: 20,
    leverage: 2,
    exits: { stopPct: 6, takeProfitPct: 15 },
  };
  it("changes size, leverage and exits within bounds", () => {
    const v = variantRules(r, { sizePct: 150, leverage: 3, stopPct: null, takeProfitPct: 30 });
    expect(v.sizePct).toBe(100);
    expect(v.leverage).toBe(3);
    expect(v.exits).toEqual({ takeProfitPct: 30 });
    expect(r.exits.stopPct).toBe(6);
  });
  it("keeps spot at its own leverage", () => {
    expect(variantRules({ ...r, instrument: { kind: "sol" } }, { leverage: 5 }).leverage).toBe(2);
  });
});
