import { describe, expect, it } from "vitest";
import { activeAmount } from "./quickBuy";

describe("activeAmount", () => {
  it("uses the server presets until the person edits them", () => {
    expect(activeAmount({ preset: 1, amounts: null }, ["0.1", "0.5", "1"])).toBe("0.5");
    expect(activeAmount({ preset: 2, amounts: ["0.2", "0.4", "2"] }, ["0.1", "0.5", "1"])).toBe("2");
  });
  it("has no amount when the server sent none", () => {
    expect(activeAmount({ preset: 0, amounts: null }, undefined)).toBeNull();
  });
});
