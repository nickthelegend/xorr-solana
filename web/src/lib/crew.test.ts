import { describe, expect, it } from "vitest";
import { callMove, callTitle, handleFrom, mergeMessages } from "./crew";
import type { CrewCall, CrewMessage } from "./types";

const call = (over: Partial<CrewCall>): CrewCall => ({ kind: "perps", market: "SOL", venue: "best", side: "long", entryPrice: 100, ...over });

describe("callMove", () => {
  it("measures in the caller's favour, at the perp's leverage", () => {
    expect(callMove(call({ leverage: 3 }), 110)).toBeCloseTo(30);
    expect(callMove(call({ side: "short" }), 90)).toBeCloseTo(10);
    expect(callMove(call({ kind: "stocks", side: "buy" }), 95)).toBeCloseTo(-5);
  });
  it("is unknown without an entry or a live price", () => {
    expect(callMove(call({ entryPrice: null }), 100)).toBeNull();
    expect(callMove(call({}), null)).toBeNull();
  });
});

describe("names", () => {
  it("titles a call and slugs a handle", () => {
    expect(callTitle(call({ leverage: 3 }))).toBe("LONG SOL 3×");
    expect(callTitle(call({ kind: "memes", market: "4CxjZy", side: "buy" }))).toBe("BUY 4Cxj…");
    expect(handleFrom("  Degen Desk #1 ")).toBe("degen_desk_1");
  });
});

describe("mergeMessages", () => {
  const m = (id: number, text = "t"): CrewMessage => ({ id, kind: "text", text, call: null, author: { userId: "u", wallet: "w", walletShort: "w", role: null }, createdAt: "", copyCount: 0, copiedByMe: false });
  it("adds newer messages once, in order", () => {
    expect(mergeMessages([m(1), m(2)], [m(2, "edited"), m(3)]).map((x) => `${x.id}${x.text}`)).toEqual(["1t", "2edited", "3t"]);
  });
});
