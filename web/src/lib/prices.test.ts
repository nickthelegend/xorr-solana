import { describe, expect, it } from "vitest";
import { MICRO_USD, cents, impliedPct, jupiterCents, jupiterUsd } from "./prices";

describe("Jupiter micro-USD prices", () => {
  it("converts micro-USD to cents and dollars", () => {
    expect(jupiterCents(850_000)).toBe(85);
    expect(jupiterCents(650_000)).toBe(65);
    expect(jupiterUsd(650_000)).toBe(0.65);
    expect(jupiterCents(MICRO_USD)).toBe(100);
    expect(jupiterCents(0)).toBe(0);
  });
  it("treats a value no $1 contract can have as missing", () => {
    expect(jupiterCents(65_000_000)).toBeNull();
    expect(jupiterCents(-1)).toBeNull();
    expect(jupiterCents(Number.NaN)).toBeNull();
    expect(jupiterCents(null)).toBeNull();
    expect(jupiterUsd(undefined)).toBeNull();
  });
});

describe("cents and implied odds", () => {
  it("writes cents", () => {
    expect(cents(65)).toBe("65¢");
    expect(cents(0.5)).toBe("0.5¢");
    expect(cents(null)).toBe("—");
  });
  it("clamps implied odds to 0-100", () => {
    expect(impliedPct(64.6)).toBe(65);
    expect(impliedPct(120)).toBe(100);
    expect(impliedPct(null)).toBeNull();
  });
});
