import { describe, expect, it } from "vitest";
import {
  byAuthor,
  capUsed,
  chartDays,
  chatTime,
  cleanHandle,
  dayStreak,
  draftProblems,
  filterThreads,
  followAction,
  fromFill,
  fromVenue,
  handleProblem,
  heldFor,
  holdWindow,
  interruptionFor,
  leaderRows,
  liqDistance,
  mergeThread,
  messageLines,
  notices,
  parsePositionPath,
  permissionLine,
  permissionState,
  personName,
  personSub,
  podium,
  positionHref,
  priceAlertBody,
  priceAlertProblem,
  profileEdit,
  roiOf,
  termLeft,
  timeLeft,
  traderRecord,
  walletField,
  type Delegation,
  type DirectMessage,
  type FeedCall,
  type Leader,
  type OhlcRow,
  type Thread,
} from "./social";
import type { ActivityEvent, CrewCall, Fill } from "./types";

const W = "5qqnbMt6WPytwsx6P5ryY9ZcBZyHDDge1WYayYrJopwe";
const DAY = 86_400_000;

describe("names", () => {
  it("prefers the name, then @handle, then the short wallet", () => {
    expect(personName({ wallet: W, displayName: "Local tester", handle: "local_tester" })).toBe("Local tester");
    expect(personName({ wallet: W, displayName: null, handle: "local_tester" })).toBe("@local_tester");
    expect(personName({ wallet: W, displayName: "  ", handle: null })).toBe("5qqn…opwe");
    expect(personName(null)).toBe("Someone");
  });
  it("leaves out of the sub-line whatever the name already says", () => {
    expect(personSub({ wallet: W, displayName: "Local tester", handle: "local_tester" }, W)).toBe("@local_tester · 5qqn…opwe");
    expect(personSub({ wallet: W, displayName: null, handle: "local_tester" }, W)).toBe("5qqn…opwe");
    expect(personSub(null, W)).toBe("5qqnbM…rJopwe");
  });
});

describe("profile edits", () => {
  it("cleans and checks a handle as the server does", () => {
    expect(cleanHandle("  @Local_Tester ")).toBe("local_tester");
    expect(handleProblem("ab")).toMatch(/3 to 20/);
    expect(handleProblem("has space")).toMatch(/letters/);
    expect(handleProblem("")).toBeNull();
    expect(handleProblem("ok_123")).toBeNull();
  });
  it("names every field that would be refused", () => {
    expect(draftProblems({ displayName: "x".repeat(41), handle: "a", bio: "y".repeat(161), avatar: "hat" })).toEqual({
      displayName: "A name is at most 40 characters",
      handle: "A handle is 3 to 20 letters, digits or underscores",
      bio: "A bio is at most 160 characters",
      avatar: "Pick one of the eight avatars",
    });
    expect(draftProblems({ displayName: "Nick", handle: "nick", bio: "", avatar: "crown" })).toEqual({});
  });
  it("sends only what changed, clearing a field emptied", () => {
    const cur = { wallet: W, displayName: "Local tester", handle: "local_tester", bio: "Hi", avatar: null };
    expect(profileEdit(cur, { displayName: "Local tester", handle: "@LOCAL_tester", bio: "Hi ", avatar: null })).toBeNull();
    expect(profileEdit(cur, { displayName: "", handle: "local_tester", bio: "Hi", avatar: "cap" })).toEqual({ displayName: null, avatar: "cap" });
    expect(profileEdit(null, { displayName: "New", handle: "new_one", bio: "", avatar: null })).toEqual({ displayName: "New", handle: "new_one" });
  });
});

describe("identity", () => {
  it("draws a stable, mirrored field that is never nearly empty", () => {
    const f = walletField(W);
    expect(f).toEqual(walletField(W));
    for (const row of f) expect(row).toEqual([...row].reverse());
    expect(f.flat().filter(Boolean).length).toBeGreaterThanOrEqual(5);
    expect(walletField(W)).not.toEqual(walletField("CsHK7Qw42HK6HEKGtvziRGscRSsbkWQ5sW4kCKeY91Mx"));
  });
});

