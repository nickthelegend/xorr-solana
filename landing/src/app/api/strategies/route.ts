import { ApiUnavailable, readPublic } from "@/lib/xorr-api";
import type { StrategiesAnswer, StrategyListing } from "@/lib/live-types";

export const dynamic = "force-dynamic";

const SORTS = new Set(["deflated_sharpe", "forward_return", "days_live", "subscribers", "drawdown"]);

/** Listings from the Strategy Market's public route, ranked the way the market ranks them. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sort = SORTS.has(url.searchParams.get("sort") ?? "") ? url.searchParams.get("sort")! : "deflated_sharpe";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 12, 1), 50);
  try {
    const body = await readPublic<{ total: number; strategies: StrategyListing[] }>(
      `/market/strategies?sort=${sort}&limit=${limit}`,
      { ttlMs: 60_000 },
    );
    const answer: StrategiesAnswer = { readAt: new Date().toISOString(), total: body.total, strategies: body.strategies };
    return Response.json(answer, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const error = e instanceof ApiUnavailable ? e.message : "Unreadable answer from the Strategy Market";
    return Response.json({ error } satisfies StrategiesAnswer, { status: 503 });
  }
}
