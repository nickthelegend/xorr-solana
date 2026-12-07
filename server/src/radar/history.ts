// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's track record (2026-12-07): how its calls did afterwards, graded on CoinGecko's onchain OHLCV.
 *
 * Out of sample by construction. A snapshot of the ranked scan (rank, score, verdict, top pool) is written down when it
 * is made, and graded only later, against prices that did not exist yet:
 *   entry = the close of the last hourly candle that had finished by the snapshot time
 *   exit  = the close of the last hourly candle that had finished by snapshot + 1h, 4h or 24h
 * both from the same Solana pool (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`, priced in the token itself). A row
 * whose pool shows no candle within 6 hours of either moment is left ungraded, never filled in.
 *
 * The first three snapshots are the scans committed as docs/proof/radar-scan.json (git history, 2026-12-07); the hosted
 * server adds one every two hours (`startRecorder`). Snapshots made before a scoring change keep the score they had.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { poolOhlcvHourly, radarSource } from './coingecko.js';
import type { RadarScan } from './radar.js';
import type { Verdict } from './score.js';
import seed from './history-seed.json' with { type: 'json' };

export type SnapshotRow = { rank: number; coinId: string; mint: string; symbol: string; score: number; verdict: Verdict; priceUsd: number | null; pool: string | null };
export type Snapshot = { at: string; sizeUsd: number; from: string; rows: SnapshotRow[] };

export const HORIZONS_H = [1, 4, 24] as const;
type Horizon = (typeof HORIZONS_H)[number];
const HOUR = 3_600_000;
const MAX_GAP_MS = 6 * HOUR;

const file = () => resolve(process.env.RADAR_HISTORY_FILE ?? 'data/radar-history.jsonl');

let cache: Snapshot[] | null = null;

/** Every snapshot, oldest first: the committed seed plus the server's own log. */
export async function snapshots(): Promise<Snapshot[]> {
  if (cache) return cache;
  const logged: Snapshot[] = [];
  try {
    for (const line of (await readFile(file(), 'utf8')).split('\n')) {
      if (!line.trim()) continue;
      try {
        logged.push(JSON.parse(line) as Snapshot);
      } catch {
        // a torn last line from a crash mid-write; the rest of the log stands
      }
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  const seen = new Set<string>();
  cache = [...(seed as Snapshot[]), ...logged].filter((s) => !seen.has(s.at) && seen.add(s.at)).sort((a, b) => a.at.localeCompare(b.at));
  return cache;
}

/** Write a scan down as a snapshot (appended to the log, one JSON line). */
export async function record(scan: RadarScan, from = 'hosted recorder'): Promise<Snapshot> {
  const snap: Snapshot = {
    at: scan.at,
    sizeUsd: scan.sizeUsd,
    from,
    rows: scan.rows.map((r, i) => ({ rank: i + 1, coinId: r.coinId, mint: r.mint, symbol: r.symbol, score: r.score, verdict: r.verdict, priceUsd: r.priceUsd, pool: r.topPool?.address ?? null })),
  };
  await mkdir(dirname(file()), { recursive: true });
  await appendFile(file(), `${JSON.stringify(snap)}\n`);
  (await snapshots()).push(snap);
  return snap;
}

/** Scan and record now, then every `everyMin` minutes. Failures are logged and retried at the next turn. */
export function startRecorder(takeScan: () => Promise<RadarScan>, everyMin = Number(process.env.RADAR_RECORD_EVERY_MIN ?? 120)): void {
  const run = async () => {
    try {
      const last = (await snapshots()).at(-1);
      if (last && Date.now() - Date.parse(last.at) < everyMin * 60_000 * 0.9) return;
      const s = await record(await takeScan());
      console.log(`Radar track record: snapshot ${s.at} (${s.rows.length} rows)`);
    } catch (e) {
      console.warn(`Radar track record: snapshot failed: ${e instanceof Error ? e.message : e}`);
    }
  };
  // Grade in the background too (start, then every 30 minutes), so a visitor never waits on the OHLCV reads.
  const warm = () => void trackRecord().catch((e) => console.warn(`Radar track record: grading failed: ${e instanceof Error ? e.message : e}`));
  void run().then(warm);
  setInterval(() => void run(), 10 * 60_000).unref();
  setInterval(warm, 31 * 60_000).unref();
}

// ── grading ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Candle = [number, number, number, number, number, number]; // [unix s, open, high, low, close, volume]

/** The close of the last hourly candle that had finished by `t`, if one finished within MAX_GAP_MS before it. */
export function closeBy(candles: Candle[], t: number): number | null {
  let best: Candle | null = null;
  for (const c of candles) {
    const end = c[0] * 1000 + HOUR;
    if (end <= t && (!best || c[0] > best[0])) best = c;
  }
  if (!best || t - (best[0] * 1000 + HOUR) > MAX_GAP_MS) return null;
  return best[4] > 0 ? best[4] : null;
}

export type Graded = { at: string; rank: number; symbol: string; mint: string; score: number; verdict: Verdict; entry: number; exits: Partial<Record<`h${Horizon}`, number>> };
export type GroupStats = { n: number; medianPct: number | null; meanPct: number | null; upShare: number | null };
export type TrackRecord = {
  at: string;
  source: ReturnType<typeof radarSource> & { ohlcv: string };
  window: { from: string | null; to: string | null };
  snapshots: number;
  rowsSeen: number;
  horizons: number[];
  /** Per horizon: Radar's #1 each snapshot, every row it rated Take or Watch, Pass, Avoid, and every row (the baseline). */
  stats: Record<`h${Horizon}`, { top: GroupStats; takeOrWatch: GroupStats; pass: GroupStats; avoid: GroupStats; all: GroupStats }>;
  recent: (Graded & { pct: Partial<Record<`h${Horizon}`, number>> })[];
  pending: number;
  ungraded: number;
};

const pct = (entry: number, exit: number) => (exit / entry - 1) * 100;

function stats(xs: number[]): GroupStats {
  if (!xs.length) return { n: 0, medianPct: null, meanPct: null, upShare: null };
  const s = xs.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { n: xs.length, medianPct: r(median), meanPct: r(xs.reduce((a, b) => a + b, 0) / xs.length), upShare: r(xs.filter((x) => x > 0).length / xs.length) };
}

const candles = new Map<string, { at: number; list: Candle[] }>();
const CANDLE_TTL_MS = Number(process.env.RADAR_OHLCV_TTL_MIN ?? 240) * 60_000;

async function poolCandles(pool: string, mint: string): Promise<Candle[]> {
  const k = `${pool}:${mint}`;
  const hit = candles.get(k);
  if (hit && Date.now() - hit.at < CANDLE_TTL_MS) return hit.list;
  const list = (await poolOhlcvHourly(pool, mint)) as Candle[];
  candles.set(k, { at: Date.now(), list });
  return list;
}

let last: { at: number; value: TrackRecord } | null = null;
let running: Promise<TrackRecord> | null = null;

/** The track record, recomputed at most every 30 minutes; candles per pool are reused for RADAR_OHLCV_TTL_MIN. */
export function trackRecord(now = Date.now()): Promise<TrackRecord> {
  if (last && now - last.at < 30 * 60_000) return Promise.resolve(last.value);
  running ??= grade(now)
    .then((v) => {
      last = { at: now, value: v };
      return v;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function grade(now: number): Promise<TrackRecord> {
  const snaps = await snapshots();
  const graded: Graded[] = [];
  let pending = 0;
  let ungraded = 0;
  let rowsSeen = 0;
  const due = new Map<string, { pool: string; mint: string }>();
  for (const s of snaps) {
    const t = Date.parse(s.at);
    for (const r of s.rows) {
      rowsSeen += 1;
      if (now < t + HORIZONS_H[0] * HOUR + HOUR) continue;
      if (r.pool) due.set(`${r.pool}:${r.mint}`, { pool: r.pool, mint: r.mint });
    }
  }
  const failed = new Set<string>();
  for (const [k, { pool, mint }] of due) {
    try {
      await poolCandles(pool, mint);
    } catch {
      failed.add(k);
    }
  }
  for (const s of snaps) {
    const t = Date.parse(s.at);
    for (const r of s.rows) {
      if (now < t + HORIZONS_H[0] * HOUR + HOUR) {
        pending += 1;
        continue;
      }
      const k = `${r.pool}:${r.mint}`;
      const list = r.pool && !failed.has(k) ? candles.get(k)?.list : undefined;
      const entry = list ? closeBy(list, t) : null;
      if (!list || entry == null) {
        ungraded += 1;
        continue;
      }
      const exits: Graded['exits'] = {};
      for (const h of HORIZONS_H) {
        if (now < t + h * HOUR + HOUR) continue;
        const x = closeBy(list, t + h * HOUR);
        if (x != null) exits[`h${h}`] = x;
      }
      if (!Object.keys(exits).length) {
        ungraded += 1;
        continue;
      }
      graded.push({ at: s.at, rank: r.rank, symbol: r.symbol, mint: r.mint, score: r.score, verdict: r.verdict, entry, exits });
    }
  }
  const of = (h: Horizon, keep: (g: Graded) => boolean) => stats(graded.filter((g) => keep(g) && g.exits[`h${h}`] != null).map((g) => pct(g.entry, g.exits[`h${h}`]!)));
  const st = Object.fromEntries(
    HORIZONS_H.map((h) => [
      `h${h}`,
      {
        top: of(h, (g) => g.rank === 1),
        takeOrWatch: of(h, (g) => g.verdict === 'take' || g.verdict === 'watch'),
        pass: of(h, (g) => g.verdict === 'pass'),
        avoid: of(h, (g) => g.verdict === 'avoid'),
        all: of(h, () => true),
      },
    ]),
  ) as TrackRecord['stats'];
  const recent = graded
    .filter((g) => g.rank <= 3)
    .sort((a, b) => b.at.localeCompare(a.at) || a.rank - b.rank)
    .slice(0, 12)
    .map((g) => ({ ...g, pct: Object.fromEntries(Object.entries(g.exits).map(([k, v]) => [k, Math.round(pct(g.entry, v) * 100) / 100])) }));
  return {
    at: new Date(now).toISOString(),
    source: { ...radarSource(), ohlcv: 'CoinGecko onchain OHLCV, hourly, top Solana pool per token' },
    window: { from: snaps[0]?.at ?? null, to: snaps.at(-1)?.at ?? null },
    snapshots: snaps.length,
    rowsSeen,
    horizons: [...HORIZONS_H],
    stats: st,
    recent,
    pending,
    ungraded,
  };
}
