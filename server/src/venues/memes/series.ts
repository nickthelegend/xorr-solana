/**
 * Meme pool price series for sparklines (2026-11-14).
 *
 * The feeds carry no intraday series, so Discover and Trenches had no glyph on a meme row. GeckoTerminal has one per
 * pool (`/pools/:pool/ohlcv/minute`), one pool per call, on a keyless API that allows about ten calls a minute per IP
 * (https://www.geckoterminal.com/dex-api, checked 2026-11-14) and counts refused calls too. Asking for every row of every
 * viewer's table would 429 the feeds themselves, so:
 *
 *   - a route asked for pools marks them wanted in `meme_pool_series` and answers with whatever series are stored;
 *   - the scheduler's leader fetches wanted pools, most recently asked first, only with the calls the feeds and the
 *     terminal have left this minute (`geckoCallsInLastMinute`), and stores the 5-minute closes for every API copy;
 *   - a pool not fetched yet is reported as pending, never drawn from a guess.
 *
 * So however many people watch, each pool costs one upstream call per refresh (`SERIES_FRESH_MS`).
 */
import { query } from '../../db/index.js';
import { GECKO_CALLS_PER_MINUTE, MemeError, geckoCallsInLastMinute, json, lastGeckoCallAt, mintKey } from './shared.js';

const BASE = 'https://api.geckoterminal.com/api/v2/networks/solana';

/** A stored series younger than this is not fetched again. */
export const SERIES_FRESH_MS = 10 * 60_000;
/** Stored series are served, with their age, for up to this long. */
export const SERIES_SERVE_MS = 60 * 60_000;
/** A pool stays in the sweep while someone asked for it this recently. */
export const SERIES_WANTED_MS = 20 * 60_000;
/**
 * GeckoTerminal calls a minute the sweep leaves for the feeds, token reads, charts and trades: opening one meme's
 * terminal costs four, so the sweep takes at most three a minute and none while someone is reading.
 */
export const SWEEP_RESERVE = 7;
/** No sweep call within this long of another GeckoTerminal call, so a person's read goes first. */
export const SWEEP_QUIET_MS = 15_000;
/** At most this many pools in one request. */
export const MAX_POOLS = 60;

/** The windows a sparkline can show, and how many points each is thinned to. */
export const SERIES_WINDOWS = { h1: 3_600, h6: 6 * 3_600, h24: 24 * 3_600 } as const;
export type SeriesWindow = keyof typeof SERIES_WINDOWS;
const MAX_POINTS = 48;

export type Close = [unixSeconds: number, usd: number];

/** One pool's 5-minute closes for the last day, oldest first, from GeckoTerminal. */
export async function fetchPoolCloses(pool: string): Promise<Close[]> {
  mintKey(pool);
  const d = await json<{ data?: { attributes?: { ohlcv_list?: unknown } } }>(
    `${BASE}/pools/${pool}/ohlcv/minute?aggregate=5&limit=288&currency=usd`,
    'GeckoTerminal',
  );
  const list = d?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new MemeError('GeckoTerminal malformed OHLCV');
  return list
    .filter(
      (r): r is number[] =>
        Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[4]) && Number(r[4]) > 0,
    )
    .map((r) => [Number(r[0]), Number(r[4])] as Close)
    .sort((a, b) => a[0] - b[0]);
}

/** The closes inside `window` ending now, thinned evenly to at most 48 points with the last kept. Pure. */
export function windowCloses(closes: readonly Close[], window: SeriesWindow, nowSec: number): Close[] {
  const since = nowSec - SERIES_WINDOWS[window];
  const inside = closes.filter((c) => c[0] >= since);
  if (inside.length <= MAX_POINTS) return inside;
  const step = (inside.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => inside[Math.round(i * step)]!);
}

export type SeriesAnswer = {
  window: SeriesWindow;
  /** Per pool: closes in the window (oldest first) and when GeckoTerminal was read for it. */
  series: Record<string, { closes: number[]; from: number | null; to: number | null; fetchedAt: string }>;
  /** Pools asked for that have no stored series yet: queued for the sweep. */
  pending: string[];
  source: 'GeckoTerminal pool OHLCV, 5-minute closes';
};

