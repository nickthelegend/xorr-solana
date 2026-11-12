/**
 * Last-known answers, kept in memory for the session, so a screen the person has seen before draws instantly.
 *
 * `useCachedAsync` is `useAsync` with a memory: while a fresh read is on its way it shows the last answer for the same
 * key (marked `stale`) instead of a skeleton, then replaces it. Nothing here is invented — every value shown was a real
 * answer to the same question, and a screen can say how old it is from `stale`.
 *
 * `prefetch` starts a read before the screen that needs it exists — on a row's press-in — so the asset page's first
 * frame already has its data.
 */
import { useSyncExternalStore } from 'react';
import { useAsync, type AsyncState } from './useAsync';

type Entry = { data: unknown; at: number };
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const MAX = 400;

/*
 * Whose answers these are (2026-11-13).
 *
 * The cache lives for the app session, not for a sign-in, so after a sign-out or a switch to another account the next
 * person's screens drew the last person's crews, inbox and profiles until their own reads landed. Every key that is
 * not public market data now belongs to the signed-in identity, and is dropped the moment that identity changes.
 * `useHydrateWallet` (mounted at the root) reports it from `useAuth`, the one place that knows.
 */
const PUBLIC_PREFIXES = ['xstocks', 'perps:', 'memes:', 'chart:', 'asset:', 'predict:'] as const;

/** Market data that reads the same for everyone: kept across accounts so a market screen still opens filled. */
export function isPublicKey(key: string): boolean {
  return PUBLIC_PREFIXES.some((p) => key.startsWith(p));
}

/** `undefined` until the app first knows; `null` signed out; otherwise the signed-in user id. */
let identity: string | null | undefined;
/** Bumped on every change, so a read that started for the last person cannot store its answer for the next one. */
let generation = 0;
const listeners = new Set<() => void>();

/**
 * Report who is signed in (`null` when nobody is). A change drops every per-person entry and read in flight, keeps
 * public market data, and tells the stores that hold their own per-person state (`onIdentityChange`).
 *
 * The first report only adopts the answer: before it, nothing was read for anyone else in this app session.
 */
export function setCacheIdentity(next: string | null): void {
  if (next === identity) return;
  const first = identity === undefined;
  identity = next;
  if (first) return;
  generation += 1;
  for (const key of [...store.keys()]) if (!isPublicKey(key)) store.delete(key);
  for (const key of [...inflight.keys()]) if (!isPublicKey(key)) inflight.delete(key);
  for (const listener of [...listeners]) listener();
}

/** Called after the signed-in identity changed (never on the first report). Returns the unsubscribe. */
export function onIdentityChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function identityNow() {
  return identity ?? null;
}

export function remember(key: string, data: unknown) {
  store.set(key, { data, at: Date.now() });
  if (store.size > MAX) store.delete(store.keys().next().value as string);
}

/** Stores an answer only if the person it was read for is still the one signed in. */
function rememberFor(asked: number, key: string, data: unknown) {
  if (asked === generation || isPublicKey(key)) remember(key, data);
}

export function recall<T>(key: string, maxAgeMs = 10 * 60_000): T | undefined {
  const hit = store.get(key);
  return hit && Date.now() - hit.at <= maxAgeMs ? (hit.data as T) : undefined;
}

/** Start (or join) a read and keep its answer. Errors are swallowed here: the screen's own read will report them. */
export function prefetch<T>(key: string, fn: () => Promise<T>, freshMs = 15_000): void {
  const hit = store.get(key);
  if ((hit && Date.now() - hit.at < freshMs) || inflight.has(key)) return;
  const asked = generation;
  const p: Promise<unknown> = fn()
    .then((data) => {
      rememberFor(asked, key, data);
      return data;
    })
    .catch(() => undefined)
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key);
    });
  inflight.set(key, p);
}

/** A read that is in flight from a prefetch, joined rather than repeated. */
function joined<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const p = inflight.get(key) as Promise<T | undefined> | undefined;
  return p ? p.then((v) => (v === undefined ? fn() : v)) : fn();
}

export function useCachedAsync<T>(
  key: string,
  fn: () => Promise<T>,
  deps: unknown[] = [],
): AsyncState<T> & { stale: boolean } {
  // A per-person key reads again when the person changes, so a mounted screen does not keep the last one's answer.
  const who = useSyncExternalStore(onIdentityChange, identityNow, identityNow);
  const state = useAsync(
    async () => {
      const asked = generation;
      const data = await joined(key, fn);
      rememberFor(asked, key, data);
      return data;
    },
    [key, isPublicKey(key) ? null : who, ...deps],
  );
  // Only while the fresh read is on its way. A failed read is shown as a failure, never papered over with an old answer.
  const cached = state.loading ? recall<T>(key) : undefined;
  return {
    ...state,
    data: state.loading ? cached : state.data,
    loading: state.loading && cached === undefined,
    stale: cached !== undefined,
  };
}
