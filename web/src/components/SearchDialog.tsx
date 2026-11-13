"use client";
/** Search every listed market (perps majors, xStocks, trending and new memes) by name, symbol or address. */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { compactUsd, price } from "@/lib/format";
import { marketHref, matches } from "@/lib/markets";
import { useAllRows } from "@/lib/useMarkets";
import { Icon } from "./Icon";
import { Skeleton, TokenAvatar, cx } from "./ui";

const KIND_LABEL = { memes: "Meme", stocks: "xStock", perps: "Perp" } as const;

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const { rows, loading } = useAllRows();
  const router = useRouter();
  const hits = useMemo(() => rows.filter((r) => matches(r, q)).slice(0, 40), [rows, q]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const open = (i: number) => {
    const r = hits[i];
    if (!r) return;
    onClose();
    router.push(marketHref(r.kind, r.market));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-4 pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Search markets"
        className="w-full max-w-[640px] overflow-hidden rounded-xl border border-line-strong bg-[#121212] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Icon name="search" size={16} className="text-mute" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setCursor((c) => Math.min(c + 1, hits.length - 1));
              if (e.key === "ArrowUp") setCursor((c) => Math.max(c - 1, 0));
              if (e.key === "Enter") open(cursor);
            }}
            placeholder="Search by name, ticker or mint address"
            className="h-12 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          <kbd className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-mute">ESC</kbd>
        </div>
        <div className="scroll max-h-[50vh] overflow-y-auto py-1">
          {loading && rows.length === 0 ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : hits.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-mute">No listed market matches &ldquo;{q}&rdquo;.</p>
          ) : (
            hits.map((r, i) => (
              <button
                key={`${r.kind}:${r.market}`}
                type="button"
                onMouseEnter={() => setCursor(i)}
                onClick={() => open(i)}
                className={cx("flex w-full items-center gap-3 px-3 py-2 text-left", i === cursor && "bg-white/[0.06]")}
              >
                <TokenAvatar src={r.image} name={r.symbol} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">
                    {r.symbol} <span className="font-normal text-mute">{r.name}</span>
                  </span>
                  <span className="text-[11px] text-faint">{KIND_LABEL[r.kind]}</span>
                </span>
                <span className="num text-right text-[12px]">
                  <span className="block">{price(r.price)}</span>
                  {r.marketCap != null && <span className="block text-[11px] text-mute">MC {compactUsd(r.marketCap)}</span>}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
