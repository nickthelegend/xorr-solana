import { ApiUnavailable, readPublic } from "@/lib/xorr-api";
import type { LiveNumber, LiveSummary } from "@/lib/live-types";

export const dynamic = "force-dynamic";

function reason(e: unknown): string {
  if (e instanceof ApiUnavailable) return e.message;
  return "Unreadable answer";
}

/** Count what the executor lists: a number it answered, or the reason it did not. Nothing is filled in. */
async function count<T>(path: string, pick: (body: T) => number, ttlMs: number): Promise<LiveNumber> {
  try {
    const body = await readPublic<T>(path, { ttlMs, timeoutMs: path === "/perps/markets" ? 15_000 : 9_000 });
    const value = pick(body);
    if (!Number.isFinite(value)) return { ok: false, reason: `${path} answered without a count` };
    return { ok: true, value };
  } catch (e) {
    return { ok: false, reason: reason(e) };
  }
}

/** The home page's live strip: market, venue and listing counts, read from the executor's public routes. */
export async function GET() {
  let cluster: string | null = null;
  const [perpsMarkets, perpsVenues, stocks, predictVenues, strategies] = await Promise.all([
    // Every perps market across the venues, merged per market with the best venue first (server/src/routes/perps.ts).
    count<{ rows: unknown[]; cluster?: string }>(
      "/perps/markets",
      (b) => {
        cluster = b.cluster ?? cluster;
        return Array.isArray(b.rows) ? b.rows.length : NaN;
      },
      5 * 60_000,
    ),
    count<{ venues: unknown[] }>("/perps/venues", (b) => (Array.isArray(b.venues) ? b.venues.length : NaN), 10 * 60_000),
    count<{ rows: unknown[] }>("/market/xstocks", (b) => (Array.isArray(b.rows) ? b.rows.length : NaN), 5 * 60_000),
    count<{ venues: unknown[] }>("/predict/venues", (b) => (Array.isArray(b.venues) ? b.venues.length : NaN), 10 * 60_000),
    count<{ total: number }>("/market/strategies?limit=1", (b) => b.total, 60_000),
  ]);
  const body: LiveSummary = { readAt: new Date().toISOString(), cluster, perpsMarkets, perpsVenues, stocks, predictVenues, strategies };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
