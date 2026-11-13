import { describe, expect, it } from "vitest";
import { DASH, age, compactNumber, compactUsd, pct, price, shortAddress, signedUsd, tone, units, usd } from "./format";

describe("compactUsd", () => {
  it("uses lowercase terminal suffixes", () => {
    expect(compactUsd(2_160_000)).toBe("$2.16m");
    expect(compactUsd(653_540)).toBe("$653.54k");
    expect(compactUsd(979.11)).toBe("$979.11");
    expect(compactUsd(1_200_000_000)).toBe("$1.20b");
    expect(compactUsd(-12_500)).toBe("-$12.50k");
  });
  it("draws a missing value as a dash, never zero", () => {
    expect(compactUsd(null)).toBe(DASH);
    expect(compactUsd(undefined)).toBe(DASH);
    expect(compactUsd(Number.NaN)).toBe(DASH);
  });
});

describe("compactNumber", () => {
  it("compacts counts", () => {
    expect(compactNumber(8610)).toBe("8.61k");
    expect(compactNumber(330)).toBe("330");
    expect(compactNumber(null)).toBe(DASH);
  });
});

describe("price", () => {
  it("writes tiny prices with a subscript zero count", () => {
    expect(price(0.000002192)).toBe("$0.0₅2192");
    expect(price(0.0001)).toBe("$0.0₃1");
    expect(price(0.00032)).toBe("$0.0₃32");
  });
  it("writes ordinary prices plainly", () => {
    expect(price(0.0136)).toBe("$0.0136");
    expect(price(2.3456)).toBe("$2.346");
    expect(price(79.93)).toBe("$79.93");
    expect(price(163.2)).toBe("$163.20");
    expect(price(97_123.4)).toBe("$97,123.4");
    expect(price(0)).toBe("$0");
    expect(price(null)).toBe(DASH);
  });
});

describe("pct and tone", () => {
  it("signs a change", () => {
    expect(pct(128.6411)).toBe("+128.64%");
    expect(pct(-1.52)).toBe("-1.52%");
    expect(pct(0.001)).toBe("0.00%");
    expect(pct(null)).toBe(DASH);
  });
  it("names the colour of a change", () => {
    expect(tone(3)).toBe("up");
    expect(tone(-3)).toBe("down");
    expect(tone(0)).toBe("flat");
    expect(tone(null)).toBe("flat");
  });
});

describe("age", () => {
  const now = Date.parse("2026-11-13T12:00:00Z");
  it("uses terminal shorthand", () => {
    expect(age("2026-11-13T12:00:00Z", now)).toBe("0s");
    expect(age("2026-11-13T11:59:15Z", now)).toBe("45s");
    expect(age("2026-11-13T11:43:00Z", now)).toBe("17m");
    expect(age("2026-11-13T08:00:00Z", now)).toBe("4h");
    expect(age("2026-10-26T12:00:00Z", now)).toBe("18d");
    expect(age("2026-08-13T12:00:00Z", now)).toBe("3mo");
    expect(age("2024-11-01T12:00:00Z", now)).toBe("2y");
  });
  it("never goes negative and dashes garbage", () => {
    expect(age("2026-11-13T12:05:00Z", now)).toBe("0s");
    expect(age("not a date", now)).toBe(DASH);
    expect(age(null, now)).toBe(DASH);
  });
});

describe("addresses and money", () => {
  it("shortens an address", () => {
    expect(shortAddress("J8DoFcBbR62DkZeR4VEEM8yMPz4YN6287sv6WowTcsoS")).toBe("J8Do…csoS");
    expect(shortAddress("abc")).toBe("abc");
    expect(shortAddress(null)).toBe(DASH);
  });
  it("signs P&L", () => {
    expect(signedUsd(1.64)).toBe("+$1.64");
    expect(signedUsd(-0.013)).toBe("-$0.01");
    expect(signedUsd(0.001)).toBe("$0.00");
  });
  it("formats balances and units", () => {
    expect(usd(1234.5)).toBe("$1,234.50");
    expect(units(0.5)).toBe("0.5");
    expect(units(1250)).toBe("1,250");
    expect(units(0.000123)).toBe("0.000123");
  });
});
