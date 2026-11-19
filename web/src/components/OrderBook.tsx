"use client";
/**
 * The perp terminal's order book (2026-11-19, Nick: "a full trading terminal (order book, chart, positions) on desktop").
 *
 * Phoenix runs the one central limit order book among the Solana perp venues, so this panel reads Phoenix's live book
 * for the market (`GET /perps/phoenix/book`, best twelve levels a side, refreshed every 3 seconds): asks above the mid
 * in red, bids below in green, each row with its price, size in the market's base units and the running dollar total,
 * shaded by depth. A market Phoenix does not list says so; nothing is drawn from a guess.
 */
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import type { BookLevel } from "@/lib/types";
import { compactUsd, price as fmtPrice, units } from "@/lib/format";
import { Failure, Skeleton, Ticker, cx, useFlash } from "./ui";
import { VenueLogo } from "./VenueLogo";

const VENUE = "phoenix";

export function OrderBook({ market }: { market: string }) {
  const symbol = market.replace(/-PERP$/i, "");
  const book = useApi(`book:${VENUE}:${symbol}`, () => xorr.perpBook(VENUE, symbol), { refreshMs: 3_000, staleMs: 3_000 });
  const b = book.data?.book;
  const deepest = b ? Math.max(b.asks.at(-1)?.totalUsd ?? 0, b.bids.at(-1)?.totalUsd ?? 0, 1) : 1;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pb-2 pt-3">
        <span className="text-[13px] font-semibold">Order book</span>
        <span className="flex items-center gap-1.5 text-[11px] text-mute">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-up" aria-hidden />
          <VenueLogo venue="phoenix" size={14} round />
          Phoenix · live
        </span>
      </div>
      <div className="grid grid-cols-3 px-3 pb-1 text-[11px] text-mute">
        <span>Price</span>
        <span className="text-right">Size ({symbol})</span>
        <span className="text-right">Total</span>
      </div>
      {book.error && !book.data ? (
        <Failure error={book.error} onRetry={book.reload} compact className="m-3" />
      ) : !book.data ? (
        <div className="flex flex-col gap-1.5 px-3 py-2">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      ) : !b ? (
        <p className="px-3 py-6 text-center text-[12px] text-mute">{book.data.reason ?? "This venue has no order book"}</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col pb-2">
          {/*
            Two halves around the mid, each as tall as the panel allows: asks stacked up from the touch (the best ask sits just
            above the mid, the far levels clip at the top), bids down from it (the far levels clip at the bottom).
          */}
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
            {[...b.asks].reverse().map((l) => (
              <Row key={`a${l.price}`} level={l} side="ask" deepest={deepest} />
            ))}
          </div>
          <div className="my-1 flex shrink-0 items-center justify-between border-y border-line px-3 py-1.5">
            <Ticker value={b.mid} format={fmtPrice} className="text-[14px] font-semibold" />
            <span className="text-[11px] text-mute">
              {b.spreadBps == null ? "No spread" : `Spread ${b.spreadBps.toFixed(2)} bps`}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {b.bids.map((l) => (
              <Row key={`b${l.price}`} level={l} side="bid" deepest={deepest} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ level, side, deepest }: { level: BookLevel; side: "ask" | "bid"; deepest: number }) {
  const depth = Math.min(100, (level.totalUsd / deepest) * 100);
  // A level whose size changed between reads washes green (grew) or red (shrank), as Hyperliquid's book does.
  const flash = useFlash(level.size);
  return (
    <div className={cx("relative grid shrink-0 grid-cols-3 px-3 py-[3px] text-[12px]", flash === "up" && "flash-up", flash === "down" && "flash-down")}>
      <span
        aria-hidden
        className={cx("absolute inset-y-0 right-0", side === "ask" ? "bg-down/10" : "bg-up/10")}
        style={{ width: `${depth}%` }}
      />
      <span className={cx("num relative", side === "ask" ? "text-down" : "text-up")}>{fmtPrice(level.price)}</span>
      <span className="num relative text-right text-ink-2">{units(level.size, 2)}</span>
      <span className="num relative text-right text-mute">{compactUsd(level.totalUsd)}</span>
    </div>
  );
}
