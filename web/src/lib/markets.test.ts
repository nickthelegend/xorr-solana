import { describe, expect, it } from "vitest";
import { majors, marketHref, memeRow, perpRow, sortRows, stockRow } from "./markets";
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
