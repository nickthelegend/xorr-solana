import { describe, expect, it } from "vitest";
import { ApiError, NetworkError, TimeoutError, describe as describeFailure, isBetaRefusal, setupRequired } from "./errors";

const err = (status: number, body: unknown) => new ApiError(status, `${status}`, body, "/x");

describe("describe", () => {
  it("recognises the closed-beta gate", () => {
    const f = describeFailure(err(403, { error: "beta_required", detail: "XORR is invite-only right now." }));
    expect(f.kind).toBe("beta");
    expect(f.detail).toBe("XORR is invite-only right now.");
    expect(isBetaRefusal(403, { error: "beta_required" })).toBe(true);
    expect(isBetaRefusal(403, { error: "forbidden" })).toBe(false);
  });
  it("shows a blocked read's Setup required sentence as it was said", () => {
    const body = { status: "blocked", error: "Setup required: XORR_KEEPER_PUBLIC_KEY (provision the keeper)" };
    const f = describeFailure(err(409, body));
    expect(f.kind).toBe("setup");
    expect(f.detail).toBe(body.error);
    expect(setupRequired({ error: "Verified caller region required; Setup required: PREDICT_REGION_SECRET" })).toMatch(
      /PREDICT_REGION_SECRET/,
    );
    expect(setupRequired({ error: "nope" })).toBeNull();
  });
  it("maps a session end, a missing wallet and rate limits", () => {
    expect(describeFailure(err(401, undefined)).kind).toBe("signed-out");
    expect(describeFailure(err(400, { error: "no_wallet", detail: "No wallet for this user." })).kind).toBe("no-wallet");
    expect(describeFailure(err(429, {})).kind).toBe("rate-limited");
  });
  it("prefers the server's own sentence for a refusal", () => {
    const f = describeFailure(err(400, { error: "Connect a Solana mainnet wallet" }));
    expect(f.kind).toBe("refused");
    expect(f.detail).toBe("Connect a Solana mainnet wallet");
    expect(describeFailure(err(502, { error: "GeckoTerminal is limiting requests right now (HTTP 429)" })).detail).toMatch(
      /GeckoTerminal/,
    );
    expect(describeFailure(err(503, undefined)).detail).toBe("The server answered 503.");
  });
  it("names transport failures", () => {
    expect(describeFailure(new NetworkError("/x", "http://localhost:8732")).kind).toBe("network");
    expect(describeFailure(new TimeoutError("/x", 45_000)).detail).toMatch(/45s/);
    expect(describeFailure(new Error("boom")).detail).toBe("boom");
  });
});
