import { describe, expect, it } from "vitest";
import { closesFromWindows, majors, marketHref, memeRow, perpRow, sortRows, stockRow, windowStats } from "./markets";
import type { MemePool } from "./types";

const pool = (over: Partial<MemePool> = {}): MemePool => ({
  pool: "P",
  mint: "M",
  name: "ni hao cat",
  symbol: "mihao",
  priceUsd: 0.0136,
  marketCapUsd: 12_788_152,
  fdvUsd: 12_788_148,
  liquidityUsd: 400_273,
  createdAt: "2026-10-25T16:43:15Z",
  change24hPct: null,
  volume24hUsd: 9_465_084,
  safety: { badge: "Unchecked", score: null },
  ...over,
});

describe("memeRow", () => {
  it("keeps what the feed sent and nothing more", () => {
    const r = memeRow(pool());
    expect(r.market).toBe("M");
    expect(r.marketCap).toBe(12_788_152);
    expect(r.change24h).toBeNull();
    expect(r.sparkKey).toBeNull();
    expect(r.info[0]).toEqual({ label: "Safety", value: "Unchecked", tone: "mute" });
  });
  it("falls back to FDV only when the market cap is missing, and says so", () => {
    const r = memeRow(pool({ marketCapUsd: null }));
    expect(r.marketCap).toBe(12_788_148);
    expect(r.info.find((i) => i.label === "MC basis")?.value).toBe("FDV");
  });
});

describe("stockRow and perpRow", () => {
  it("shows an xStock's premium to its share", () => {
    const r = stockRow({ symbol: "NVDAx", name: "NVIDIA Corporation xStock", address: "x", decimals: 8, price: 101, underlyingPrice: 100, feed: "live" });
    expect(r.name).toBe("NVIDIA Corporation");
    expect(r.info.find((i) => i.label === "vs. share")?.value).toBe("+1.00%");
  });
  it("lists the majors in order and skips ones the venues did not return", () => {
    const rows = [
      { row: { market: "ETH", markPrice: 3000, maxLeverage: 50 }, venues: ["phoenix"] },
      { row: { market: "SOL", markPrice: 78, maxLeverage: 20, funding: { eightHourRatePercent: 0.01 } }, venues: ["a", "b"] },
    ];
    expect(majors(rows).map((r) => r.market)).toEqual(["SOL", "ETH"]);
    expect(perpRow(rows[1]!.row, rows[1]!.venues).info.map((i) => i.value)).toEqual(["20×", "+0.0100%", "2"]);
  });
});

describe("sortRows", () => {
  const a = memeRow(pool({ mint: "a", volume24hUsd: 5, createdAt: "2026-11-13T00:00:00Z" }));
  const b = memeRow(pool({ mint: "b", volume24hUsd: 50, createdAt: "2026-11-12T00:00:00Z" }));
  it("orders Top by volume and New by age, and leaves Trending as the source ranked it", () => {
    expect(sortRows([a, b], "top").map((r) => r.market)).toEqual(["b", "a"]);
    expect(sortRows([b, a], "new").map((r) => r.market)).toEqual(["a", "b"]);
    expect(sortRows([a, b], "trending").map((r) => r.market)).toEqual(["a", "b"]);
  });
  it("builds market links", () => {
    expect(marketHref("memes", "4Cx/y")).toBe("/m/memes/4Cx%2Fy");
  });
});

describe("windowStats", () => {
  const w = { buys: 143, sells: 56, buyers: 86, sellers: 46, volumeUsd: 20_570, changePct: -2.2 };
  it("reads a meme's figures for the chosen window from the feed, and nothing for a window it did not report", () => {
    const r = memeRow(pool({ windows: { m5: w } }));
    expect(windowStats(r, "m5")).toMatchObject({ change: -2.2, volume: 20_570, buys: 143, sells: 56 });
    expect(windowStats(r, "h1")).toMatchObject({ change: null, volume: null, buys: null });
    // 24h falls back to the feed's own 24h figures.
    expect(windowStats(r, "h24").volume).toBe(9_465_084);
  });
  it("gives an xStock or perp the change its series measured, with the span, and no volume outside 24h", () => {
    const r = stockRow({ symbol: "NVDAx", name: "NVIDIA xStock", address: "x", decimals: 8, price: 101, change24hPct: 1.5 });
    const market = { NVDAx: { symbol: "NVDAx", source: "s", points: [], change: { m5: null, h1: { pct: 0.4, spanMs: 4_000_000 }, h6: null, h24: null } } };
    expect(windowStats(r, "h1", market)).toMatchObject({ change: 0.4, changeSpanMs: 4_000_000, buys: null });
    expect(windowStats(r, "m5", market).change).toBeNull();
    expect(windowStats(r, "h24", market).change).toBe(1.5);
  });
  it("sorts Top by the window's volume", () => {
    const a = memeRow(pool({ mint: "a", volume24hUsd: 50, windows: { h1: { ...w, volumeUsd: 1 } } }));
    const b = memeRow(pool({ mint: "b", volume24hUsd: 5, windows: { h1: { ...w, volumeUsd: 9 } } }));
    expect(sortRows([a, b], "top", "h1").map((r) => r.market)).toEqual(["b", "a"]);
    expect(sortRows([a, b], "top", "h24").map((r) => r.market)).toEqual(["a", "b"]);
  });
});

describe("closesFromWindows", () => {
  const w = (changePct: number | null) => ({ buys: null, sells: null, buyers: null, sellers: null, volumeUsd: null, changePct });
  it("rebuilds the price a window ago from the window's change and ends at the price now", () => {
    const c = closesFromWindows(2, { h24: w(100), h1: w(0) }, "h24", 25)!;
    expect(c).toHaveLength(25);
    expect(c[0]).toBeCloseTo(1);
    expect(c[24]).toBeCloseTo(2);
    // Straight from 1 (24h ago) to 2 (1h ago), flat after.
    expect(c[23]).toBeCloseTo(2);
  });
  it("uses only the windows inside the span, and gives nothing without two prices", () => {
    expect(closesFromWindows(2, { h24: w(100) }, "h1")).toBeNull();
    expect(closesFromWindows(null, { h1: w(5) }, "h1")).toBeNull();
    expect(closesFromWindows(2, { h1: w(-100) }, "h1")).toBeNull();
  });
});
