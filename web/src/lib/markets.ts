/**
 * Every market XORR lists, as one row shape for the Discover table and search. Pure, so it is unit-tested
 * (markets.test.ts): nothing here fills in a field the server did not send.
 */
import type { MarketWindows, MemePool, MemeWindow, PerpRow, PoolWindow, XStockRow } from "./types";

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
  /** The series key on `/market/sparklines` and `/market/windows` (xStocks, perps), when the market has one. */
  sparkKey: string | null;
  /** A meme's GeckoTerminal pool: its sparkline is `/memes/sparklines` by pool. */
  pool: string | null;
  /** A meme's per-window buys, sells, volume and change from the feed. */
  windows: Partial<Record<MemeWindow, PoolWindow>> | null;
  /** Changes whenever a figure the row draws changes, so a memoised row re-renders only then. */
  rev: string;
  marketCap: number | null;
  price: number | null;
  change24h: number | null;
  liquidity: number | null;
  volume24h: number | null;
  info: Info[];
  /** A perp's venues by id, for their logos (2026-11-19). */
  venues?: string[];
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
    pool: p.pool,
    windows: p.windows ?? null,
    rev: [p.priceUsd, p.marketCapUsd, p.fdvUsd, p.liquidityUsd, p.volume24hUsd, p.change24hPct, p.safety.badge, p.safety.score, JSON.stringify(p.windows ?? null)].join("|"),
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
    pool: null,
    windows: null,
    rev: [r.price, r.underlyingPrice, r.change24hPct, r.liquidityUsd, r.feed].join("|"),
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
    pool: null,
    windows: null,
    rev: [r.markPrice, r.maxLeverage, f8, venues.length].join("|"),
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
    venues,
  };
}

/** The perps majors in their listed order, from the cross-venue table. */
export function majors(rows: { row: PerpRow; venues: string[] }[]): MarketRow[] {
  return PERP_MAJORS.flatMap((m) => {
    const hit = rows.find((r) => r.row.market === m);
    return hit ? [perpRow(hit.row, hit.venues)] : [];
  });
}

export type Timeframe = MemeWindow;
export const TIMEFRAMES: { value: Timeframe; label: string; ms: number }[] = [
  { value: "m5", label: "5m", ms: 300_000 },
  { value: "h1", label: "1h", ms: 3_600_000 },
  { value: "h6", label: "6h", ms: 21_600_000 },
  { value: "h24", label: "24h", ms: 86_400_000 },
];

/** What a row shows for the chosen window. Null where the source has no figure for it; never carried over from 24h. */
export type WindowStats = {
  change: number | null;
  /** How long the change was actually measured over, when it is not exactly the window. */
  changeSpanMs: number | null;
  volume: number | null;
  buys: number | null;
  sells: number | null;
  buyers: number | null;
  sellers: number | null;
};

export function windowStats(r: MarketRow, tf: Timeframe, market?: MarketWindows["windows"]): WindowStats {
  if (r.kind === "memes") {
    const w = r.windows?.[tf];
    return {
      change: w?.changePct ?? (tf === "h24" ? r.change24h : null),
      changeSpanMs: null,
      volume: w?.volumeUsd ?? (tf === "h24" ? r.volume24h : null),
      buys: w?.buys ?? null,
      sells: w?.sells ?? null,
      buyers: w?.buyers ?? null,
      sellers: w?.sellers ?? null,
    };
  }
  const c = r.sparkKey ? market?.[r.sparkKey]?.change[tf] : null;
  // An xStock's 24h change from Jupiter's own feed when the recorded series does not reach back a day.
  const change = c?.pct ?? (tf === "h24" ? r.change24h : null);
  return {
    change,
    changeSpanMs: c?.spanMs ?? null,
    volume: tf === "h24" ? r.volume24h : null,
    buys: null,
    sells: null,
    buyers: null,
    sellers: null,
  };
}

export type Sort = "top" | "trending" | "new";

/**
 * Top: by volume in the chosen window (24h by default), then liquidity. New: youngest first. Trending keeps the
 * source's own order.
 */
export function sortRows(rows: MarketRow[], sort: Sort, tf: Timeframe = "h24", market?: MarketWindows["windows"]): MarketRow[] {
  if (sort === "trending") return rows;
  const copy = [...rows];
  if (sort === "new")
    return copy.sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0));
  const vol = (r: MarketRow) => windowStats(r, tf, market).volume ?? -1;
  return copy.sort((a, b) => vol(b) - vol(a) || (b.liquidity ?? -1) - (a.liquidity ?? -1));
}

export function matches(row: MarketRow, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return `${row.name} ${row.symbol} ${row.market}`.toLowerCase().includes(s);
}

/**
 * A pool's price path over a window, rebuilt from GeckoTerminal's own window changes (24h, 6h, 1h, 5m) and its price:
 * the price `w` ago is `price / (1 + change_w)`. Sampled evenly in time, straight between the known prices, so a glyph
 * can draw it while the pool's 5-minute closes are still queued. Null when fewer than two prices are known.
 */
export function closesFromWindows(
  price: number | null | undefined,
  windows: Partial<Record<MemeWindow, PoolWindow>> | null | undefined,
  span: "h1" | "h6" | "h24",
  samples = 25,
): number[] | null {
  if (price == null || !Number.isFinite(price) || price <= 0 || !windows) return null;
  const spanMs = TIMEFRAMES.find((t) => t.value === span)!.ms;
  const known: [number, number][] = [[0, price]];
  for (const t of TIMEFRAMES) {
    if (t.ms > spanMs) continue;
    const c = windows[t.value]?.changePct;
    if (c == null || !Number.isFinite(c) || c <= -100) continue;
    known.push([-t.ms, price / (1 + c / 100)]);
  }
  if (known.length < 2) return null;
  known.sort((a, b) => a[0] - b[0]);
  const start = known[0]![0];
  const out: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = start + ((0 - start) * i) / (samples - 1);
    let k = 0;
    while (k < known.length - 2 && known[k + 1]![0] < t) k++;
    const [ta, va] = known[k]!;
    const [tb, vb] = known[k + 1]!;
    out.push(tb === ta ? vb : va + ((vb - va) * (t - ta)) / (tb - ta));
  }
  return out;
}
