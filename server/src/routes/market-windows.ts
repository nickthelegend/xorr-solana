/**
 * GET /market/windows?symbols=SOL,NVDAx — a day of prices per symbol with its change over 5 minutes, an hour, 6 hours
 * and a day (2026-11-14), for the Discover timeframe chips on xStock and perp rows.
 *
 * From the series the chart routes already serve, and nothing else:
 *   - an xStock: the executor's own recorded Jupiter prices (`market/observed.ts`, one reading about every 5 minutes);
 *   - a perp major: its spot reference, CoinGecko's 1-day OHLC (30-minute candles), as `/market/ohlc` serves it.
 *
 * A change is given only when the series has a point that far back (within a quarter of the window, or half for the
 * 5-minute one); otherwise it is null and the row says so. Each change carries the span it was actually measured over.
 */
import { Hono } from 'hono';
import { COINGECKO_IDS } from '../market/ids.js';
import { observedDay, type Observation } from '../market/observed.js';
import { getJson, staleValue } from '../http/get.js';
import { ON_SOLANA } from '../solana/clusters.js';
import { xStockKey } from '../venues/xstocks.js';

export const marketWindowRoutes = new Hono();

const COINGECKO = 'https://api.coingecko.com/api/v3';
export const WINDOWS = { m5: 5 * 60_000, h1: 3_600_000, h6: 6 * 3_600_000, h24: 24 * 3_600_000 } as const;
export type Window = keyof typeof WINDOWS;
export type WindowChange = { pct: number; spanMs: number } | null;

/** The change into the newest point over each window, from the newest point at least that old. Pure. */
export function windowChanges(points: readonly Observation[]): Record<Window, WindowChange> {
  const sorted = [...points].filter((p) => Number.isFinite(p.usd) && p.usd > 0).sort((a, b) => a.at - b.at);
  const out = { m5: null, h1: null, h6: null, h24: null } as Record<Window, WindowChange>;
  const last = sorted.at(-1);
  if (!last || sorted.length < 2) return out;
  for (const [w, ms] of Object.entries(WINDOWS) as [Window, number][]) {
    const slack = w === 'm5' ? ms / 2 : ms / 4;
    // A day may be anchored up to an hour short, as `market/observed.ts` anchors its 24h change; the span says so.
    const short = w === 'h24' ? 3_600_000 : 0;
    const anchor: Observation | undefined =
      [...sorted].reverse().find((p) => last.at - p.at >= ms) ??
      (last.at - sorted[0]!.at >= ms - short ? sorted[0] : undefined);
    if (!anchor || anchor === last || last.at - anchor.at > ms + slack) continue;
    out[w] = { pct: ((last.usd - anchor.usd) / anchor.usd) * 100, spanMs: last.at - anchor.at };
  }
  return out;
}

/** At most `count` points, evenly sampled, the newest kept. Pure. */
export function thinPoints(points: readonly Observation[], count = 48): Observation[] {
  if (points.length <= count) return [...points];
  const step = (points.length - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => points[Math.round(i * step)]!);
}

async function cryptoDay(symbol: string): Promise<Observation[]> {
  const url = `${COINGECKO}/coins/${COINGECKO_IDS[symbol]}/ohlc?vs_currency=usd&days=1`;
  // The same URL `/market/ohlc` and `/market/sparklines` read, so a warm cache there is a free answer here.
  const held = staleValue<[number, number, number, number, number][]>(url, 10 * 60_000);
  let rows = held;
  if (!rows) {
    // A screen does not sit through the upstream's retry ladder: past 8s it is told "not yet", and the read finishes in
    // the background so the next ask is answered from the cache.
    const fetching = getJson<[number, number, number, number, number][]>(url, 0, 10_000);
    void fetching.catch(() => undefined);
    let timer: NodeJS.Timeout | undefined;
    rows = await Promise.race([
      fetching,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('CoinGecko is still being fetched; retry shortly')), 8_000);
      }),
    ]).finally(() => clearTimeout(timer));
  }
  return rows.map((r) => ({ at: r[0], usd: r[4] }));
}

export type SymbolWindows = {
  symbol: string;
  source: string;
  points: [number, number][];
  change: Record<Window, WindowChange>;
};

marketWindowRoutes.get('/market/windows', async (c) => {
  const asked = [...new Set((c.req.query('symbols') ?? '').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 40);
  if (asked.length === 0) return c.json({ error: 'missing_symbols', detail: 'Pass ?symbols=, for example ?symbols=SOL,NVDAx.' }, 400);
  const out: Record<string, SymbolWindows> = {};
  const unavailable: Record<string, string> = {};
  await Promise.all(
    asked.map(async (raw) => {
      const equity = ON_SOLANA ? xStockKey(raw) : undefined;
      const crypto = COINGECKO_IDS[raw.toUpperCase()] ? raw.toUpperCase() : undefined;
      try {
        let points: Observation[];
        let source: string;
        if (equity) {
          points = await observedDay(equity);
          source = 'XORR-recorded Jupiter prices';
        } else if (crypto) {
          points = await cryptoDay(crypto);
          source = 'CoinGecko spot, 30-minute candles';
        } else {
          unavailable[raw] = 'No series for this symbol';
          return;
        }
        const key = equity ?? crypto!;
        out[key] = {
          symbol: key,
          source,
          points: thinPoints(points.sort((a, b) => a.at - b.at)).map((p) => [p.at, p.usd]),
          change: windowChanges(points),
        };
      } catch (e) {
        unavailable[raw] = e instanceof Error ? e.message : 'Series unavailable';
      }
    }),
  );
  return c.json({ windows: out, unavailable });
});
