"use client";

import { useCallback, useEffect, useState } from "react";

export type Load<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error"; message: string };

/** One read of this site's own JSON routes, as a settled state: the body, or the reason there is none. */
async function readJson<T>(url: string): Promise<Load<T>> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!body) return { state: "error", message: `the site's ${url} route answered HTTP ${res.status}` };
    if (!res.ok || body.error) return { state: "error", message: body.error ?? `HTTP ${res.status}` };
    return { state: "ok", data: body };
  } catch {
    return { state: "error", message: "this page could not reach the site's live route" };
  }
}

/**
 * Read one of this site's own JSON routes, refreshing every `everyMs` while the page is visible. A refresh keeps the
 * last answer on screen until the new one settles; only the first read shows the loading state. A failed refresh shows
 * the failure rather than an old number dressed as current.
 */
export function useJson<T>(url: string, everyMs = 60_000): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const run = () =>
      readJson<T>(url).then((next) => {
        if (alive) setLoad(next);
      });
    void run();
    const t = everyMs
      ? setInterval(() => {
          if (document.visibilityState === "visible") void run();
        }, everyMs)
      : null;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [url, everyMs, attempt]);

  const retry = useCallback(() => {
    setLoad({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return [load, retry];
}

export function timeUtc(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}
