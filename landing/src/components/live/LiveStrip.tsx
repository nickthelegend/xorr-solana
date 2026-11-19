"use client";

import Link from "next/link";
import type { LiveNumber, LiveSummary } from "@/lib/live-types";
import { Ticker } from "@/components/live/Ticker";
import { timeUtc, useJson } from "@/components/live/useJson";

type Tile = { key: keyof Omit<LiveSummary, "readAt" | "cluster">; label: string; note: string; href?: string };

const TILES: Tile[] = [
  { key: "perpsMarkets", label: "Perps markets", note: "Best venue first, alternatives a tap away", href: "/#markets" },
  { key: "perpsVenues", label: "Perps venues", note: "Wired into one order sheet", href: "/#venues" },
  { key: "stocks", label: "Tokenized stocks", note: "xStocks, routed through Jupiter", href: "/#markets" },
  { key: "predictVenues", label: "Prediction venues", note: "pm-AMM at the core", href: "/#venues" },
  { key: "strategies", label: "Strategies listed", note: "Each with a luck score", href: "/strategies" },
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
  return <span className="block text-[40px] font-semibold leading-[1.1] tracking-[-0.04em] text-ink tabular-nums">{n.value.toLocaleString("en-US")}</span>;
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
            Live from the XORR server
          </h2>
          <p className="text-[13px] text-ink/45" aria-live="polite">
            {load.state === "loading" && "Reading the executor…"}
            {load.state === "ok" &&
              (allFailed
                ? "The executor did not answer. No numbers are shown rather than old ones."
                : `Read at ${timeUtc(data!.readAt)}${data!.cluster ? ` · market data from Solana ${data!.cluster}` : ""} · refreshes every minute`)}
            {load.state === "error" && "This site could not reach its live route."}
            {(load.state === "error" || allFailed) && (
              <button type="button" onClick={retry} className="ml-2 inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">
                Try again
              </button>
            )}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 p-2 pt-4 sm:p-3 sm:pt-5 md:grid-cols-3 lg:grid-cols-6">
          {TILES.map((t) => (
            <li key={t.key} className="rounded-[22px] bg-black/40 p-4 sm:p-5">
              <Value n={data ? data[t.key] : null} loading={load.state === "loading"} />
              <p className="mt-2 text-[14px] font-semibold text-ink">{t.label}</p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink/45">{t.note}</p>
            </li>
          ))}
          <li className="rounded-[22px] bg-black/40 p-4 sm:p-5">
            <span className="block text-[40px] font-semibold leading-[1.1] tracking-[-0.04em] text-accent">Private</span>
            <p className="mt-2 text-[14px] font-semibold text-ink">Crews</p>
            <p className="mt-1 text-[12.5px] leading-snug text-ink/45">
              Crew rooms need a sign-in, so the server publishes no count. <Link href="/#crews" className="text-accent hover:text-accent-hover">How crews work</Link>
            </p>
          </li>
        </ul>
        {failures.length > 0 && !allFailed ? (
          <p className="px-6 pb-5 text-[12.5px] text-ink/40 sm:px-8">
            Not answered this minute: {failures.map((f) => `${f.label.toLowerCase()} (${(data![f.key] as { reason: string }).reason})`).join("; ")}.
          </p>
        ) : null}
        {allFailed ? (
          <p className="px-6 pb-5 text-[12.5px] text-ink/40 sm:px-8">{(data!.perpsVenues as { reason: string }).reason}</p>
        ) : null}
        <Ticker />
      </div>
    </section>
  );
}
