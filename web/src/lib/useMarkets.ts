"use client";
/** The live market lists, shared across pages through the read cache so each source is asked once per interval. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { majors, memeRow, stockRow, type MarketRow, type Timeframe } from "./markets";
import type { MemePool, WatchItem } from "./types";
import { prime, useApi, useApiKeys } from "./useApi";
import { xorr } from "./xorr";

// Public listings are kept in this browser (useApi `persist`), so a reload draws the last ones at once and refreshes
// behind them; each list still carries its own observed-at time.
export function useMemeFeed(kind: "trending" | "new") {
  return useApi(`memes:${kind}`, () => xorr.memeFeed(kind), {
    refreshMs: kind === "new" ? 20_000 : 45_000,
    persist: 10 * 60_000,
    retryMs: 8_000,
  });
}

/** The server serves pages 1-10 of each GeckoTerminal feed (`GET /memes/feed?page=`). */
export const MEME_FEED_PAGES = 10;
/** How many pages each feed has asked for in this tab, so going back to Trenches keeps the longer list. */
const wantedPages = new Map<string, number>();

/**
 * A meme feed with more pages on demand: page 1 polls as `useMemeFeed` does; `loadMore()` asks for the next page (a
 * column calls it as its end scrolls into view). Pages are cached and kept like page 1, one token per row across them,
 * and a page GeckoTerminal refuses (its shared budget answers 429 for a while) is asked again on its own.
 */
export function useMemeFeedPaged(kind: "trending" | "new") {
  const first = useMemeFeed(kind);
  const [want, setWant] = useState(() => wantedPages.get(kind) ?? 1);
  const keys = useMemo(() => Array.from({ length: want - 1 }, (_, i) => `memes:${kind}:p${i + 2}`), [kind, want]);
  const more = useApiKeys(keys, (k) => xorr.memeFeed(kind, Number(k.slice(k.lastIndexOf("p") + 1))), {
    staleMs: 5 * 60_000,
    persist: 10 * 60_000,
    retryMs: 12_000,
  });
  const pools = useMemo(() => {
    const seen = new Set<string>();
    const out: MemePool[] = [];
    for (const page of [first.data?.pools, ...more.snaps.map((x) => x.data?.pools)])
      for (const p of page ?? [])
        if (!seen.has(p.mint)) {
          seen.add(p.mint);
          out.push(p);
        }
    return out;
  }, [first.data, more.snaps]);
  const last = more.snaps.at(-1);
  const lastKey = keys.at(-1);
  const loadingMore = !!last && !last.data && !last.error;
  const moreError = last && !last.data && last.error ? last.error : null;
  const done = want >= MEME_FEED_PAGES || (!!last?.data && last.data.pools.length === 0);
  const ready = !!first.data && !loadingMore && !moreError && !done;
  const loadMore = useCallback(() => {
    if (!ready) return;
    wantedPages.set(kind, want + 1);
    setWant(want + 1);
  }, [ready, kind, want]);
  const reloadMore = useCallback(() => {
    if (lastKey) more.reload(lastKey);
  }, [lastKey, more]);
  return { ...first, pools, pages: want, loadMore, loadingMore, moreError, reloadMore, done };
}
export function useXStocks() {
  return useApi("xstocks", xorr.xstocks, { refreshMs: 60_000, persist: 30 * 60_000 });
}
export function usePerps() {
  return useApi("perps:all", xorr.perps, { refreshMs: 30_000, persist: 10 * 60_000 });
}

/** A live price for a (kind, market), from whichever list carries it; null when none does. */
export function usePriceLookup() {
  const perps = usePerps();
  const stocks = useXStocks();
  const memes = useMemeFeed("trending");
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const { row } of perps.data?.rows ?? []) if (row.markPrice != null) map.set(`perps:${row.market}`, row.markPrice);
    for (const r of stocks.data?.rows ?? []) if (r.price != null) map.set(`stocks:${r.symbol}`, r.price);
    for (const p of memes.data?.pools ?? []) if (p.priceUsd != null) map.set(`memes:${p.mint}`, p.priceUsd);
    return (kind: string, market: string) => map.get(`${kind}:${market}`) ?? null;
  }, [perps.data, stocks.data, memes.data]);
}

