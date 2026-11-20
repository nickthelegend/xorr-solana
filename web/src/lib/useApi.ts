"use client";
/**
 * A small shared read cache: one in-flight request per key, results kept between pages so navigating back draws at
 * once, and an optional poll. Built on useSyncExternalStore so a screen re-renders only when its own key changes.
 *
 * `persist` keeps a key's last answer in this browser's storage, so a reload draws the last listing at once and
 * revalidates behind it (public market listings only; nothing about the person is written there). A kept answer older
 * than `persist` milliseconds is ignored, and every kept answer is dropped at sign-out.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

type Snap<T> = { data?: T; error?: unknown; loading: boolean; at: number; fails?: number };
type Entry = { snap: Snap<unknown>; promise?: Promise<void>; subs: Set<() => void> };

const EMPTY: Snap<never> = { loading: false, at: 0 };
const entries = new Map<string, Entry>();

const KEEP_PREFIX = "xorr:web:keep:";
/** Keys whose answers are kept in storage, with how old a kept answer may be. */
const kept = new Map<string, number>();
const hydrated = new Set<string>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Draw a kept answer before the first request for a key goes out. Runs once per key per page load. */
function hydrate(key: string, maxAgeMs: number) {
  kept.set(key, maxAgeMs);
  if (hydrated.has(key)) return;
  hydrated.add(key);
  const e = entry(key);
  if (e.snap.at) return;
  try {
    const raw = storage()?.getItem(KEEP_PREFIX + key);
    if (!raw) return;
    const { at, data } = JSON.parse(raw) as { at: number; data: unknown };
    if (!Number.isFinite(at) || Date.now() - at > maxAgeMs) return;
    e.snap = { data, at, loading: false, error: undefined };
  } catch {
    // A kept answer that does not parse is simply not drawn.
  }
}

function keep(key: string, data: unknown, at: number) {
  if (!kept.has(key)) return;
  try {
    storage()?.setItem(KEEP_PREFIX + key, JSON.stringify({ at, data }));
  } catch {
    // Storage full or blocked: the next reload waits for the server, as before.
  }
}

function entry(key: string): Entry {
  let e = entries.get(key);
  if (!e) {
    e = { snap: { loading: false, at: 0 }, subs: new Set() };
    entries.set(key, e);
  }
  return e;
}

function set(key: string, patch: Partial<Snap<unknown>>) {
  const e = entry(key);
  e.snap = { ...e.snap, ...patch };
  e.subs.forEach((f) => f());
}

export function load<T>(key: string, fn: () => Promise<T>): Promise<void> {
  const e = entry(key);
  if (e.promise) return e.promise;
  set(key, { loading: true });
  e.promise = fn()
    .then(
      (data) => {
        const at = Date.now();
        set(key, { data, error: undefined, at, loading: false, fails: 0 });
        keep(key, data, at);
      },
      (error) => set(key, { error, at: Date.now(), loading: false, fails: (e.snap.fails ?? 0) + 1 }),
    )
    .finally(() => {
      e.promise = undefined;
    });
  return e.promise;
}

/** Put a known value in the cache (after a write that returns the new state). */
export function prime<T>(key: string, data: T) {
  set(key, { data, error: undefined, at: Date.now(), loading: false });
}

/** Forget everything: a sign-out must not leave the last person's data on screen. */
export function clearApiCache() {
  const s = storage();
  try {
    for (let i = (s?.length ?? 0) - 1; i >= 0; i--) {
      const k = s!.key(i);
      if (k?.startsWith(KEEP_PREFIX)) s!.removeItem(k);
    }
  } catch {
    // Nothing kept, or storage blocked.
  }
  hydrated.clear();
  for (const [key, e] of entries) {
    e.snap = { loading: false, at: 0 };
    e.subs.forEach((f) => f());
    if (e.subs.size === 0) entries.delete(key);
  }
}

/**
 * How long to wait before asking again after `fails` failures in a row: `base`, doubling, at most a minute. A source
 * that rate-limits (GeckoTerminal's shared budget answers 429 for a while) is asked again on its own, and less often the
 * longer it keeps refusing.
 */
export function retryDelay(base: number, fails: number) {
  return Math.min(60_000, base * 2 ** Math.max(0, fails - 1));
}

