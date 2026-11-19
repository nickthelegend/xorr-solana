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

type Snap<T> = { data?: T; error?: unknown; loading: boolean; at: number };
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
        set(key, { data, error: undefined, at, loading: false });
        keep(key, data, at);
      },
      (error) => set(key, { error, at: Date.now(), loading: false }),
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

export function useApi<T>(
  key: string | null,
  fn: () => Promise<T>,
  opts: { refreshMs?: number; staleMs?: number; persist?: number } = {},
): { data?: T; error?: unknown; loading: boolean; reload: () => void; updatedAt: number } {
  const { refreshMs, staleMs = 20_000, persist } = opts;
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
  const reload = useCallback(() => {
    if (key) void load(key, () => fnRef.current());
  }, [key]);
  return {
    data: snap.data,
    error: snap.error,
    loading: snap.loading || (!!key && snap.at === 0),
    reload,
    updatedAt: snap.at,
  };
}
