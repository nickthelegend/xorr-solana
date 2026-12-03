import { describe, expect, it } from "vitest";
import { groupCards, jupiterRows, pmammRows, venueRows, xorrRows } from "./predict";

describe("prediction rows", () => {
  it("converts Jupiter micro-USD prices to cents and keeps the event as the group", () => {
    const r = jupiterRows([
      { eventId: "e", title: "Fed in December", markets: [{ marketId: "m1", title: "Cut 25bp", tradable: true, pricing: { buyYesPriceUsd: 650_000, buyNoPriceUsd: 370_000 } }] },
    ]);
    expect(r[0]).toMatchObject({ venue: "jupiter", yes: 65, no: 37, group: "Fed in December", tradable: true });
  });
  it("drops a Jupiter price no $1 contract can have", () => {
    const r = jupiterRows([{ eventId: "e", markets: [{ marketId: "m", pricing: { buyYesPriceUsd: 65_000_000 } }] }]);
    expect(r[0]!.yes).toBeNull();
    expect(r[0]!.name).toBe("m");
  });
  it("keeps pm-AMM cents as they are", () => {
    expect(pmammRows([{ market: "p", name: "SOL > 100", yesCents: 41, noCents: 59, tradable: true, resolved: false, effectiveLiquidityUsdc: 1200 }])[0]).toMatchObject({ yes: 41, liquidity: 1200 });
  });
  it("preserves the keeper market status and test-money cluster", () => {
    const r = xorrRows([{ market: "x", name: "BTC above 100k", cluster: "devnet", symbol: "BTC", strike: "100000", endTs: 1_800_000_000, yesCents: 50, noCents: 50, tradable: true, resolved: false, effectiveLiquidityUsdc: 10 }]);
    expect(r[0]).toMatchObject({ venue: "pmamm", devnet: true, tradable: true, endsAt: 1_800_000_000_000 });
  });
  it("reads /predict/markets rows per venue and keeps a venue's missing price missing", () => {
    const r = venueRows([
      { venue: "triad", market: "2446", title: "Lula", yesCents: 54.07, noCents: 45.93, tradable: true, endTs: 1_815_695_940 },
      { venue: "world", market: "4wJ", title: "Draw", yesCents: null, noCents: null, tradable: false, endTs: null },
    ]);
    expect(r[0]).toMatchObject({ source: "triad", venue: "triad", yes: 54.07, endsAt: 1_815_695_940_000 });
    expect(r[1]).toMatchObject({ venue: "world", yes: null, tradable: false, endsAt: null });
  });
  it("groups a venue event's outcomes into one card, likeliest first, and leaves lone markets as Yes/No cards", () => {
    const rows = venueRows([
      { venue: "triad", market: "1", title: "Lula", yesCents: 54, noCents: 46, tradable: true, endTs: 100, event: "52", eventTitle: "Brazil 2026", eventSize: 9, volumeUsd: 10, category: "politics" },
      { venue: "world", market: "w", title: "Draw", yesCents: null, noCents: null, tradable: false, endTs: null },
      { venue: "triad", market: "2", title: "Tarcisio", yesCents: 61, noCents: 39, tradable: true, endTs: 90, event: "52", eventTitle: "Brazil 2026", eventSize: 9, volumeUsd: 5 },
      { venue: "triad", market: "3", title: "BTC 100k", yesCents: 20, noCents: 80, tradable: true, endTs: 50, event: "60", eventTitle: "BTC", eventSize: 1 },
    ]);
    const cards = groupCards(rows);
    expect(cards.map((c) => c.kind)).toEqual(["event", "single", "single"]);
    const e = cards[0]!;
    if (e.kind !== "event") throw new Error("expected an event");
    expect(e).toMatchObject({ title: "Brazil 2026", size: 9, volume: 15, endsAt: 90_000, category: "politics" });
    expect(e.outcomes.map((o) => o.market)).toEqual(["2", "1"]);
  });
  it("keeps an unreported volume unknown rather than zero", () => {
    const cards = groupCards(venueRows([{ venue: "world", market: "w", title: "Draw", yesCents: null, noCents: null, tradable: false, endTs: null }]));
    expect(cards[0]).toMatchObject({ kind: "single" });
    expect(cards[0]!.kind === "single" && cards[0]!.row.volume).toBeNull();
  });
});
