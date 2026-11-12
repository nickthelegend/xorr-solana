/**
 * The live price a call is measured against (2026-11-13), from the lists Trade keeps warm: every perp venue's mark,
 * the xStocks' Jupiter price and the trending memes. A call on a market none of them lists has no live price, and its
 * move since the call reads as unknown rather than zero. Prediction calls have none here: their price is an outcome's
 * odds, read on the market's own page.
 */
import { useMemo } from 'react';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import type { CrewCall } from './api';

export function useCallPrices() {
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const feed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const { row } of perps.data?.rows ?? [])
      if (row.markPrice != null) map.set(`perps:${row.market}`, row.markPrice);
    for (const r of stocks.data?.rows ?? []) if (r.price != null) map.set(`stocks:${r.symbol}`, r.price);
    for (const p of feed.data?.pools ?? []) if (p.priceUsd != null) map.set(`memes:${p.mint}`, p.priceUsd);
    return (call: Pick<CrewCall, 'kind' | 'market'>) => map.get(`${call.kind}:${call.market}`) ?? null;
  }, [perps.data, stocks.data, feed.data]);
}