describe("followAction", () => {
  const r = (following: "none" | "pending" | "accepted", followsYou: "none" | "pending" | "accepted") => ({ following, followsYou, canMessage: false });
  it("walks Follow, Requested, Following, Follow back and Accept", () => {
    expect(followAction(r("none", "none"))).toMatchObject({ label: "Follow", primary: true, run: "follow" });
    expect(followAction(r("pending", "none"))).toMatchObject({ label: "Requested", primary: false, run: "unfollow" });
    expect(followAction(r("accepted", "none"))).toMatchObject({ label: "Following", run: "unfollow" });
    expect(followAction(r("none", "accepted"))).toMatchObject({ label: "Follow back", run: "follow" });
    expect(followAction(r("pending", "pending"))).toMatchObject({ label: "Accept", run: "accept" });
    expect(followAction({ ...r("none", "none"), isMe: true })).toBeNull();
  });
});

describe("dayStreak", () => {
  const now = Date.UTC(2026, 10, 19, 8);
  it("counts consecutive days ending today or yesterday", () => {
    expect(dayStreak([now, now - DAY, now - 2 * DAY, now - 4 * DAY], now)).toBe(3);
    expect(dayStreak([now - DAY, now - 2 * DAY], now)).toBe(2);
    expect(dayStreak([now - 3 * DAY], now)).toBe(0);
    expect(dayStreak(["not a date"], now)).toBe(0);
  });
});

describe("traderRecord", () => {
  const call = (over: Partial<CrewCall>): CrewCall => ({ kind: "perps", market: "SOL", venue: "phoenix", side: "long", entryPrice: 100, ...over });
  it("prices what it can and reports the win rate of those", () => {
    const rec = traderRecord(
      [{ call: call({}) }, { call: call({ side: "short" }) }, { call: call({ market: "NONE" }) }, { call: null }],
      (c) => (c.market === "SOL" ? 110 : null),
    );
    expect(rec).toMatchObject({ priced: 2, up: 1, winRate: 50 });
    expect(rec.median).toBeCloseTo(0);
    expect(traderRecord([], () => null)).toEqual({ priced: 0, up: 0, median: null, winRate: null });
  });
});

