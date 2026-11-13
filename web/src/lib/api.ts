/**
 * The web app's only client for the XORR executor (`server/`). Every request carries the session's bearer (see
 * token.ts); a refusal becomes an `ApiError` holding the server's own body, so screens can say what it said.
 *
 * Reads are bounded at 45s, writes at 180s, as in the Expo client (`src/data/api.ts`): a swap has to quote, build,
 * simulate and land, and a write that gives up before the server answers invites a retry that spends twice.
 */
import { API_URL } from "./env";
import { ApiError, NetworkError, TimeoutError, isBetaRefusal } from "./errors";

const READ_TIMEOUT_MS = 45_000;
const WRITE_TIMEOUT_MS = 180_000;

let bearer: () => Promise<string | null> = async () => null;
const betaListeners = new Set<() => void>();
const signedOutListeners = new Set<() => void>();

/** The auth layer says how to get the current bearer. */
export function setBearerSource(fn: () => Promise<string | null>) {
  bearer = fn;
}

/** Called once per closed-beta refusal, so one place can take the person to the invite page. */
export function onBetaRequired(fn: () => void) {
  betaListeners.add(fn);
  return () => void betaListeners.delete(fn);
}

export function onSignedOut(fn: () => void) {
  signedOutListeners.add(fn);
  return () => void signedOutListeners.delete(fn);
}

function requestId() {
  const rnd = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${rnd}${Date.now().toString(16)}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new NetworkError(path, "(NEXT_PUBLIC_API_URL is not set)");
  const write = init.method != null && init.method !== "GET";
  const ms = write ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const id = requestId();
  try {
    const token = await bearer();
    let res: Response;
    try {
      res = await fetch(`${API_URL}${path}`, {
        ...init,
        signal: ctrl.signal,
        headers: {
          accept: "application/json",
          ...(init.body ? { "content-type": "application/json" } : {}),
          "x-request-id": id,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") throw new TimeoutError(path, ms);
      throw new NetworkError(path, API_URL, e);
    }
    const raw = await res.text().catch(() => "");
    let body: unknown;
    try {
      body = raw ? JSON.parse(raw) : undefined;
    } catch {
      body = raw;
    }
    if (!res.ok) {
      if (isBetaRefusal(res.status, body)) betaListeners.forEach((f) => f());
      if (res.status === 401) signedOutListeners.forEach((f) => f());
      throw new ApiError(res.status, `${res.status} ${res.statusText}`, body, path, id);
    }
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: <T>(path: string, headers?: Record<string, string>) => request<T>(path, { headers }),
  post: <T>(path: string, body: unknown, headers?: Record<string, string>) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body), headers }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
