import { ApiUnavailable, readPublic } from "@/lib/xorr-api";
import type { Ticker, TickersAnswer } from "@/lib/live-types";

export const dynamic = "force-dynamic";

/** The perps markets the ticker leads with, in this order, when the executor lists them. */
const PERPS = ["SOL", "BTC", "ETH", "HYPE", "JUP", "NVDA", "TSLA", "GOLD"];

type PerpsBody = { rows: { row: { market: string; markPrice: number | null }; venues?: string[]; change24hPct?: number | null }[] };
type StocksBody = { rows: { symbol: string; price: number | null; change24hPct: number | null }[] };

/** Live prices for the ticker band: perps marks with how many venues list each market, and xStocks pool prices. */
export async function GET() {
  const [perps, stocks] = await Promise.allSettled([
    readPublic<PerpsBody>("/perps/markets", { ttlMs: 60_000, timeoutMs: 15_000 }),
    readPublic<StocksBody>("/market/xstocks", { ttlMs: 60_000 }),
  ]);
  const tickers: Ticker[] = [];
  if (perps.status === "fulfilled" && Array.isArray(perps.value.rows)) {
    const byMarket = new Map(perps.value.rows.map((r) => [r.row.market, r]));
    for (const m of PERPS) {
      const r = byMarket.get(m);
      const price = r?.row.markPrice;
      if (!r || typeof price !== "number" || !Number.isFinite(price)) continue;
      tickers.push({ symbol: `${m}-PERP`, kind: "perp", price, changePct: r.change24hPct ?? null, venues: r.venues?.length ?? null });
    }
  }
  if (stocks.status === "fulfilled" && Array.isArray(stocks.value.rows)) {
    for (const s of stocks.value.rows) {
      if (typeof s.price !== "number" || !Number.isFinite(s.price)) continue;
      tickers.push({ symbol: s.symbol, kind: "stock", price: s.price, changePct: s.change24hPct ?? null, venues: null });
    }
  }
  if (tickers.length === 0) {
    const failed = [perps, stocks].find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    const error = failed?.reason instanceof ApiUnavailable ? failed.reason.message : "The executor listed no prices";
    return Response.json({ error } satisfies TickersAnswer, { status: 503 });
  }
  return Response.json({ readAt: new Date().toISOString(), tickers } satisfies TickersAnswer, { headers: { "cache-control": "no-store" } });
}
