/**
 * Every failure the executor can hand a screen, in words. Pure, so the mapping is unit-tested (errors.test.ts).
 *
 * The executor answers a refusal with a JSON body that usually names its reason (`{ error, detail }`); a read that needs
 * a credential the deployment does not have answers `{ status: "blocked", error: "Setup required: ..." }`. A screen
 * shows the server's own sentence rather than a status code, and never pretends a refusal was an empty result.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
    readonly path: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class NetworkError extends Error {
  constructor(readonly path: string, readonly base: string, cause?: unknown) {
    super(`Can't reach the XORR server at ${base}.`, { cause });
    this.name = "NetworkError";
  }
}

export class TimeoutError extends Error {
  constructor(readonly path: string, readonly ms: number) {
    super(`The XORR server did not answer within ${Math.round(ms / 1000)}s.`);
    this.name = "TimeoutError";
  }
}

export type FailureKind =
  | "beta"
  | "signed-out"
  | "setup"
  | "no-wallet"
  | "rate-limited"
  | "unavailable"
  | "refused"
  | "network"
  | "timeout"
  | "unknown";

export type Failure = { kind: FailureKind; title: string; detail: string; status?: number };

type Body = { error?: unknown; detail?: unknown; message?: unknown; status?: unknown; reason?: unknown } | null;

function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** True when the executor refused because the caller is not in the closed beta. */
export function isBetaRefusal(status: number, body: unknown): boolean {
  return status === 403 && text((body as Body)?.error) === "beta_required";
}

/** The "Setup required: ..." sentence a blocked read carries, if it carries one. */
export function setupRequired(body: unknown): string | null {
  const b = body as Body;
  for (const v of [b?.error, b?.detail, b?.message]) {
    const t = text(v);
    if (t && /setup required/i.test(t)) return t;
  }
  return null;
}

export function describe(e: unknown): Failure {
  if (e instanceof NetworkError) return { kind: "network", title: "Server unreachable", detail: e.message };
  if (e instanceof TimeoutError) return { kind: "timeout", title: "No answer", detail: e.message };
  if (e instanceof ApiError) {
    const b = e.body as Body;
    const said = text(b?.detail) ?? text(b?.message) ?? text(b?.error) ?? text(b?.reason);
    if (isBetaRefusal(e.status, b))
      return { kind: "beta", title: "Invite required", detail: said ?? "XORR is in closed beta.", status: e.status };
    if (e.status === 401)
      return { kind: "signed-out", title: "Signed out", detail: "Your session ended. Sign in again.", status: 401 };
    const setup = setupRequired(b);
    if (setup) return { kind: "setup", title: "Setup required", detail: setup, status: e.status };
    if (text(b?.error) === "no_wallet")
      return { kind: "no-wallet", title: "No wallet yet", detail: said ?? "This account has no wallet yet.", status: e.status };
    if (e.status === 429)
      return { kind: "rate-limited", title: "Slow down", detail: said ?? "Too many requests. Try again in a minute.", status: 429 };
    if (e.status >= 500)
      return { kind: "unavailable", title: "Source unavailable", detail: said ?? `The server answered ${e.status}.`, status: e.status };
    return { kind: "refused", title: "Refused", detail: said ?? `The server answered ${e.status}.`, status: e.status };
  }
  if (e instanceof Error) return { kind: "unknown", title: "Something failed", detail: e.message };
  return { kind: "unknown", title: "Something failed", detail: String(e) };
}
