/**
 * Live prices for watched markets (2026-11-13), from the lists the rest of the app keeps warm: xStocks from
 * `/market/xstocks`, perps from every venue's market list, memes from the trending feed and, for a meme that is not
 * trending, its own token page. The day's line comes from `/market/sparklines`, which has a series for xStocks (the
 * executor's recorded prices) and the majors; a meme gets no line rather than someone else's.
 */
import { useMemo } from 'react';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { repos } from '@/data';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { watchKey, type WatchItem } from './watchlist';

export type WatchPrice = {
  price: number | null;
  change: number | null;
  spark: number[] | null;
  name?: string;
};

const base = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();

/** The symbol `/market/sparklines` knows a market by, or null for a meme. */
export function sparkSymbol(w: Pick<WatchItem, 'kind' | 'market'>): string | null {
  return w.kind === 'stocks' ? w.market : w.kind === 'perps' ? base(w.market) : null;
}

export function useWatchPrices(items: readonly WatchItem[]) {
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const feed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  const memeMints = items.filter((w) => w.kind === 'memes').map((w) => w.market);
  const missing = memeMints.filter((m) => !(feed.data?.pools ?? []).some((p) => p.mint === m));
  const extra = useAsync(async () => {
    if (!missing.length) return {} as Record<string, { price: number | null; name: string } | null>;
    const res = await Promise.allSettled(missing.map((m) => memes.token(m)));
    return Object.fromEntries(
      res.map((r, i) => [
        missing[i]!,
        r.status === 'fulfilled' && r.value.market
          ? { price: r.value.market.priceUsd, name: r.value.market.symbol }
          : null,
      ]),
    );
  }, [missing.join(',')]);
  const sparkKey = [...new Set(items.map(sparkSymbol).filter((s): s is string => !!s))].join(',');
  const sparks = useAsync(
    () => (sparkKey ? repos.markets.sparklines(sparkKey.split(',')) : Promise.resolve({})),
    [sparkKey],
  );

  const prices = useMemo(() => {
    const out = new Map<string, WatchPrice>();
    for (const w of items) {
      const spark = sparkSymbol(w);
      const line = spark ? (sparks.data as Record<string, number[]> | undefined)?.[spark] ?? null : null;
      if (w.kind === 'stocks') {
        const r = stocks.data?.rows.find((x) => x.symbol === w.market);
        out.set(watchKey(w), { price: r?.price ?? null, change: r?.change24hPct ?? null, spark: line });
      } else if (w.kind === 'perps') {
        const r = perps.data?.rows.find(({ row }) => row.market === w.market);
        // A perp list carries the mark, not a day's change; the line shows the day instead.
        const first = line?.[0];
        const last = line?.at(-1);
        out.set(watchKey(w), {
          price: r?.row.markPrice ?? null,
          change: first && last ? ((last - first) / first) * 100 : null,
          spark: line,
        });
      } else {
        const p = feed.data?.pools.find((x) => x.mint === w.market);
        const e = extra.data?.[w.market];
        out.set(watchKey(w), {
          price: p?.priceUsd ?? e?.price ?? null,
          change: p?.change24hPct ?? null,
          spark: null,
          name: p?.symbol ?? e?.name,
        });
      }
    }
    return out;
  }, [items, stocks.data, perps.data, feed.data, extra.data, sparks.data]);

  const loading = stocks.loading || perps.loading || feed.loading || extra.loading;
  const failed = [
    stocks.error && 'Stocks',
    perps.error && 'Perps',
    feed.error && 'Memes',
  ].filter(Boolean) as string[];
  return { prices, loading, failed };
}
