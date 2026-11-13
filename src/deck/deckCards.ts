/**
 * The Discover deck's cards (2026-11-13): live stocks, perps and memes as one stack to swipe through.
 *
 * Every card is a market the app can actually open an order on, with the price it was read at. A market without a
 * price is left out rather than shown with a blank, because a card is a question ("buy this?") and a question about a
 * price nobody read cannot be answered.
 *
 * The order mixes the three kinds so a thumb meets all of them in the first few cards: the day's biggest stock moves,
 * the perp majors, and the memes with the most volume, taken in turn.
 */
import type { MemePool } from '@/memes/api';
import type { PerpMarket } from '@/shell/api';
import type { XStockRow } from '@/data/system';
import type { Asset } from '@/trade/model';

export type DeckKind = 'stocks' | 'perps' | 'memes';

export type DeckFact = { label: string; value: string };

export type DeckCard = {
  key: string;
  kind: DeckKind;
  /** Ticker as the market spells it: SPYx, SOL-PERP, BONK. */
  symbol: string;
  /** What it is: the company, the perp, the token's name. */
  name: string;
  price: number;
  /** The day's move in percent, or null when the source did not report one. */
  change: number | null;
  asset: Asset;
  /** The day's line, where `/market/sparklines` keeps one: xStocks and the majors. */
  sparkSymbol: string | null;
  image?: string | null;
  /** The meme's pool, for its chart. */
  pool?: string;
  facts: {
    kind: 'mcap' | 'volume' | 'liquidity' | 'leverage' | 'venues' | 'sector' | 'safety';
    value: number | string;
  }[];
};

/** Perp majors first; everything else by how many venues list it. */
const MAJORS = ['SOL', 'BTC', 'ETH', 'JUP', 'HYPE', 'BONK', 'WIF', 'XRP', 'DOGE', 'SUI'];

const base = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();

export function stockCards(rows: readonly XStockRow[]): DeckCard[] {
  return rows
    .filter((r) => r.price !== null && r.price > 0)
    .slice()
    .sort((a, b) => Math.abs(b.change24hPct ?? 0) - Math.abs(a.change24hPct ?? 0))
    .map((r) => ({
      key: `stocks:${r.symbol}`,
      kind: 'stocks' as const,
      symbol: r.symbol,
      name: r.name.replace(/\s*xStock$/i, ''),
      price: r.price!,
      change: r.change24hPct,
      asset: { kind: 'stocks' as const, market: r.symbol, name: r.symbol, venue: 'jupiter' },
      sparkSymbol: r.symbol,
      facts: [
        ...(r.sector ? [{ kind: 'sector' as const, value: r.sector }] : []),
        ...(r.liquidityUsd != null ? [{ kind: 'liquidity' as const, value: r.liquidityUsd }] : []),
      ],
    }));
}

export function perpCards(rows: readonly { row: PerpMarket; venues: string[] }[]): DeckCard[] {
  const rank = (m: string) => {
    const i = MAJORS.indexOf(base(m));
    return i < 0 ? MAJORS.length : i;
  };
  return rows
    .filter(({ row }) => row.markPrice !== null && row.markPrice > 0)
    .slice()
    .sort((a, b) => rank(a.row.market) - rank(b.row.market) || b.venues.length - a.venues.length)
    .map(({ row, venues }) => ({
      key: `perps:${row.market}`,
      kind: 'perps' as const,
      symbol: row.market,
      name: `${base(row.market)} perpetual`,
      price: row.markPrice!,
      change: null,
      asset: {
        kind: 'perps' as const,
        market: row.market,
        name: row.market,
        venue: venues[0]!,
        maxLeverage: row.maxLeverage,
      },
      sparkSymbol: base(row.market),
      facts: [
        { kind: 'leverage' as const, value: row.maxLeverage },
        { kind: 'venues' as const, value: venues.length },
      ],
    }))
    .filter((c) => !!c.asset.venue);
}

export function memeCards(pools: readonly MemePool[]): DeckCard[] {
  return pools
    .filter((p) => p.priceUsd !== null && p.priceUsd > 0)
    .slice()
    .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0))
    .map((p) => ({
      key: `memes:${p.mint}`,
      kind: 'memes' as const,
      symbol: p.symbol,
      name: p.name,
      price: p.priceUsd!,
      change: p.change24hPct ?? null,
      asset: { kind: 'memes' as const, market: p.mint, name: p.symbol, venue: 'jupiter' },
      sparkSymbol: null,
      image: p.imageUrl ?? null,
      pool: p.pool,
      facts: [
        ...(p.marketCapUsd != null ? [{ kind: 'mcap' as const, value: p.marketCapUsd }] : []),
        ...(p.volume24hUsd != null ? [{ kind: 'volume' as const, value: p.volume24hUsd }] : []),
        ...(p.safety.badge && !/unchecked|unknown/i.test(p.safety.badge)
          ? [{ kind: 'safety' as const, value: p.safety.badge }]
          : []),
      ],
    }));
}

/** The three lists taken in turn, so the first cards show every kind. Duplicates by key are dropped. */
export function interleave(...lists: DeckCard[][]): DeckCard[] {
  const out: DeckCard[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++)
    for (const list of lists) {
      const c = list[i];
      if (c && !seen.has(c.key)) {
        seen.add(c.key);
        out.push(c);
      }
    }
  return out;
}

/** What a right throw does to a card of this kind: a perp is longed, everything else bought. */
export function actionFor(kind: DeckKind): 'buy' | 'long' {
  return kind === 'perps' ? 'long' : 'buy';
}
