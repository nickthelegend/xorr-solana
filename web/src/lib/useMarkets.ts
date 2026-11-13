"use client";
/** The live market lists, shared across pages through the read cache so each source is asked once per interval. */
import { useMemo } from "react";
import { majors, memeRow, stockRow, type MarketRow } from "./markets";
import { useApi } from "./useApi";
import { xorr } from "./xorr";

export function useMemeFeed(kind: "trending" | "new") {
  return useApi(`memes:${kind}`, () => xorr.memeFeed(kind), { refreshMs: kind === "new" ? 20_000 : 45_000 });
}
export function useXStocks() {
  return useApi("xstocks", xorr.xstocks, { refreshMs: 60_000 });
}
export function usePerps() {
  return useApi("perps:all", xorr.perps, { refreshMs: 30_000 });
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
