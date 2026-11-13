import { describe, expect, it } from "vitest";
import { amountUnit, buildOrder, quickAmounts } from "./order";

describe("buildOrder", () => {
  it("builds a meme buy in SOL", () => {
    expect(buildOrder({ kind: "memes", market: "MINT", side: "buy", amount: "0.1", slippageBps: 300 })).toEqual({
      ok: true,
      order: { kind: "memes", market: "MINT", slippageBps: 300, action: "buy", amount: "0.1" },
    });
  });
  it("sells a meme by percent of the holding", () => {
    const r = buildOrder({ kind: "memes", market: "MINT", side: "sell", amount: "", percent: 50, slippageBps: 300 });
    expect(r).toEqual({ ok: true, order: { kind: "memes", market: "MINT", slippageBps: 300, action: "sell", amount: "50", percent: 50 } });
    expect(buildOrder({ kind: "memes", market: "MINT", side: "sell", amount: "", slippageBps: 300 }).ok).toBe(false);
  });
  it("turns a perp ticket into long or short with its venue and leverage", () => {
    const r = buildOrder({ kind: "perps", market: "SOL", side: "sell", amount: "25", venue: "jupperps", leverage: 3, slippageBps: 50 });
    expect(r).toEqual({ ok: true, order: { kind: "perps", market: "SOL", slippageBps: 50, action: "short", amount: "25", venue: "jupperps", leverage: 3 } });
    expect(buildOrder({ kind: "perps", market: "SOL", side: "buy", amount: "25", slippageBps: 50 })).toEqual({ ok: false, reason: "Choose a venue." });
  });
  it("refuses amounts the executor would refuse", () => {
    for (const amount of ["", "0", "-1", "1e3", "1.1234567891", "abc"])
      expect(buildOrder({ kind: "stocks", market: "NVDAx", side: "buy", amount, slippageBps: 50 }).ok).toBe(false);
    expect(buildOrder({ kind: "stocks", market: "NVDAx", side: "buy", amount: "1.1234567", slippageBps: 50 })).toEqual({
      ok: false,
      reason: "USDC supports at most six decimals.",
    });
    expect(buildOrder({ kind: "stocks", market: "NVDAx", side: "buy", amount: "10", slippageBps: 5000 }).ok).toBe(false);
  });
});

describe("units and quick amounts", () => {
  it("names what an amount counts", () => {
    expect(amountUnit("memes", "buy", "BONK")).toBe("SOL");
    expect(amountUnit("memes", "sell", "BONK")).toBe("%");
    expect(amountUnit("stocks", "sell", "NVDAx")).toBe("NVDAx");
    expect(amountUnit("perps", "buy", "SOL")).toBe("USDC");
  });
  it("offers the terminal's SOL chips for a meme buy", () => {
    expect(quickAmounts("memes", "buy")).toEqual(["0.01", "0.1", "1", "10"]);
  });
});
