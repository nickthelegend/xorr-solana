"use client";

import type { Ticker as T, TickersAnswer } from "@/lib/live-types";
import { timeUtc, useJson } from "@/components/live/useJson";

function money(n: number): string {
  const digits = n >= 1000 ? 0 : n >= 1 ? 2 : 4;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function Item({ t }: { t: T }) {
  const ch = t.changePct;
  const tone = ch === null ? "text-ink/40" : ch > 0 ? "text-up" : ch < 0 ? "text-down" : "text-ink/60";
  const sign = ch === null ? "" : ch > 0 ? "+" : ch < 0 ? "−" : "";
  return (
    <li className="flex shrink-0 items-baseline gap-2.5 px-5">
      <span className="text-[14px] font-semibold text-ink">{t.symbol}</span>
      <span className="text-[14px] tabular-nums text-ink/75">{money(t.price)}</span>
      <span className={`text-[13px] font-medium tabular-nums ${tone}`}>{ch === null ? "—" : `${sign}${Math.abs(ch).toFixed(2)}%`}</span>
      {t.venues ? (
        <span className="text-[12px] text-ink/35">
          {t.venues} venue{t.venues === 1 ? "" : "s"}
        </span>
      ) : null}
    </li>
  );
}

/**
 * The exchange-floor band: live perps marks (with how many venues list the market) and tokenized-stock prices, read
 * from the executor every minute. The row drifts sideways and pauses under the pointer; with reduced motion it is a
 * plain row you can scroll.
 */
export function Ticker() {
  const [load] = useJson<TickersAnswer>("/api/tickers", 60_000);
  if (load.state === "error") {
    return (
      <p className="border-t border-white/[0.06] px-6 py-4 text-[13px] text-ink/40 sm:px-8" aria-live="polite">
        Live prices are not answering right now; none are shown rather than old ones.
      </p>
    );
  }
  if (load.state === "loading" || !("tickers" in load.data)) {
    return (
      <div className="border-t border-white/[0.06] px-6 py-4 sm:px-8">
        <div aria-hidden className="skeleton h-5 rounded-full" />
      </div>
    );
  }
  const { tickers, readAt } = load.data;
  return (
    <div
      role="region"
      aria-label={`Live prices, read at ${timeUtc(readAt)}`}
      className="group relative overflow-hidden border-t border-white/[0.06] py-4 motion-reduce:overflow-x-auto"
    >
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-panel to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-panel to-transparent" />
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none">
        <ul className="flex">
          {tickers.map((t) => (
            <Item key={t.symbol} t={t} />
          ))}
        </ul>
        <ul className="flex motion-reduce:hidden" aria-hidden>
          {tickers.map((t) => (
            <Item key={`again-${t.symbol}`} t={t} />
          ))}
        </ul>
      </div>
    </div>
  );
}