export function useApi<T>(
  key: string | null,
  fn: () => Promise<T>,
  opts: {
    refreshMs?: number;
    staleMs?: number;
    persist?: number;
    /** After a failure, ask again on its own after this long (doubling per failure in a row, at most a minute). */
    retryMs?: number;
  } = {},
): { data?: T; error?: unknown; loading: boolean; reload: () => void; updatedAt: number; retryAt: number | null } {
  const { refreshMs, staleMs = 20_000, persist, retryMs } = opts;
  if (key && persist && typeof window !== "undefined") hydrate(key, persist);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!key) return () => {};
      const e = entry(key);
      e.subs.add(cb);
      return () => void e.subs.delete(cb);
    },
    [key],
  );
  const snap = useSyncExternalStore(
    subscribe,
    () => (key ? (entry(key).snap as Snap<T>) : EMPTY),
    () => EMPTY,
  );
  useEffect(() => {
    if (!key) return;
    const e = entry(key);
    if (!e.snap.at || Date.now() - e.snap.at > staleMs) void load(key, () => fnRef.current());
    if (!refreshMs) return;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void load(key, () => fnRef.current());
    }, refreshMs);
    return () => clearInterval(t);
  }, [key, refreshMs, staleMs]);
  const retryAt = key && retryMs && snap.error && !snap.loading ? snap.at + retryDelay(retryMs, snap.fails ?? 1) : null;
  useEffect(() => {
    if (!key || retryAt == null) return;
    const t = setTimeout(() => void load(key, () => fnRef.current()), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(t);
  }, [key, retryAt]);
  const reload = useCallback(() => {
    if (key) void load(key, () => fnRef.current());
  }, [key]);
  return {
    data: snap.data,
    error: snap.error,
    loading: snap.loading || (!!key && snap.at === 0),
    reload,
    updatedAt: snap.at,
    retryAt,
  };
}

const NO_SNAPS: Snap<never>[] = [];
const listCache = new Map<string, { snaps: Snap<unknown>[] }>();

/**
 * Several keys of the same read at once (the pages of a feed), each cached, kept and refreshed like `useApi`. The list
 * of answers keeps its identity until one of them changes, so a screen re-renders only then.
 */
export function useApiKeys<T>(
  keys: readonly string[],
  fn: (key: string) => Promise<T>,
  opts: { staleMs?: number; persist?: number; retryMs?: number } = {},
): { snaps: Snap<T>[]; reload: (key: string) => void } {
  const { staleMs = 20_000, persist, retryMs } = opts;
  const joined = keys.join("\n");
  if (persist && typeof window !== "undefined") for (const k of keys) hydrate(k, persist);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const subscribe = useCallback(
    (cb: () => void) => {
      const list = joined ? joined.split("\n") : [];
      for (const k of list) entry(k).subs.add(cb);
      return () => {
        for (const k of list) entry(k).subs.delete(cb);
      };
    },
    [joined],
  );
  const snaps = useSyncExternalStore(
    subscribe,
    () => {
      if (!joined) return NO_SNAPS;
      const now = joined.split("\n").map((k) => entry(k).snap);
      const last = listCache.get(joined);
      if (last && last.snaps.length === now.length && last.snaps.every((x, i) => x === now[i])) return last.snaps as Snap<T>[];
      listCache.set(joined, { snaps: now });
      return now as Snap<T>[];
    },
    () => NO_SNAPS,
  );
  useEffect(() => {
    for (const k of joined ? joined.split("\n") : []) {
      const e = entry(k);
      if (!e.promise && (!e.snap.at || Date.now() - e.snap.at > staleMs)) void load(k, () => fnRef.current(k));
    }
  }, [joined, staleMs]);
  // A page that failed is asked again on its own, backing off while the source keeps refusing.
  const failed = snaps.map((x, i) => (x.error && !x.loading ? `${i}:${x.at}:${x.fails ?? 1}` : "")).join(",");
  useEffect(() => {
    if (!retryMs || !failed.replace(/,/g, "")) return;
    const list = joined.split("\n");
    const timers = list.flatMap((k) => {
      const x = entry(k).snap;
      if (!x.error || x.loading) return [];
      return [setTimeout(() => void load(k, () => fnRef.current(k)), Math.max(0, x.at + retryDelay(retryMs, x.fails ?? 1) - Date.now()))];
    });
    return () => timers.forEach(clearTimeout);
  }, [failed, joined, retryMs]);
  const reload = useCallback((k: string) => void load(k, () => fnRef.current(k)), []);
  return { snaps, reload };
}
