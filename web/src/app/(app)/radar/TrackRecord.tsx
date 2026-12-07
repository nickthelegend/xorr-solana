"use client";
// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's track record (2026-12-07): its past scans graded afterwards on CoinGecko's onchain hourly OHLCV
 * (`GET /market/radar/track-record`, server/src/radar/history.ts). Median move after 1h, 4h or 24h for Radar's #1, for
 * what it rated Take or Watch, Pass and Avoid, against every row it scanned; the window and the waiting rows shown.
 */
import { useState } from "react";
import { Badge, Change, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { pct, price } from "@/lib/format";
import { VERDICT_LABEL, VERDICT_TONE, radar, type RadarGroupStats, type RadarHorizon, type RadarTrackRecord } from "@/lib/radar";
import { useApi } from "@/lib/useApi";
import { Attribution } from "./parts";

const HORIZONS: { value: RadarHorizon; label: string }[] = [
  { value: "h1", label: "1h" },
  { value: "h4", label: "4h" },
  { value: "h24", label: "24h" },
];

const when = (iso: string | null) =>
  iso ? `${new Date(iso).toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} UTC` : "—";

function Tile({ label, s, strong }: { label: string; s: RadarGroupStats; strong?: boolean }) {
  return (
    <div className={cx("min-w-0 rounded-md px-3 py-2.5", strong ? "bg-select" : "bg-raise")}>
      <p className="truncate text-[10px] uppercase tracking-wide text-faint">{label}</p>
      <p className="num mt-1 text-[20px] font-semibold leading-none">{s.n ? <Change value={s.medianPct}>{pct(s.medianPct, 2)}</Change> : <span className="text-faint">—</span>}</p>
      <p className="num mt-1 text-[11px] text-mute">{s.n ? `${Math.round((s.upShare ?? 0) * 100)}% up · n ${s.n}` : "n 0"}</p>
    </div>
  );
}

export function TrackRecordView({ onPick }: { onPick: (mint: string) => void }) {
  const q = useApi<RadarTrackRecord>("radar:track-record", () => radar.trackRecord(), { staleMs: 5 * 60_000, retryMs: 30_000 });
  const t = q.data;
  const best: RadarHorizon = t ? ([...HORIZONS].reverse().find((h) => t.stats[h.value].all.n > 0)?.value ?? "h1") : "h1";
  const [chosen, setChosen] = useState<RadarHorizon | null>(null);
  const h = chosen ?? best;
  if (!t) return q.error ? <Failure error={q.error} onRetry={q.reload} retrying={q.retryAt != null} /> : <Skeleton className="m-3 h-72" />;
  const st = t.stats[h];
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <Tabs value={h} onChange={setChosen} items={HORIZONS} kind="pill" />
        <span className="num text-[11px] text-faint">
          {when(t.window.from)} → {when(t.window.to)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 xl:grid-cols-5">
        <Tile label="Radar's #1" s={st.top} strong />
        <Tile label="Take + Watch" s={st.takeOrWatch} strong />
        <Tile label="Pass" s={st.pass} />
        <Tile label="Avoid" s={st.avoid} />
        <Tile label="Every row" s={st.all} />
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-3 text-[12px] text-mute">
        <span>
          <span className="num font-semibold text-ink">{t.snapshots}</span> scans
        </span>
        <span>
          <span className="num font-semibold text-ink">{t.rowsSeen - t.pending - t.ungraded}</span> graded
        </span>
        <span>
          <span className="num font-semibold text-ink">{t.pending}</span> waiting
        </span>
        {t.ungraded > 0 && (
          <span>
            <span className="num font-semibold text-ink">{t.ungraded}</span> no candles
          </span>
        )}
      </div>

      {t.recent.length ? (
        <div className="border-t border-line">
          <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,3.6rem)] gap-2 px-3 py-2 text-[10px] uppercase tracking-wide text-faint">
            <span>Top 3 per scan</span>
            {HORIZONS.map((x) => (
              <span key={x.value} className="text-right">
                {x.label}
              </span>
            ))}
          </div>
          {t.recent.map((g) => (
            <button
              key={`${g.at}${g.rank}`}
              type="button"
              onClick={() => onPick(g.mint)}
              className="grid w-full grid-cols-[minmax(0,1fr)_repeat(3,3.6rem)] items-center gap-2 border-t border-line px-3 py-2 text-left text-[12px] hover:bg-hover"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="num w-4 shrink-0 text-right text-faint">{g.rank}</span>
                <span className="truncate font-semibold">{g.symbol}</span>
                <Badge tone={VERDICT_TONE[g.verdict]} className="shrink-0">
                  {VERDICT_LABEL[g.verdict]} {g.score}
                </Badge>
                <span className="num hidden truncate text-faint sm:inline">
                  {when(g.at)} · {price(g.entry)}
                </span>
              </span>
              {HORIZONS.map((x) => (
                <span key={x.value} className="num text-right">
                  {g.pct[x.value] != null ? <Change value={g.pct[x.value]}>{pct(g.pct[x.value], 1)}</Change> : <span className="text-faint">—</span>}
                </span>
              ))}
            </button>
          ))}
        </div>
      ) : (
        <Empty icon="history" title="Nothing graded yet" detail={`${t.pending} rows waiting for their first hour.`} />
      )}

      <div className="space-y-1 px-3 py-3">
        <p className="text-[11px] text-faint">{t.source.ohlcv}</p>
        <Attribution source={t.source} at={t.at} />
      </div>
    </section>
  );
}
