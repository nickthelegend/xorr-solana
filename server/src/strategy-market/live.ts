/**
 * The live price a forward signal is stamped with, read from the source that would fill the instrument (2026-11-18).
 *
 *  - xStock: Jupiter's price for the mint (`xStockPriceUsd`, the mark Portfolio and the exit sweep read).
 *  - SOL: `priceOf('SOL')`, CoinGecko's simple price, the mark the app quotes.
 *  - Phoenix perp: Phoenix's own mark (`venues/perps/phoenix.ts#price`).
 *
 * A source that does not answer is an error naming it; a signal is never stamped with a remembered or guessed price.
 */
import { xStockPriceUsd } from '../venues/xstocks.js';
import { priceOf } from '../market/prices.js';
import { price as phoenixMark } from '../venues/perps/phoenix.js';
import type { Instrument } from './rules.js';

export type LivePrice = { price: number; source: string; at: string };

export async function livePrice(i: Instrument): Promise<LivePrice> {
  const at = new Date().toISOString();
  if (i.kind === 'xstock') {
    const px = await xStockPriceUsd(i.symbol);
    if (!(px && px > 0)) throw new Error(`Jupiter has no price for ${i.symbol} right now.`);
    return { price: px, source: `jupiter:${i.symbol}`, at };
  }
  if (i.kind === 'sol') {
    const px = await priceOf('SOL', 10_000);
    if (!(px > 0)) throw new Error('No live SOL price.');
    return { price: px, source: 'coingecko:solana', at };
  }
  const px = Number(await phoenixMark(i.market));
  if (!(px > 0)) throw new Error(`Phoenix has no mark for ${i.market} right now.`);
  return { price: px, source: `phoenix:${i.market}`, at };
}
