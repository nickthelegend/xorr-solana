"use client";
// MIT · Copyright (c) 2026 Nivesh Gajengi
/** Pieces Radar's views share: the CoinGecko attribution line and the score dial. */
import { cx } from "@/components/ui";
import { age } from "@/lib/format";
import type { RadarRow, RadarSource } from "@/lib/radar";

export function Attribution({ source, at, className }: { source?: RadarSource; at?: string; className?: string }) {
  return (
    <p className={cx("flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint", className)}>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink-2 hover:text-ink">
        Data provided by CoinGecko
      </a>
      {source && <span title={`${source.market} · ${source.onchain}`}>{source.plan === "public" ? "keyless public tier" : `${source.plan} key`}</span>}
      {at && <span>· updated {age(at)} ago</span>}
    </p>
  );
}

export function ScoreDial({ score, verdict, size = 40 }: { score: number; verdict: RadarRow["verdict"]; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const color = verdict === "take" ? "var(--color-up)" : verdict === "avoid" ? "var(--color-down)" : verdict === "watch" ? "var(--color-lavender)" : "var(--color-mute)";
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} title={`Radar score ${score} of 100`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(247 247 248 / 0.08)" strokeWidth="3" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
      </svg>
      <span className="num absolute text-[12px] font-semibold text-ink">{score}</span>
    </span>
  );
}
