import { describe, expect, it } from "vitest";
import { nextStep, onboardingFrom, rankVenues, type PerpCompare } from "./perps";

const steps = [
  { id: "fund_sol", title: "Keep SOL for fees", detail: "", done: true, kind: "wallet" },
  { id: "register", title: "Register", detail: "", done: false, kind: "build", build: { method: "POST" as const, path: "/perps/phoenix/onboarding/register", body: { owner: "O" } } },
];

const compare: PerpCompare = {
  best: { venue: "bullet", ok: true, transport: "message", onboarding: null, quote: { entryPrice: 80.087, fee: 0 }, effectiveEntry: 80.087 },
  bestReady: null,
  alternatives: [
    { venue: "phoenix", ok: true, onboarding: { venue: "phoenix", needs: "onboarding", canOpen: false, steps }, quote: { entryPrice: 80.11, fee: 0.0067 }, effectiveEntry: 80.117 },
    { venue: "adrena", ok: false, error: "Oracle cache stale", quote: null },
    { venue: "jupperps", ok: true, onboarding: { venue: "jupperps", canOpen: true, steps: [] }, quote: { entryPrice: 80.2 } },
    { venue: "bullet", ok: true, quote: { entryPrice: 80.087 }, effectiveEntry: 80.087 },
  ],
};

describe("rankVenues", () => {
  it("lists each venue once, cheapest first for a long, failures last", () => {
    const r = rankVenues(compare, "long");
    expect(r.map((v) => v.venue)).toEqual(["bullet", "phoenix", "jupperps", "adrena"]);
    expect(r.map((v) => v.rank)).toEqual([1, 2, 3, null]);
    expect(r[0]!.best).toBe(true);
  });
  it("puts the richest entry first for a short", () => {
    expect(rankVenues(compare, "short").map((v) => v.venue).slice(0, 3)).toEqual(["jupperps", "phoenix", "bullet"]);
  });
  it("calls a venue ready or in need of setup only when the server said so", () => {
    const r = rankVenues(compare, "long");
    const v = (id: string) => r.find((x) => x.venue === id)!;
    expect([v("phoenix").ready, v("phoenix").needsSetup]).toEqual([false, true]);
    expect([v("jupperps").ready, v("jupperps").needsSetup]).toEqual([true, false]);
    expect([v("bullet").ready, v("bullet").needsSetup]).toEqual([false, false]);
    expect(v("adrena").ready).toBe(false);
  });
});

describe("onboarding", () => {
  it("reads a 409 onboarding refusal", () => {
    const o = onboardingFrom({ needs: "onboarding", venue: "phoenix", canOpen: false, state: "needs_registration", steps });
    expect(o?.venue).toBe("phoenix");
    expect(nextStep(o!)?.id).toBe("register");
  });
  it("ignores any other body", () => {
    expect(onboardingFrom({ error: "Insufficient USDC" })).toBeNull();
    expect(onboardingFrom(undefined)).toBeNull();
  });
});
