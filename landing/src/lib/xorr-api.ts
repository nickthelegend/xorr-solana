import "server-only";

/**
 * Reads from the XORR executor's public, wallet-free routes (server/src/auth/middleware.ts `publicSurface`).
 *
 * The site reads them on its own server, not in the browser: the executor answers browsers only from its allowed
 * origins, and a server read can be cached once for every visitor. The address comes from `XORR_API_URL`; outside
 * production it falls back to the local executor on port 8732. A production build without it reports
 * "Setup required: XORR_API_URL" rather than reading anything else.
 */
const LOCAL_API_URL = "http://localhost:8732";

export function apiBase(): string | null {
  const raw = process.env.XORR_API_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "http:" || url.protocol === "https:") return url.toString().replace(/\/+$/, "");
    } catch {
      return null;
    }
    return null;
  }
  return process.env.NODE_ENV === "production" ? null : LOCAL_API_URL;
}

export class ApiUnavailable extends Error {
  constructor(
    message: string,
    readonly setup = false,
  ) {
    super(message);
  }
}

type Entry = { at: number; value: unknown; promise?: Promise<unknown> };
const cache = new Map<string, Entry>();

/**
 * GET a public route as JSON, shared and cached for `ttlMs` per path, with a hard timeout. A failed read is not
 * cached, so the next visitor tries again; a success is served to everyone until it ages out.
 */
export async function readPublic<T>(path: string, { ttlMs = 60_000, timeoutMs = 9_000 } = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new ApiUnavailable("Setup required: XORR_API_URL", true);
  const hit = cache.get(path);
  if (hit && !hit.promise && Date.now() - hit.at < ttlMs) return hit.value as T;
  if (hit?.promise) return hit.promise as Promise<T>;

  const promise = (async () => {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new ApiUnavailable(timedOut ? `No answer from ${path} within ${timeoutMs / 1000} s` : `Could not reach ${path}`);
    }
    if (!res.ok) throw new ApiUnavailable(`${path} answered HTTP ${res.status}`);
    return (await res.json()) as T;
  })();

  cache.set(path, { at: hit?.at ?? 0, value: hit?.value, promise });
  try {
    const value = await promise;
    cache.set(path, { at: Date.now(), value });
    return value;
  } catch (e) {
    if (hit && !hit.promise && hit.value !== undefined) cache.set(path, { at: hit.at, value: hit.value });
    else cache.delete(path);
    throw e;
  }
}
