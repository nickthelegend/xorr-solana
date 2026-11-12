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
import { useAsync, type AsyncState } from './useAsync';

type Entry = { data: unknown; at: number };
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const MAX = 400;

export function remember(key: string, data: unknown) {
  store.set(key, { data, at: Date.now() });
  if (store.size > MAX) store.delete(store.keys().next().value as string);
}

export function recall<T>(key: string, maxAgeMs = 10 * 60_000): T | undefined {
  const hit = store.get(key);
  return hit && Date.now() - hit.at <= maxAgeMs ? (hit.data as T) : undefined;
}

/** Start (or join) a read and keep its answer. Errors are swallowed here: the screen's own read will report them. */
export function prefetch<T>(key: string, fn: () => Promise<T>, freshMs = 15_000): void {
  const hit = store.get(key);
  if ((hit && Date.now() - hit.at < freshMs) || inflight.has(key)) return;
  const p = fn()
    .then((data) => {
      remember(key, data);
      return data;
    })
    .catch(() => undefined)
    .finally(() => inflight.delete(key));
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
  const state = useAsync(async () => {
    const data = await joined(key, fn);
    remember(key, data);
    return data;
  }, [key, ...deps]);
  // Only while the fresh read is on its way. A failed read is shown as a failure, never papered over with an old answer.
  const cached = state.loading ? recall<T>(key) : undefined;
  return {
    ...state,
    data: state.loading ? cached : state.data,
    loading: state.loading && cached === undefined,
    stale: cached !== undefined,
  };
}
