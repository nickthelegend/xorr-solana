/**
 * Real candles for the Strategy Market, and nothing else (2026-11-18).
 *
 * Every series here is fetched from a venue or an index at the moment it is asked for, cached briefly, and returned
 * exactly as it came except for one thing: bars that have not closed yet are dropped, because a rule evaluated on a bar
 * still forming is a rule evaluated on a number that will change. Nothing is interpolated, carried forward or borrowed
 * from another instrument. A series that cannot be read is an error naming the source, and the route says so.
 *
 *   - xStocks: the deepest `<symbol>/USDC` pool's OHLCV on GeckoTerminal (`market/history.ts` finds the pool, the same
 *     source the agent's bands are seeded from).
 *   - SOL, daily: `history()` from `backtest/engine.ts`, CoinGecko's daily closes — close-only, so every bar's open,
 *     high and low ARE its close and the result says so. SOL intraday: the deepest SOL/USDC pool on GeckoTerminal.
 *   - Perps: Phoenix's own candles (`/v1/candles/:market`, exchange bars, never its external backfill) and its hourly
 *     funding history (`/v1/funding/:market/rates`). Bars before the market's first trade are Phoenix's flat filler and
 *     are dropped.
 */
import { getJson } from '../http/get.js';
import { history } from '../backtest/engine.js';
import { deepestUsdcPool } from '../market/history.js';
import { XSTOCKS } from '../venues/xstocks.js';
import { SOLANA_MINTS } from '../solana/clusters.js';
import { API as PHOENIX_API } from '../venues/perps/phoenix.js';
import { TIMEFRAME_MS, instrumentLabel, type Instrument, type Timeframe } from './rules.js';

export type Bar = { t: number; o: number; h: number; l: number; c: number };

export type Series = {
  instrument: string;
  timeframe: Timeframe;
  bars: Bar[];
  /** Where the bars came from, in words a reader can go and check. */
  source: string;
  /** True when the source has closes only, so stops and targets are checked on closes. */
  closeOnly: boolean;
};

/** Hourly funding, percent per hour, keyed by the hour it was published. */
export type FundingSeries = { points: { t: number; ratePct: number }[]; source: string };

export class SeriesUnavailable extends Error {
  readonly status = 422;
  constructor(detail: string) {
    super(detail);
    this.name = 'SeriesUnavailable';
  }
}

const GT = 'https://api.geckoterminal.com/api/v2/networks/solana';
/** The most bars a backtest replays, per timeframe: two years daily, about eight months of 4h, about fourteen weeks hourly. */
export const MAX_BARS: Record<Timeframe, number> = { '1d': 730, '4h': 1500, '1h': 2500 };
/** Fewer real bars than this and a backtest would be a story, not a measurement. */
export const MIN_BARS = 120;

/** Only bars whose interval has ended. */
export function closedOnly(bars: Bar[], timeframe: Timeframe, now = Date.now()): Bar[] {
  const span = TIMEFRAME_MS[timeframe];
  return bars.filter((b) => b.t + span <= now);
}

function valid(b: Bar): boolean {
  return [b.o, b.h, b.l, b.c].every((v) => Number.isFinite(v) && v > 0) && Number.isFinite(b.t) && b.t > 0;
}

function sortUnique(bars: Bar[]): Bar[] {
  const byT = new Map<number, Bar>();
  for (const b of bars) if (valid(b)) byT.set(b.t, b);
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

type GtOhlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } };

async function geckoBars(pool: string, timeframe: Timeframe): Promise<Bar[]> {
  const path = timeframe === '1d' ? 'day?aggregate=1' : timeframe === '4h' ? 'hour?aggregate=4' : 'hour?aggregate=1';
  const res = await getJson<GtOhlcv>(`${GT}/pools/${pool}/ohlcv/${path}&limit=1000`, timeframe === '1d' ? 3_600_000 : 600_000, 25_000);
  const rows = res.data?.attributes?.ohlcv_list ?? [];
  return sortUnique(
    rows.map((r) => ({ t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]) })),
  );
}

type PhoenixCandle = { time: number; open: number; high: number; low: number; close: number; tradeCount?: number; externalSource?: string };

