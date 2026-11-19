"use client";

import Image from "next/image";
import Link from "next/link";
import type { StrategiesAnswer, StrategyListing } from "@/lib/live-types";
import { daysLive, pct, VERDICT_ART } from "@/components/live/format";
import { timeUtc, useJson } from "@/components/live/useJson";

function Row({ s }: { s: StrategyListing }) {
  const v = s.luck ? VERDICT_ART[s.luck.verdict] : null;
  const fwd = pct(s.forward?.returnPct ?? null);
  return (
    <li>
      <Link
        href={`/strategies#${s.id}`}
        className="flex h-full items-start gap-3.5 rounded-[20px] bg-black/40 p-3.5 pr-4 transition-colors duration-200 hover:bg-black/60 sm:p-4"
      >
        {v ? <Image src={v.src} alt={v.label} width={120} height={120} className="size-12 shrink-0" /> : <span className="size-12 shrink-0 rounded-full bg-raise" />}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[15px] font-semibold leading-snug text-ink">{s.title}</span>
          <span className="mt-1 block text-[12.5px] leading-snug text-ink/50">
            {s.instrument.label} · {v?.label ?? "No verdict"} · deflated Sharpe {s.luck ? s.luck.deflatedSharpe.toFixed(2) : "—"}
            <span className="sm:hidden"> · {daysLive(s.forward?.daysLive)}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`block text-[15px] font-semibold tabular-nums ${fwd.tone}`}>{fwd.text}</span>
          <span className="hidden text-[11.5px] text-ink/40 sm:block">{daysLive(s.forward?.daysLive)}</span>
        </span>
      </Link>
    </li>
  );
}

/** The top of the Strategy Market, live: ranked by deflated Sharpe, as the market ranks it. */
export function TopStrategies({ limit = 3, grid = "grid grid-cols-1 gap-2" }: { limit?: number; grid?: string }) {
  const [load, retry] = useJson<StrategiesAnswer>(`/api/strategies?limit=${limit}`, 60_000);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2.5 text-[14px] font-semibold text-ink">
          <span aria-hidden className={`size-2 rounded-full ${load.state === "error" ? "bg-ink/30" : "animate-pulse-dot bg-accent"}`} />
          Live from the Strategy Market
        </p>
        {load.state === "ok" && "readAt" in load.data ? (
          <span className="text-[12px] text-ink/40">Read at {timeUtc(load.data.readAt)}</span>
        ) : null}
      </div>
      <div className="mt-4" aria-live="polite">
        {load.state === "loading" ? (
          <ul className={grid} aria-label="Loading strategies">
            {Array.from({ length: limit }).map((_, i) => (
              <li key={i} className="skeleton h-[76px] rounded-[20px]" />
            ))}
          </ul>
        ) : load.state === "error" ? (
          <div className="rounded-[20px] bg-black/40 p-5 text-[14px] text-ink/60">
            The Strategy Market did not answer ({load.message}). No listings are shown rather than old ones.{" "}
            <button type="button" onClick={retry} className="inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">
              Try again
            </button>
          </div>
        ) : "strategies" in load.data && load.data.strategies.length > 0 ? (
          <ul className={grid}>
            {load.data.strategies.slice(0, limit).map((s) => (
              <Row key={s.id} s={s} />
            ))}
          </ul>
        ) : (
          <p className="rounded-[20px] bg-black/40 p-5 text-[14px] text-ink/60">No strategy is listed right now.</p>
        )}
      </div>
    </div>
  );
}