/** Mark `pools` wanted and answer with the stored series for them. */
export async function requestSeries(pools: string[], window: SeriesWindow, now = Date.now()): Promise<SeriesAnswer> {
  const keys = [...new Set(pools)].slice(0, MAX_POOLS).map((p) => mintKey(p).toBase58());
  if (keys.length === 0) return { window, series: {}, pending: [], source: 'GeckoTerminal pool OHLCV, 5-minute closes' };
  // At most one write per pool a minute, however many viewers poll.
  await query(
    `INSERT INTO meme_pool_series (pool, requested_at) SELECT unnest($1::text[]), now()
     ON CONFLICT (pool) DO UPDATE SET requested_at = now()
       WHERE meme_pool_series.requested_at < now() - interval '1 minute'`,
    [keys],
  );
  const rows = await query<{ pool: string; closes: Close[]; fetched_at: Date }>(
    `SELECT pool, closes, fetched_at FROM meme_pool_series
      WHERE pool = ANY($1) AND closes IS NOT NULL AND fetched_at > now() - make_interval(secs => $2)`,
    [keys, SERIES_SERVE_MS / 1000],
  );
  const series: SeriesAnswer['series'] = {};
  for (const r of rows) {
    const w = windowCloses(r.closes, window, Math.floor(now / 1000));
    series[r.pool] = {
      closes: w.map((c) => c[1]),
      from: w[0]?.[0] ?? null,
      to: w.at(-1)?.[0] ?? null,
      fetchedAt: new Date(r.fetched_at).toISOString(),
    };
  }
  return {
    window,
    series,
    pending: keys.filter((k) => !series[k]),
    source: 'GeckoTerminal pool OHLCV, 5-minute closes',
  };
}

let sweeping = false;

/**
 * Fetch the wanted pools the spare GeckoTerminal budget allows: never-fetched first, then the most recently asked,
 * oldest series first. A refused call (429) ends the sweep for this tick; a failed pool waits five minutes.
 */
export async function seriesSweep(now = Date.now()): Promise<{ fetched: number; failed: number }> {
  if (sweeping) return { fetched: 0, failed: 0 };
  sweeping = true;
  let fetched = 0;
  let failed = 0;
  try {
    const spare = GECKO_CALLS_PER_MINUTE - SWEEP_RESERVE - geckoCallsInLastMinute(now);
    if (spare <= 0 || now - lastGeckoCallAt() < SWEEP_QUIET_MS) return { fetched, failed };
    const due = await query<{ pool: string }>(
      `SELECT pool FROM meme_pool_series
        WHERE requested_at > now() - make_interval(secs => $1)
          AND (fetched_at IS NULL OR fetched_at < now() - make_interval(secs => $2))
          AND (failed_at IS NULL OR failed_at < now() - interval '5 minutes')
        ORDER BY (fetched_at IS NULL) DESC, requested_at DESC, fetched_at ASC NULLS FIRST
        LIMIT $3`,
      // One a tick (the scheduler ticks every 30s): spaced out, never a burst beside someone's reads.
      [SERIES_WANTED_MS / 1000, SERIES_FRESH_MS / 1000, Math.min(spare, 1)],
    );
    for (const { pool } of due) {
      try {
        const closes = await fetchPoolCloses(pool);
        await query(
          `UPDATE meme_pool_series SET closes = $2::jsonb, fetched_at = now(), last_error = NULL, failed_at = NULL
            WHERE pool = $1`,
          [pool, JSON.stringify(closes)],
        );
        fetched += 1;
      } catch (e) {
        failed += 1;
        const message = e instanceof Error ? e.message : String(e);
        await query(`UPDATE meme_pool_series SET last_error = $2, failed_at = now() WHERE pool = $1`, [pool, message]);
        if (/HTTP 429/.test(message)) break;
      }
    }
    // Pools nobody has asked for in a day are dropped.
    await query(`DELETE FROM meme_pool_series WHERE requested_at < now() - interval '1 day'`);
    return { fetched, failed };
  } finally {
    sweeping = false;
  }
}
