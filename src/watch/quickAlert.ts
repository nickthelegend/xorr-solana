/**
 * A price alert in one step, from wherever a market is being looked at (2026-11-13): the watchlist, a market's page.
 *
 * The executor prices xStocks and the majors (`server/src/market/feeds.ts`), so a stock alerts on its own symbol and a
 * perp on its base asset — "SOL-PERP" on SOL's price, which is what the perp tracks. Memes have no feed the alert sweep
 * can read, so they get none rather than one that can never fire.
 */
import { repos } from '@/data';
import { price as fmtPrice } from '@/ui';
import type { WatchItem } from './watchlist';

export function alertSymbol(w: Pick<WatchItem, 'kind' | 'market'>): string | null {
  if (w.kind === 'stocks') return w.market;
  if (w.kind === 'perps') return w.market.replace(/[-/].*$/, '').toUpperCase();
  return null;
}

/** Create a price alert that fires each time `symbol` crosses `level` in the given direction. */
export async function createPriceAlert(symbol: string, direction: 'above' | 'below', level: number) {
  if (!Number.isFinite(level) || level <= 0) throw new Error('Enter a price above zero.');
  return repos.alerts.create({
    kind: 'price',
    symbol,
    name: `${symbol} ${direction} ${fmtPrice(level)}`,
    detail: `Each time ${symbol} crosses ${direction} ${fmtPrice(level)}.`,
    config: { [direction]: level },
  });
}