async function phoenixBars(market: string, timeframe: Timeframe, now: number): Promise<Bar[]> {
  const span = TIMEFRAME_MS[timeframe];
  const end = Math.floor(now / span) * span;
  const start = end - MAX_BARS[timeframe] * span;
  const rows = await getJson<PhoenixCandle[]>(
    `${PHOENIX_API}/v1/candles/${encodeURIComponent(market)}?timeframe=${timeframe}&startTime=${start}&endTime=${end}&limit=2500`,
    timeframe === '1d' ? 3_600_000 : 600_000,
    25_000,
  );
  if (!Array.isArray(rows)) throw new SeriesUnavailable(`Phoenix returned no candles for ${market}.`);
  // Exchange bars only, and only from the market's first trade on: before it Phoenix fills the range with a flat bar.
  const first = rows.findIndex((r) => (r.tradeCount ?? 0) > 0 && !r.externalSource);
  if (first < 0) return [];
  return sortUnique(
    rows
      .slice(first)
      .filter((r) => !r.externalSource)
      .map((r) => ({ t: Number(r.time), o: Number(r.open), h: Number(r.high), l: Number(r.low), c: Number(r.close) })),
  );
}

/** The real series for an instrument and timeframe, newest bar last, closed bars only, at most `MAX_BARS`. */
export async function candles(instrument: Instrument, timeframe: Timeframe, now = Date.now()): Promise<Series> {
  const label = instrumentLabel(instrument);
  let bars: Bar[];
  let source: string;
  let closeOnly = false;
  try {
    if (instrument.kind === 'perp') {
      bars = await phoenixBars(instrument.market, timeframe, now);
      source = `Phoenix perps ${instrument.market} ${timeframe} exchange candles (${PHOENIX_API}/v1/candles)`;
    } else if (instrument.kind === 'sol' && timeframe === '1d') {
      const closes = await history('SOL', 365);
      bars = sortUnique(closes.map(([t, c]) => ({ t: Math.floor(t / 86_400_000) * 86_400_000, o: c, h: c, l: c, c })));
      // CoinGecko's last daily point is the price now, not a close; the day it starts is still open.
      source = 'CoinGecko SOL daily closes (market_chart, one sample per UTC day)';
      closeOnly = true;
    } else {
      const symbol = instrument.kind === 'xstock' ? instrument.symbol : 'SOL';
      const mint = instrument.kind === 'xstock' ? XSTOCKS[instrument.symbol]!.address : SOLANA_MINTS.wsol;
      const pool = await deepestUsdcPool(symbol, mint);
      if (!pool) throw new SeriesUnavailable(`GeckoTerminal indexes no ${symbol}/USDC pool, so there is no ${symbol} series to test on.`);
      bars = await geckoBars(pool, timeframe);
      source = `GeckoTerminal ${symbol}/USDC pool ${pool} ${timeframe} OHLCV`;
    }
  } catch (e) {
    if (e instanceof SeriesUnavailable) throw e;
    throw new SeriesUnavailable(`The ${label} ${timeframe} series could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  bars = closedOnly(bars, timeframe, now).slice(-MAX_BARS[timeframe]);
  return { instrument: label, timeframe, bars, source, closeOnly };
}

type PhoenixFunding = { rates?: { timestamp: number | string; fundingRatePercentage: string }[] };

/** Phoenix's hourly funding history for a perp market across [from, to], fetched in 60-day pages. */
export async function phoenixFunding(market: string, from: number, to: number): Promise<FundingSeries> {
  const page = 60 * 86_400_000;
  const points = new Map<number, number>();
  for (let start = Math.floor(from / 3_600_000) * 3_600_000; start < to; start += page) {
    const end = Math.min(to, start + page);
    const res = await getJson<PhoenixFunding>(
      `${PHOENIX_API}/v1/funding/${encodeURIComponent(market)}/rates?startTime=${start}&endTime=${end}&limit=5000`,
      600_000,
      25_000,
    ).catch((e: unknown) => {
      throw new SeriesUnavailable(`Phoenix funding history for ${market} could not be read: ${e instanceof Error ? e.message : String(e)}`);
    });
    for (const r of res.rates ?? []) {
      const raw = Number(r.timestamp);
      const t = raw < 1e12 ? raw * 1000 : raw;
      const rate = Number(r.fundingRatePercentage);
      if (Number.isFinite(t) && Number.isFinite(rate)) points.set(Math.floor(t / 3_600_000) * 3_600_000, rate);
    }
  }
  return {
    points: [...points.entries()].sort((a, b) => a[0] - b[0]).map(([t, ratePct]) => ({ t, ratePct })),
    source: `Phoenix perps ${market} hourly funding (${PHOENIX_API}/v1/funding/${market}/rates)`,
  };
}
