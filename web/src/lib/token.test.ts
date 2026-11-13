import { describe, expect, it } from "vitest";
import { chooseBearer, devAuthAllowed, isSolanaAddress } from "./token";

const ADDR = "J8DoFcBbR62DkZeR4VEEM8yMPz4YN6287sv6WowTcsoS";

describe("devAuthAllowed", () => {
  it("needs the flag and a non-production build", () => {
    expect(devAuthAllowed({ flag: "1", nodeEnv: "development" })).toBe(true);
    expect(devAuthAllowed({ flag: "1", nodeEnv: "production" })).toBe(false);
    expect(devAuthAllowed({ flag: "0", nodeEnv: "development" })).toBe(false);
    expect(devAuthAllowed({ flag: undefined, nodeEnv: "development" })).toBe(false);
  });
  it("allows a production build only when it says it is a local build and talks to an executor on this machine", () => {
    const local = { flag: "1", nodeEnv: "production", localBuild: "1" };
    expect(devAuthAllowed({ ...local, apiUrl: "http://localhost:8732" })).toBe(true);
    expect(devAuthAllowed({ ...local, apiUrl: "http://127.0.0.1:8732" })).toBe(true);
    expect(devAuthAllowed({ ...local, apiUrl: "https://executor-production.up.railway.app" })).toBe(false);
    expect(devAuthAllowed({ ...local, apiUrl: "not a url" })).toBe(false);
    expect(devAuthAllowed({ flag: "1", nodeEnv: "production", apiUrl: "http://localhost:8732" })).toBe(false);
    expect(devAuthAllowed({ flag: "0", nodeEnv: "production", localBuild: "1", apiUrl: "http://localhost:8732" })).toBe(false);
  });
});

describe("chooseBearer", () => {
  it("uses the developer session when the build allows one", () => {
    expect(chooseBearer({ devAllowed: true, devAddress: ADDR, privyToken: "privy.jwt" })).toBe(`xorr-dev.${ADDR}`);
  });
  it("ignores a stored developer address in a build that does not allow one", () => {
    expect(chooseBearer({ devAllowed: false, devAddress: ADDR, privyToken: "privy.jwt" })).toBe("privy.jwt");
    expect(chooseBearer({ devAllowed: false, devAddress: ADDR, privyToken: null })).toBeNull();
  });
  it("ignores a malformed developer address", () => {
    expect(chooseBearer({ devAllowed: true, devAddress: "0xabc", privyToken: "privy.jwt" })).toBe("privy.jwt");
  });
  it("sends nothing rather than an empty bearer", () => {
    expect(chooseBearer({ devAllowed: true, devAddress: null, privyToken: "" })).toBeNull();
  });
  it("recognises base58 Solana addresses", () => {
    expect(isSolanaAddress(ADDR)).toBe(true);
    expect(isSolanaAddress("0OIl" + ADDR.slice(4))).toBe(false);
  });
});
