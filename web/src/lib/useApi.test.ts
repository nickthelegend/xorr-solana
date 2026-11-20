import { describe, expect, it } from "vitest";
import { retryDelay } from "./useApi";

describe("retryDelay", () => {
  it("waits the base delay after the first failure", () => {
    expect(retryDelay(8_000, 1)).toBe(8_000);
  });
  it("doubles for each failure in a row", () => {
    expect(retryDelay(8_000, 2)).toBe(16_000);
    expect(retryDelay(8_000, 3)).toBe(32_000);
  });
  it("never waits more than a minute", () => {
    expect(retryDelay(8_000, 9)).toBe(60_000);
  });
  it("treats a missing count as one failure", () => {
    expect(retryDelay(10_000, 0)).toBe(10_000);
  });
});
