/**
 * Where the desktop opens a market. The terminal is one page with the market in its address, so a link, a reload and
 * the back button all land on the same market: `/trade?kind=perps&market=SOL&venue=phoenix`. Prediction markets have
 * their own page, `/predict/<market>`.
 */
import type { Href } from 'expo-router';
import type { Kind } from '@/trade/model';

export type MarketRef = { kind: Kind; market: string; venue: string; cluster?: string };

export function tradeHref(m: Omit<MarketRef, 'cluster'>): Href {
  return { pathname: '/trade', params: { kind: m.kind, market: m.market, venue: m.venue } } as Href;
}

export function predictHref(m: { market: string; venue: string; cluster?: string }): Href {
  return {
    pathname: '/predict/[market]',
    params: { market: m.market, venue: m.venue, ...(m.cluster ? { cluster: m.cluster } : {}) },
  } as Href;
}

/** The desktop page for any market, by kind. */
export function marketHref(m: MarketRef): Href {
  return m.kind === 'predict' ? predictHref(m) : tradeHref(m);
}

/** A perp's base asset, for its logo and its spot-reference chart: "SOL-PERP" and "SOL/USD" are both SOL. */
export const perpBase = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();
