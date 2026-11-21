import { describe, expect, it } from "vitest";
import { RUN_GAP_MS, callMove, callStats, callTitle, chatMatches, chatTime, clubUnread, copyFill, copyLine, copySizeUsd, dayLabel, handleFrom, jumboCount, mergeMessages, orderChats, placements } from "./crew";
import type { CrewCall, CrewMessage, Fill } from "./types";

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

describe("chat times", () => {
  const now = new Date(2026, 10, 21, 15, 0).getTime();
  it("writes today as a clock, this week as a weekday, older as a date", () => {
    expect(chatTime(new Date(2026, 10, 21, 9, 5).getTime(), now)).toBe("9:05 AM");
    expect(chatTime(new Date(2026, 10, 18, 9, 5).getTime(), now)).toBe("Wed");
    expect(chatTime(new Date(2026, 10, 2, 9, 5).getTime(), now)).toBe("Nov 2");
    expect(chatTime(new Date(2025, 10, 2, 9, 5).getTime(), now)).toBe("Nov 2, 2025");
  });
  it("names today and yesterday over the day's first message", () => {
    expect(dayLabel(new Date(2026, 10, 21, 1).getTime(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 10, 20, 23).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 10, 12, 9).getTime(), now)).toBe("Thursday, November 12");
  });
});

describe("placements", () => {
  const t0 = new Date(2026, 10, 21, 10, 0).getTime();
  it("runs one person's messages within five minutes, and breaks on a new day, a new person or a call", () => {
    const p = placements([
      { author: "a", at: t0, plain: true },
      { author: "a", at: t0 + 60_000, plain: true },
      { author: "a", at: t0 + 60_000 + RUN_GAP_MS, plain: true },
      { author: "b", at: t0 + 60_000 + RUN_GAP_MS + 1, plain: true },
      { author: "b", at: t0 + 60_000 + RUN_GAP_MS + 2, plain: false },
      { author: "b", at: t0 + 86_400_000, plain: true },
    ]);
    expect(p.map((x) => [x.newDay, x.firstOfRun, x.lastOfRun])).toEqual([
      [true, true, false],
      [false, false, true],
      [false, true, true],
      [false, true, true],
      [false, true, true],
      [true, true, true],
    ]);
  });
});

describe("jumboCount", () => {
  it("counts one to three emoji alone, and nothing else", () => {
    expect(jumboCount("🔥")).toBe(1);
    expect(jumboCount(" 🚀🚀 ")).toBe(2);
    expect(jumboCount("👍🏽❤️😂")).toBe(3);
    expect(jumboCount("🔥🔥🔥🔥")).toBe(0);
    expect(jumboCount("gm 🔥")).toBe(0);
    expect(jumboCount("")).toBe(0);
  });
});

describe("the chat list", () => {
  it("puts pinned chats first in pin order, then the newest", () => {
    const rows = [
      { key: "club:a" as const, at: 1 },
      { key: "dm:b" as const, at: 5 },
      { key: "club:c" as const, at: 3 },
      { key: "agent:d" as const, at: 9 },
    ];
    expect(orderChats(rows, ["club:c", "club:a"]).map((r) => r.key)).toEqual(["club:c", "club:a", "agent:d", "dm:b"]);
  });
  it("matches a name or handle, with or without the @", () => {
    expect(chatMatches("@sol", "SOL Majors", "sol_majors")).toBe(true);
    expect(chatMatches("night", "SOL Majors", "sol_majors")).toBe(false);
    expect(chatMatches("", "x")).toBe(true);
  });
  it("marks a club unread only for someone else's newer message", () => {
    const last = { createdAt: "2026-11-21T10:00:00Z", author: "5qqn…opwe", kind: "text" };
    expect(clubUnread(last, "2026-11-21T09:00:00Z", "CsHK…91Mx")).toBe(true);
    expect(clubUnread(last, "2026-11-21T10:00:00Z", "CsHK…91Mx")).toBe(false);
    expect(clubUnread(last, "2026-11-21T09:00:00Z", "5qqn…opwe")).toBe(false);
    expect(clubUnread({ ...last, kind: "system" }, "2026-11-21T09:00:00Z", null)).toBe(false);
    expect(clubUnread(last, null, null)).toBe(false);
  });
});

describe("copies", () => {
  const fill = (over: Partial<Fill>): Fill => ({
    signature: "sig",
    kind: "perps",
    market: "SOL",
    venue: "phoenix",
    side: "long",
    amount: "10",
    amountUnit: "USDC",
    leverage: 3,
    units: null,
    price: 80,
    priceUnit: "USD",
    notional: 30,
    notionalUnit: "USD",
    landedAt: "2026-11-21T10:05:00Z",
    solscan: "",
    ...over,
  });
  const since = Date.parse("2026-11-21T10:00:00Z");
  it("finds the newest fill on the call's market and side after the copy began", () => {
    const fills = [fill({ signature: "old", landedAt: "2026-11-21T09:59:00Z" }), fill({ signature: "a" }), fill({ signature: "b", landedAt: "2026-11-21T10:06:00Z" }), fill({ signature: "short", side: "short" })];
    expect(copyFill(fills, call({ leverage: 3 }), since)?.signature).toBe("b");
    expect(copyFill(fills, call({ side: "short" }), since)?.signature).toBe("short");
    expect(copyFill(fills, call({ market: "BTC" }), since)).toBeNull();
    expect(copyFill([fill({ kind: "stocks", market: "NVDAx", side: "buy" })], call({ kind: "stocks", market: "NVDAx", side: "buy" }), since)?.signature).toBe("sig");
    expect(copyFill([fill({ kind: "predict", market: "m1", side: "buy" })], call({ kind: "predict", market: "m1", side: "no" }), since)?.signature).toBe("sig");
  });
  it("sizes a copy in dollars only when the fill was", () => {
    expect(copySizeUsd(fill({}))).toBe(30);
    expect(copySizeUsd(fill({ notionalUnit: "SOL", notional: 0.2 }))).toBeNull();
  });
  it("tells the club's record from its calls at today's price", () => {
    const m = (c: CrewCall, copyCount: number) => ({ call: c, copyCount });
    const s = callStats([m(call({}), 2), m(call({ side: "short" }), 1), m(call({ market: "BTC" }), 0), { call: null, copyCount: 0 }], (_k, market) => (market === "SOL" ? 110 : null));
    expect(s).toEqual({ calls: 3, copies: 3, priced: 2, up: 1, best: 10 });
  });
  it("words the copy line", () => {
    expect(copyLine(0, false)).toBe("No copies yet");
    expect(copyLine(1, false)).toBe("1 copy");
    expect(copyLine(1, true)).toBe("You copied");
    expect(copyLine(2, true)).toBe("You and 1 other");
    expect(copyLine(5, true)).toBe("You and 4 others");
  });
});
