import { describe, expect, it } from "vitest";
import { jupiterRows, pmammRows, xorrRows } from "./predict";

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
  it("marks XORR devnet markets as untradeable previews", () => {
    const r = xorrRows([{ market: "x", name: "BTC above 100k", cluster: "devnet", symbol: "BTC", strike: "100000", endTs: 1_800_000_000, yesCents: 50, noCents: 50, tradable: true, resolved: false, effectiveLiquidityUsdc: 10 }]);
    expect(r[0]).toMatchObject({ venue: "pmamm", devnet: true, tradable: false, endsAt: 1_800_000_000_000 });
  });
});
