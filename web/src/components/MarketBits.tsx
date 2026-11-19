"use client";
/** Pieces Discover, Trenches and the terminal share: the Quick Buy box, the timeframe chips, TXNS and a meme glyph. */
import { compactNumber, duration } from "@/lib/format";
import { TIMEFRAMES, type Timeframe } from "@/lib/markets";
import { activeAmount, setQuickBuy, useQuickBuy } from "@/lib/quickBuy";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Sparkline, cx } from "./ui";

/** The Quick Buy amount for the active preset, editable, with P1-P3. Both persist on this device. */
export function QuickBuyBox({ className, compact }: { className?: string; compact?: boolean }) {
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const amounts = q.amounts ?? (presets.data?.buySol.slice(0, 3) as [string, string, string] | undefined);
  return (
    <div className={cx("flex h-8 items-center gap-1.5 rounded-md border border-line-strong pl-2.5 pr-1 max-sm:h-12 max-sm:rounded-xl max-sm:pl-3", className)}>
      <span className={cx("text-[12px] font-semibold", compact && "hidden sm:inline")}>Quick Buy</span>
      <input
        aria-label={`Quick Buy amount in SOL for preset ${q.preset + 1}`}
        inputMode="decimal"
        value={amount ?? ""}
        disabled={!amounts}
        placeholder={presets.error ? "—" : "0.0"}
        title={presets.error ? "The server's Quick Buy presets could not be read" : "SOL spent by every Buy button; saved on this device"}
        onChange={(e) => {
          if (!amounts) return;
          const next = [...amounts] as [string, string, string];
          next[q.preset] = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 10);
          setQuickBuy({ amounts: next });
        }}
        className="num w-12 bg-transparent text-[13px] text-ink-2 outline-none placeholder:text-faint focus:text-ink max-sm:h-11 max-sm:text-[15px]"
      />
      <span className="text-[11px] text-faint">SOL</span>
      <div role="radiogroup" aria-label="Quick Buy preset" className="flex items-center">
        {(["P1", "P2", "P3"] as const).map((p, i) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={q.preset === i}
            title={amounts ? `${p}: ${amounts[i]} SOL` : p}
            onClick={() => setQuickBuy({ preset: i as 0 | 1 | 2 })}
            className={cx(
              "h-6 rounded px-1.5 text-[12px] font-semibold transition-colors max-sm:h-11 max-sm:min-w-11 max-sm:rounded-lg",
              q.preset === i ? "bg-select text-ink" : "text-mute hover:text-ink",
            )}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TimeframeChips({ value, onChange, className }: { value: Timeframe; onChange: (t: Timeframe) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Timeframe" className={cx("flex items-center gap-0.5", className)}>
      {TIMEFRAMES.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx(
            "h-7 rounded px-2.5 text-[12px] font-medium transition-colors max-sm:h-11 max-sm:min-w-11 max-sm:rounded-lg [@media(pointer:coarse)]:h-11",
            value === t.value ? "bg-select text-ink" : "text-mute hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export const tfLabel = (t: Timeframe) => TIMEFRAMES.find((x) => x.value === t)!.label;

/** Total trades in the window, then buys in green and sells in red, as the source counted them. */
export function Txns({ buys, sells, className }: { buys: number | null; sells: number | null; className?: string }) {
  if (buys == null && sells == null) return <span className={cx("text-[12px] text-faint", className)}>{"—"}</span>;
  return (
    <div className={cx("num leading-tight", className)}>
      <div className="text-[13px]">{compactNumber((buys ?? 0) + (sells ?? 0))}</div>
      <div className="whitespace-nowrap text-[11px]">
        <span className="text-up">{compactNumber(buys)}</span>
        <span className="text-faint"> / </span>
        <span className="text-down">{compactNumber(sells)}</span>
      </div>
    </div>
  );
}

/** A change label's tooltip when it was measured over a span other than exactly the window. */
export function spanNote(spanMs: number | null, tf: Timeframe) {
  return spanMs != null ? `Measured over ${duration(spanMs)} (${tfLabel(tf)} window)` : undefined;
}

/**
 * A meme's glyph from the server's stored closes: the line, or too few trades. While a pool's closes are still queued
 * (GeckoTerminal's rate limit lets the server fetch a few a minute), `fallback` draws the path rebuilt from the feed's
 * own window changes (`closesFromWindows`), dimmed and labelled as such; with neither, a quiet dash.
 */
export function MemeSpark({
  closes,
  pending,
  window,
  width = 110,
  height = 36,
  className,
  fallback,
}: {
  closes: number[] | undefined;
  pending: boolean;
  window: "h1" | "h6" | "h24";
  width?: number;
  height?: number;
  className?: string;
  fallback?: number[] | null;
}) {
  const label = window === "h1" ? "1h" : window === "h6" ? "6h" : "24h";
  if (!closes && fallback && fallback.length > 1)
    return (
      <Sparkline
        points={fallback}
        width={width}
        height={height}
        className={cx("opacity-60", className)}
        title={`${label} path from GeckoTerminal's window changes; the 5-minute closes are ${pending ? "queued" : "not fetched yet"}`}
      />
    );
  if (!closes)
    return (
      <span
        className={cx("inline-flex items-center gap-1 text-[11px] text-faint", className)}
        title="Queued: the server fetches a few GeckoTerminal series a minute within its rate limit"
        style={{ height }}
      >
        {pending ? (
          <>
            <span className="skeleton h-[2px] w-10" /> queued
          </>
        ) : (
          "—"
        )}
      </span>
    );
  return (
    <Sparkline
      points={closes}
      width={width}
      height={height}
      className={className}
      empty={`No trades in ${label}`}
      title={`${label} of 5-minute closes, GeckoTerminal`}
    />
  );
}
