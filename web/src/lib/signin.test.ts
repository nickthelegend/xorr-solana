import { describe, expect, it } from "vitest";
import { signInMessage } from "./signin";

describe("signInMessage", () => {
  it("names the origin and the dashboard setting when Privy refuses the origin", () => {
    const m = signInMessage(new Error("Origin not allowed"), "http://localhost:8736");
    expect(m).toContain("http://localhost:8736");
    expect(m).toMatch(/allowed domains in the Privy dashboard/);
  });
  it("passes any other failure through in Privy's words", () => {
    expect(signInMessage(new Error("Invalid code"), "x")).toBe("Invalid code");
    expect(signInMessage(undefined, "x")).toBe("Sign-in failed.");
  });
});