export function useAllRows(): { rows: MarketRow[]; loading: boolean } {
  const trending = useMemeFeed("trending");
  const fresh = useMemeFeed("new");
  const stocks = useXStocks();
  const perps = usePerps();
  return useMemo(() => {
    const seen = new Set<string>();
    const memes = [...(trending.data?.pools ?? []), ...(fresh.data?.pools ?? [])].filter((p) =>
      seen.has(p.mint) ? false : (seen.add(p.mint), true),
    );
    return {
      rows: [
        ...majors(perps.data?.rows ?? []),
        ...(stocks.data?.rows ?? []).map(stockRow),
        ...memes.map(memeRow),
      ],
      loading: trending.loading || stocks.loading || perps.loading,
    };
  }, [trending.data, fresh.data, stocks.data, perps.data, trending.loading, stocks.loading, perps.loading]);
}

/**
 * Meme sparklines by pool (`GET /memes/sparklines`), merged across requests so a feed refresh that adds a pool does
 * not blank the glyphs already drawn. A pool the server has not fetched yet stays `pending` and is asked again on the
 * next poll (30s while any are pending, 2 minutes otherwise).
 */
type SparkEntry = { closes: number[]; from: number | null; to: number | null };
const sparkStore = new Map<string, Map<string, SparkEntry>>();
const sparkPending = new Map<string, Set<string>>();
const sparkSubs = new Set<() => void>();
let sparkVersion = 0;

export function useMemeSparks(pools: string[], tf: Timeframe) {
  const window = tf === "m5" ? "h1" : tf;
  const sorted = useMemo(() => [...new Set(pools)].sort().slice(0, 60), [pools]);
  const key = sorted.join(",");
  const version = useSyncExternalStore(
    (cb) => {
      sparkSubs.add(cb);
      return () => void sparkSubs.delete(cb);
    },
    () => sparkVersion,
    () => 0,
  );
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, 30_000);
        return;
      }
      try {
        const r = await xorr.memeSparks(key.split(","), window);
        const store = sparkStore.get(window) ?? new Map<string, SparkEntry>();
        for (const [pool, s] of Object.entries(r.series)) store.set(pool, s);
        sparkStore.set(window, store);
        sparkPending.set(window, new Set(r.pending));
        sparkVersion += 1;
        sparkSubs.forEach((f) => f());
        if (alive) setError(null);
        if (alive) timer = setTimeout(tick, r.pending.length ? 30_000 : 120_000);
      } catch (e) {
        if (alive) {
          setError(e);
          timer = setTimeout(tick, 60_000);
        }
      }
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, window]);
  return useMemo(() => {
    void version;
    const store = sparkStore.get(window);
    const pending = sparkPending.get(window);
    return {
      window,
      get: (pool: string | null) => (pool ? store?.get(pool) : undefined),
      /** Queued on the server and not fetched yet (GeckoTerminal's budget allows a few pools a minute). */
      isPending: (pool: string | null) => !!pool && !store?.has(pool) && (!pending || pending.has(pool)),
      error,
    };
  }, [version, window, error]);
}

/** xStock and perp changes per window and their day of prices (`GET /market/windows`). */
export function useMarketWindows(symbols: string[]) {
  const key = useMemo(() => [...new Set(symbols)].sort().slice(0, 40).join(","), [symbols]);
  return useApi(key ? `mwin:${key}` : null, () => xorr.marketWindows(key.split(",")), { refreshMs: 120_000, staleMs: 60_000 });
}

/** The person's starred markets (the server's watchlist), with a toggle that saves the whole list. */
export function useFavourites() {
  const w = useApi("watchlist", xorr.watchlist, { staleMs: 60_000 });
  const [problem, setProblem] = useState<unknown>(null);
  const set = useMemo(() => new Set((w.data?.items ?? []).map((i) => `${i.kind}:${i.market}`)), [w.data]);
  // Read through a ref, so a memoised row holding an older toggle still edits the current list.
  const latest = useRef(w.data);
  useEffect(() => {
    latest.current = w.data;
  }, [w.data]);
  const toggle = useCallback(
    async (item: WatchItem) => {
      const items = latest.current?.items ?? [];
      const id = `${item.kind}:${item.market}`;
      const next = items.some((i) => `${i.kind}:${i.market}` === id)
        ? items.filter((i) => `${i.kind}:${i.market}` !== id)
        : [...items, item];
      prime("watchlist", { items: next });
      latest.current = { items: next };
      try {
        prime("watchlist", await xorr.saveWatchlist(next));
        setProblem(null);
      } catch (e) {
        prime("watchlist", { items });
        setProblem(e);
      }
    },
    [],
  );
  return { has: (kind: string, market: string) => set.has(`${kind}:${market}`), toggle, ready: !!w.data, error: w.error ?? problem };
}
