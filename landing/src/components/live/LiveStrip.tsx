"use client";

import Link from "next/link";
import type { LiveNumber, LiveSummary } from "@/lib/live-types";
import { CountUp } from "@/components/motion/CountUp";
import { Ticker } from "@/components/live/Ticker";
import { timeUtc, useJson } from "@/components/live/useJson";

type Tile = { key: keyof Omit<LiveSummary, "readAt" | "cluster">; label: string; note: string };

const TILES: Tile[] = [
  { key: "perpsMarkets", label: "Perps markets", note: "Best price first" },
  { key: "perpsVenues", label: "Perps venues", note: "In one ticket" },
  { key: "stocks", label: "US stocks", note: "Open 24/7" },
  { key: "predictVenues", label: "Prediction venues", note: "Priced in cents" },
  { key: "strategies", label: "Strategies", note: "Each luck-checked" },
];

function Value({ n, loading }: { n: LiveNumber | null; loading: boolean }) {
  if (loading) return <span className="skeleton block h-[44px] w-24 rounded-xl" aria-hidden />;
  if (!n || !n.ok) {
    return (
      <span className="block text-[40px] font-semibold leading-[1.1] tracking-[-0.04em] text-ink/25" title={n && !n.ok ? n.reason : undefined}>
        —
      </span>
    );
  }
  return <CountUp value={n.value} className="block text-[40px] font-semibold leading-[1.1] tracking-[-0.04em] text-ink tabular-nums" />;
}

/**
 * The trading-credibility band: counts read live from the XORR executor through this site's /api/live, every minute.
 * While it loads the tiles shimmer; when the executor does not answer, each tile shows a dash and the band says why,
 * instead of an old or invented number.
 */
export function LiveStrip() {
  const [load, retry] = useJson<LiveSummary>("/api/live", 60_000);
  const data = load.state === "ok" ? load.data : null;
  const allFailed = data ? TILES.every((t) => !data[t.key].ok) : false;
  const failures = data ? TILES.filter((t) => !data[t.key].ok) : [];

  return (
    <section aria-labelledby="live-title" className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="dot-grid relative overflow-hidden rounded-[32px] bg-panel">
        <div className="flex flex-col gap-3 px-6 pt-6 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:pt-7">
          <h2 id="live-title" className="flex items-center gap-3 text-[15px] font-semibold text-ink">
            <span
              aria-hidden
              className={`size-2.5 rounded-full ${load.state === "error" || allFailed ? "bg-ink/30" : "animate-pulse-dot bg-accent"}`}
            />
            Live right now
          </h2>
          <p className="text-[13px] text-ink/45" aria-live="polite">
            {load.state === "loading" && "Asking the XORR server…"}
            {load.state === "ok" &&
              (allFailed
                ? "The XORR server isn't answering, so no numbers are shown."
                : `From the XORR server · updated ${timeUtc(data!.readAt)}`)}
            {load.state === "error" && "Live numbers are unavailable right now."}
            {(load.state === "error" || allFailed) && (
              <button type="button" onClick={retry} className="ml-2 inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">
                Try again
              </button>
            )}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 p-2 pt-4 sm:p-3 sm:pt-5 md:grid-cols-3 lg:grid-cols-6">
          {TILES.map((t) => (
            <li key={t.key} className="lift rounded-[22px] bg-black/40 p-4 sm:p-5">
              <Value n={data ? data[t.key] : null} loading={load.state === "loading"} />
              <p className="mt-2 text-[14px] font-semibold text-ink">{t.label}</p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink/45">{t.note}</p>
            </li>
          ))}
          <li className="lift rounded-[22px] bg-black/40 p-4 sm:p-5">
            <span className="block text-[40px] font-semibold leading-[1.1] tracking-[-0.04em] text-accent">Private</span>
            <p className="mt-2 text-[14px] font-semibold text-ink">
              <Link href="/#crews" className="hover:text-accent">Crews</Link>
            </p>
            <p className="mt-1 text-[12.5px] leading-snug text-ink/45">Counts stay private</p>
          </li>
        </ul>
        {failures.length > 0 && !allFailed ? (
          <p className="px-6 pb-5 text-[12.5px] text-ink/40 sm:px-8">
            Not answering right now: {failures.map((f) => f.label.toLowerCase()).join(", ")}.
          </p>
        ) : null}
        <Ticker />
      </div>
    </section>
  );
}