describe("messages", () => {
  const m = (id: string, at: string, fromMe = false): DirectMessage => ({ id, body: id, at, fromMe, readAt: null });
  it("merges a sent message until the read carries it", () => {
    const server = [m("1", "2026-11-18T10:00:00Z"), m("2", "2026-11-18T10:01:00Z", true)];
    expect(mergeThread(server, [m("2", "2026-11-18T10:01:00Z", true), m("3", "2026-11-18T10:02:00Z", true)]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("marks runs and days", () => {
    const now = Date.parse("2026-11-19T12:00:00Z");
    const lines = messageLines(
      [m("1", "2026-11-17T10:00:00Z"), m("2", "2026-11-19T10:00:00Z"), m("3", "2026-11-19T10:01:00Z"), m("4", "2026-11-19T10:02:00Z", true), m("5", "2026-11-19T10:30:00Z", true)],
      now,
    );
    expect(lines.map((l) => l.day !== null)).toEqual([true, true, false, false, false]);
    expect(lines.map((l) => l.endOfRun)).toEqual([true, false, true, true, true]);
    expect(lines.map((l) => l.startOfRun)).toEqual([true, true, false, true, true]);
  });
  it("times a thread row", () => {
    const now = Date.parse("2026-11-19T12:00:00Z");
    expect(chatTime("2026-11-19T11:59:40Z", now)).toBe("now");
    expect(chatTime("2026-11-19T11:15:00Z", now)).toBe("45m");
    expect(chatTime("2026-11-19T05:00:00Z", now)).toBe("7h");
    expect(chatTime("garbage", now)).toBe("");
  });
  it("finds a thread by name, handle or wallet", () => {
    const t = (displayName: string, handle: string, wallet: string): Thread => ({ with: { displayName, handle, wallet }, last: { body: "", at: "", fromMe: false }, unread: 0 });
    const rows = [t("Dev", "dev_trader", "CsHK"), t("Ana", "ana", "9xyz")];
    expect(filterThreads(rows, "@dev").map((x) => x.with.displayName)).toEqual(["Dev"]);
    expect(filterThreads(rows, "9X").map((x) => x.with.displayName)).toEqual(["Ana"]);
    expect(filterThreads(rows, " ")).toHaveLength(2);
  });
});

describe("notices", () => {
  const ev = (over: Partial<ActivityEvent>): ActivityEvent => ({ id: "1", at: 10, t: "", agent: "xorr", action: "", detail: "", amount: "", kind: "risk", ...over });
  it("keeps only the agent rows that would have pushed", () => {
    expect(interruptionFor(ev({ kind: "trade", action: "Bought 0.1234 SOL" }))).toBe("dca-executed");
    expect(interruptionFor(ev({ kind: "block", action: "Skipped WETH" }))).toBe("strategy-blocked");
    expect(interruptionFor(ev({ action: "Wallet connected" }))).toBeNull();
    expect(interruptionFor(ev({ agent: "Drawdown Guard", action: "SOL fell 5%" }))).toBe("alert-fired");
    expect(interruptionFor(ev({ agent: "Drawdown Guard", action: "Nothing to do for SOL" }))).toBeNull();
  });
  it("merges calls, fired alerts and agent rows, newest first, by tab", () => {
    const call = { id: 7, kind: "call", text: "", call: { kind: "perps", market: "SOL", venue: "phoenix", side: "long", entryPrice: 1 }, author: { userId: "u", wallet: W, walletShort: "", role: null }, createdAt: "2026-11-18T06:00:00Z", copyCount: 0, copiedByMe: false, crew: { id: "c", name: "SOL Majors", handle: "sol" } } as FeedCall;
    const src = {
      calls: [call],
      alerts: [{ id: "a", name: "SOL under 70", lastFiredAt: "2026-11-18T07:00:00Z" }, { id: "b", name: "Never fired" }],
      activity: [ev({ id: "x", at: Date.parse("2026-11-18T08:00:00Z"), kind: "trade", action: "Sold 1.0000 SOL" }), ev({ id: "y", action: "Wallet connected" })],
    };
    expect(notices(src, "all").map((n) => n.key)).toEqual(["ax", "la", "c7"]);
    expect(notices(src, "alerts").map((n) => n.key)).toEqual(["la"]);
    expect(notices({}, "all")).toEqual([]);
  });
});

describe("leaderboard", () => {
  const l = (rank: number, wallet: string, calls = 1, copies = 0): Leader => ({ rank, userId: wallet, wallet, walletShort: wallet, calls, copies, crews: 1 });
  it("stands second, first, third with open spots left open", () => {
    expect(podium([l(1, "a"), l(2, "b")]).map((x) => x?.wallet)).toEqual(["b", "a", undefined]);
    expect(podium([])).toEqual([undefined, undefined, undefined]);
  });
  it("searches and re-sorts, ties by rank", () => {
    const rows = [l(1, "aaa", 1, 9), l(2, "bbb", 5, 2), l(3, "abc", 5, 1)];
    expect(leaderRows(rows, "", "calls").map((x) => x.wallet)).toEqual(["bbb", "abc", "aaa"]);
    expect(leaderRows(rows, "a", "copies").map((x) => x.wallet)).toEqual(["aaa", "abc"]);
    expect(leaderRows(rows, "@dev", "copies", new Map([["bbb", { wallet: "bbb", displayName: null, handle: "dev" }]])).map((x) => x.wallet)).toEqual(["bbb"]);
  });
});

describe("permission", () => {
  const now = Date.UTC(2026, 10, 19);
  const d = (over: Partial<Delegation>): Delegation => ({ delegatePubkey: "D", ownerPubkey: W, dailyCapUsd: 100, expiresAt: now + DAY, grantedAt: now - DAY, revoked: false, spentTodayUsd: 25, ...over });
  it("never calls a failed read 'not granted'", () => {
    expect(permissionState(undefined, { error: new Error("x") })).toBe("unknown");
    expect(permissionState(undefined)).toBe("asking");
    expect(permissionState(null)).toBe("none");
  });
  it("judges disconnected, expired, stopped and live in the phone's order", () => {
    expect(permissionState(d({ delegateIsCurrent: false }), { now })).toBe("disconnected");
    expect(permissionState(d({ expiresAt: now - 1 }), { now })).toBe("expired");
    expect(permissionState(d({ revoked: true, expiresAt: now - 1 }), { now })).toBe("stopped");
    expect(permissionState(d({}), { now })).toBe("live");
  });
  it("says what is running in a sentence that survives one", () => {
    expect(permissionLine("live", { agents: 1, strategies: 2 })).toBe("1 agent and 2 strategies can trade within your limits.");
    expect(permissionLine("live", { agents: 0, strategies: 0 })).toMatch(/Nothing is running/);
    expect(permissionLine("live")).toMatch(/Couldn’t count/);
  });
  it("measures the cap and the term", () => {
    expect(capUsed(d({}))).toBe(0.25);
    expect(capUsed(d({ spentTodayUsd: undefined }))).toBeUndefined();
    expect(termLeft(d({}), now)).toBe(0.5);
    expect(termLeft(d({ grantedAt: null }), now)).toBeUndefined();
    expect(timeLeft(now + 2 * DAY + 5, now)).toEqual({ figure: "2d", words: "2 days" });
    expect(timeLeft(now + 30_000, now).figure).toBe("0m");
    expect(timeLeft(undefined, now).figure).toBe("—");
  });
});

describe("position", () => {
  it("reads a venue position, deriving the mark and leverage it can", () => {
    const v = fromVenue("phoenix", { market: "SOL-PERP", side: "Short", entryPrice: 100, baseUnits: 2, unrealizedPnlUsd: 10, collateralUsd: 50, liquidationPrice: 140 });
    expect(v).toMatchObject({ base: "SOL", side: "short", mark: 95, sizeUsd: 190, leverage: 3.8, liq: 140, status: "open" });
    expect(roiOf(v)).toEqual({ pct: 20, basis: "margin" });
    expect(liqDistance(v)).toBeCloseTo(47.37, 1);
  });
  it("reads a booked fill without inventing its profit", () => {
    const f: Fill = { signature: "sig", kind: "perps", market: "SOL", venue: "phoenix", side: "long", amount: "20", amountUnit: "USDC", leverage: 3, units: 0.8, price: 75, priceUnit: "USD", notional: 60, notionalUnit: "USD", landedAt: "2026-11-18T06:00:00Z", solscan: "" };
    expect(fromFill(f)).toMatchObject({ side: "long", status: "filled", entry: 75, sizeUsd: 60, marginUsd: 20, pnlUsd: null });
    expect(fromFill({ ...f, side: "close" })).toMatchObject({ status: "closed", exit: 75, entry: null });
    expect(fromFill({ ...f, kind: "stocks", side: "buy" }).side).toBeNull();
  });
  it("chooses a chart window and trims to the hold", () => {
    const now = Date.UTC(2026, 10, 19);
    expect(chartDays(null, null, now)).toBe(7);
    expect(chartDays(now - 2 * 3_600_000, null, now)).toBe(1);
    expect(chartDays(now - 20 * DAY, null, now)).toBe(30);
    const rows: OhlcRow[] = Array.from({ length: 48 }, (_, i) => [now - (48 - i) * 3_600_000, 1, 1, 1, 1]);
    expect(holdWindow(rows, now - 6 * 3_600_000, null, now).length).toBeLessThan(48);
    expect(heldFor(90 * 60_000)).toBe("1h 30m");
    expect(heldFor(20_000)).toBe("under a minute");
  });
  it("writes and reads its own paths", () => {
    expect(positionHref({ venue: "phoenix", market: "SOL-PERP", owner: W, side: "Long" })).toBe(`/position/phoenix/SOL-PERP?owner=${W}&side=long`);
    expect(positionHref({ signature: "abc" })).toBe("/position/fill/abc");
    expect(parsePositionPath(["fill", "abc"])).toEqual({ kind: "fill", signature: "abc" });
    expect(parsePositionPath(["phoenix", "SOL-PERP"])).toEqual({ kind: "venue", venue: "phoenix", market: "SOL-PERP" });
    expect(parsePositionPath(["phoenix"])).toBeNull();
  });
});

describe("byAuthor", () => {
  it("matches the server's short author wallet, and yours by isYou", () => {
    const rows = [{ id: "1", author: { wallet: "5qqn…opwe" } }, { id: "2", author: { wallet: "CDRs…m7No", isYou: true } }];
    expect(byAuthor(rows, W, false).map((r) => r.id)).toEqual(["1"]);
    expect(byAuthor(rows, "Other1111111111111111111111111111", true).map((r) => r.id)).toEqual(["2"]);
  });
});

describe("kill switch transaction", () => {
  it("revokes every delegated account once, the USDC account first, under its own program", async () => {
    const { PublicKey } = await import("@solana/web3.js");
    const { ataOf, revokeInstructions, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } = await import("@/components/social/revoke");
    const owner = new PublicKey(W);
    const usdc = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    const ata = ataOf(owner, usdc);
    const other = new PublicKey("CsHK7Qw42HK6HEKGtvziRGscRSsbkWQ5sW4kCKeY91Mx");
    const ixs = revokeInstructions(owner, usdc, [
      { account: other, programId: TOKEN_2022_PROGRAM },
      { account: ata, programId: TOKEN_PROGRAM },
      { account: other, programId: TOKEN_2022_PROGRAM },
    ]);
    expect(ixs).toHaveLength(2);
    expect(ixs[0]!.keys[0]!.pubkey.equals(ata)).toBe(true);
    expect(ixs[0]!.programId.equals(TOKEN_PROGRAM)).toBe(true);
    expect(ixs[1]!.programId.equals(TOKEN_2022_PROGRAM)).toBe(true);
    expect([...ixs[0]!.data]).toEqual([5]);
    expect(ixs[0]!.keys[1]).toMatchObject({ isSigner: true, isWritable: false });
    expect(revokeInstructions(owner, usdc, [])).toEqual([]);
    // web3.js is a heavy first import on a loaded machine.
  }, 30_000);
});

describe("price alerts", () => {
  it("checks a draft before asking", () => {
    expect(priceAlertProblem({ symbol: "", direction: "above", level: "80" })).toBe("Pick a market");
    expect(priceAlertProblem({ symbol: "SOL", direction: "above", level: "0" })).toBe("Enter a price above zero");
    expect(priceAlertProblem({ symbol: "SO L", direction: "below", level: "5" })).toMatch(/ticker/);
    expect(priceAlertProblem({ symbol: "SOL", direction: "below", level: "70.5" })).toBeNull();
  });
  it("builds the body the server takes, keeping an xStock's lowercase x", () => {
    expect(priceAlertBody({ symbol: " sol ", direction: "above", level: "80" })).toEqual({
      kind: "price",
      symbol: "SOL",
      name: "SOL above $80",
      detail: "Tells you when SOL goes above $80.",
      config: { above: 80 },
    });
    expect(priceAlertBody({ symbol: "TSLAx", direction: "below", level: "300.5" }).symbol).toBe("TSLAx");
    expect(priceAlertBody({ symbol: "bonk", direction: "below", level: "0.00002" }).name).toBe("BONK below $0.00002");
  });
});
