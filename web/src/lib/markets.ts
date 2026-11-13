/**
 * Every market XORR lists, as one row shape for the Discover table and search. Pure, so it is unit-tested
 * (markets.test.ts): nothing here fills in a field the server did not send.
 */
import type { MemePool, PerpRow, XStockRow } from "./types";

export type Kind = "memes" | "stocks" | "perps";

/** The perps majors the app lists first (as `server/src/bot/tape.ts` PERP_MAJORS). */
export const PERP_MAJORS = ["SOL", "BTC", "ETH", "HYPE"] as const;

export type Info = { label: string; value: string; tone?: "up" | "down" | "warn" | "mute" };

export type MarketRow = {
  kind: Kind;
  /** What the market page is keyed by: a meme's mint, an xStock symbol, a perp's base. */
  market: string;
  name: string;
  symbol: string;
  image: string | null;
  createdAt: string | null;
  /** The sparkline series key on `/market/sparklines`, when the market has one. */
  sparkKey: string | null;
  marketCap: number | null;
  price: number | null;
  change24h: number | null;
  liquidity: number | null;
  volume24h: number | null;
  info: Info[];
};

export function marketHref(kind: Kind | "predict", market: string) {
  return `/m/${kind}/${encodeURIComponent(market)}`;
}

export function memeRow(p: MemePool): MarketRow {
  const safety: Info = {
    label: "Safety",
    value: p.safety.score == null ? p.safety.badge : `${p.safety.badge} ${p.safety.score}`,
    tone: p.safety.score == null ? "mute" : p.safety.score >= 70 ? "up" : p.safety.score >= 40 ? "warn" : "down",
  };
  return {
    kind: "memes",
    market: p.mint,
    name: p.name,
    symbol: p.symbol,
    image: p.imageUrl ?? null,
    createdAt: p.createdAt ?? null,
    sparkKey: null,
    marketCap: p.marketCapUsd ?? p.fdvUsd ?? null,
    price: p.priceUsd,
    change24h: p.change24hPct ?? null,
    liquidity: p.liquidityUsd,
    volume24h: p.volume24hUsd ?? null,
    info: [safety, ...(p.dex ? [{ label: "DEX", value: p.dex }] : []), { label: "MC basis", value: p.marketCapUsd != null ? "Market cap" : p.fdvUsd != null ? "FDV" : "—" }],
  };
}

export function stockRow(r: XStockRow): MarketRow {
  const premium =
    r.price != null && r.underlyingPrice ? ((r.price - r.underlyingPrice) / r.underlyingPrice) * 100 : null;
  return {
    kind: "stocks",
    market: r.symbol,
    name: r.name.replace(/ xStock$/, ""),
    symbol: r.symbol,
    image: null,
    createdAt: null,
    sparkKey: r.symbol,
    marketCap: null,
    price: r.price,
    change24h: r.change24hPct ?? null,
    liquidity: r.liquidityUsd ?? null,
    volume24h: null,
    info: [
      ...(r.sector ? [{ label: "Sector", value: r.sector }] : []),
      ...(premium != null
        ? [{ label: "vs. share", value: `${premium >= 0 ? "+" : ""}${premium.toFixed(2)}%`, tone: (Math.abs(premium) > 1 ? "warn" : "mute") as Info["tone"] }]
        : []),
      ...(r.feed ? [{ label: "Feed", value: r.feed, tone: (r.feed === "live" ? "up" : "warn") as Info["tone"] }] : []),
    ],
  };
}

export function perpRow(r: PerpRow, venues: string[]): MarketRow {
  const f8 = r.funding?.eightHourRatePercent;
  return {
    kind: "perps",
    market: r.market,
    name: r.name ?? r.market,
    symbol: `${r.market}-PERP`,
    image: null,
    createdAt: null,
    sparkKey: r.market,
    marketCap: null,
    price: r.markPrice,
    change24h: null,
    liquidity: null,
    volume24h: null,
    info: [
      { label: "Max lev", value: `${r.maxLeverage}×` },
      ...(f8 != null ? [{ label: "Funding 8h", value: `${f8 >= 0 ? "+" : ""}${f8.toFixed(4)}%`, tone: (f8 >= 0 ? "up" : "down") as Info["tone"] }] : []),
      { label: "Venues", value: String(venues.length) },
    ],
  };
}

/** The perps majors in their listed order, from the cross-venue table. */
export function majors(rows: { row: PerpRow; venues: string[] }[]): MarketRow[] {
  return PERP_MAJORS.flatMap((m) => {
    const hit = rows.find((r) => r.row.market === m);
    return hit ? [perpRow(hit.row, hit.venues)] : [];
  });
}

export type Sort = "top" | "trending" | "new";

/** Top: by 24h volume, then liquidity. New: youngest first. Trending keeps the source's own order. */
export function sortRows(rows: MarketRow[], sort: Sort): MarketRow[] {
  if (sort === "trending") return rows;
  const copy = [...rows];
  if (sort === "new")
    return copy.sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0));
  return copy.sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1) || (b.liquidity ?? -1) - (a.liquidity ?? -1));
}

export function matches(row: MarketRow, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return `${row.name} ${row.symbol} ${row.market}`.toLowerCase().includes(s);
}
