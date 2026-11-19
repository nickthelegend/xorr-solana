"use client";
/**
 * Search (⌘K, Ctrl+K or /): every listed market (perps majors, xStocks, trending and new memes) by name, symbol or
 * address, the app's pages, and any Solana mint pasted in, opened in the terminal even when no feed lists it.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { compactUsd, pct, price } from "@/lib/format";
import { marketHref, matches } from "@/lib/markets";
import { useAllRows } from "@/lib/useMarkets";
import { VENUE_LABEL, venueRows, type PredictRow } from "@/lib/predict";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { VenueLogo } from "./VenueLogo";
import { Icon, type IconName } from "./Icon";
import { Change, Skeleton, TokenAvatar, cx } from "./ui";

const KIND_LABEL = { memes: "Meme", stocks: "xStock", perps: "Perp" } as const;
const PAGES: { label: string; href: string; icon: IconName; words: string }[] = [
  { label: "Discover", href: "/", icon: "globe", words: "discover markets home top trending" },
  { label: "Trenches", href: "/trenches", icon: "flame", words: "trenches memes new pairs pump" },
  { label: "Predict", href: "/predict", icon: "target", words: "predict predictions markets odds polymarket" },
  { label: "All xStocks", href: "/m/stocks", icon: "candles", words: "xstocks stocks shares equities list robinhood" },
  { label: "All perps", href: "/m/perps", icon: "layers", words: "perps perpetuals futures funding leverage list hyperliquid" },
  { label: "Strategies", href: "/strategies", icon: "layers", words: "strategies copy trading receipts follow" },
  { label: "Crews", href: "/crews", icon: "users", words: "crews chat calls groups" },
  { label: "Portfolio", href: "/portfolio", icon: "chart", words: "portfolio pnl positions wallet balance history" },
  { label: "Trade with AI", href: "/agents", icon: "robot", words: "agents ai arena trade with ai fleet bot" },
  { label: "Rewards", href: "/rewards", icon: "gift", words: "rewards invites referral beta codes" },
  { label: "Profile", href: "/u/me", icon: "user", words: "profile me account avatar" },
  { label: "Inbox", href: "/inbox", icon: "chat", words: "inbox messages dm direct requests" },
  { label: "Leaderboard", href: "/leaderboard", icon: "trophy", words: "leaderboard top traders ranks" },
  { label: "Settings", href: "/settings", icon: "settings", words: "settings preferences account" },
  { label: "Safety", href: "/safety", icon: "lock", words: "safety limits kill switch security" },
  { label: "Help", href: "/help", icon: "info", words: "help support faq docs" },
];
/** Shown before anything is typed: the places people jump to most. */
const QUICK = ["/", "/trenches", "/predict", "/strategies", "/portfolio", "/agents"];
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Hit =
  | { type: "page"; key: string; label: string; href: string; icon: IconName }
  | { type: "mint"; key: string; href: string; mint: string }
  | { type: "market"; key: string; href: string; row: ReturnType<typeof useAllRows>["rows"][number] }
  | { type: "predict"; key: string; href: string; p: PredictRow };

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const { rows, loading } = useAllRows();
  // The same kept listing the Predict page reads, so prediction markets are searchable too.
  const predict = useApi("predict:markets", () => xorr.predictMarkets(40), { refreshMs: 60_000, persist: 30 * 60_000 });
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const hits = useMemo<Hit[]>(() => {
    const s = q.trim().toLowerCase();
    const pages: Hit[] = (
      s ? PAGES.filter((p) => p.words.includes(s) || p.label.toLowerCase().includes(s)) : PAGES.filter((p) => QUICK.includes(p.href))
    ).map((p) => ({ type: "page", key: `page:${p.href}`, ...p }));
    const markets: Hit[] = rows
      .filter((r) => matches(r, q))
      .slice(0, 40)
      .map((r) => ({ type: "market", key: `${r.kind}:${r.pool ?? r.market}`, href: marketHref(r.kind, r.market), row: r }));
    const pasted = q.trim();
    const mint: Hit[] =
      MINT.test(pasted) && !rows.some((r) => r.market === pasted)
        ? [{ type: "mint", key: `mint:${pasted}`, href: marketHref("memes", pasted), mint: pasted }]
        : [];
    const predictions: Hit[] =
      s.length >= 2
        ? venueRows(predict.data?.data ?? [])
            .filter((r) => `${r.name} ${r.eventTitle ?? ""}`.toLowerCase().includes(s))
            .slice(0, 8)
            .map((r) => ({ type: "predict", key: `predict:${r.venue}:${r.market}`, href: `/predict/${r.venue}/${encodeURIComponent(r.market)}`, p: r }))
        : [];
    return [...mint, ...pages, ...markets, ...predictions];
  }, [rows, q, predict.data]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const open = (i: number) => {
    const h = hits[i];
    if (!h) return;
    onClose();
    router.push(h.href);
  };

  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-3 pt-[10vh] sm:p-4 sm:pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search markets"
        className="pop-in w-full max-w-[640px] overflow-hidden rounded-xl border border-line-strong bg-[#121212] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Icon name="search" size={16} className="text-mute" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={hits[cursor] ? `search-${cursor}` : undefined}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, hits.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              }
              if (e.key === "Enter") open(cursor);
            }}
            placeholder="Search markets, pages, or paste a mint address"
            className="h-12 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          <button type="button" onClick={onClose} className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-mute hover:text-ink">
            ESC
          </button>
        </div>
        <div ref={list} id="search-results" role="listbox" className="scroll max-h-[55vh] overflow-y-auto py-1">
          {loading && rows.length === 0 && hits.length === 0 ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : hits.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-mute">
              No listed market or page matches &ldquo;{q}&rdquo;. Paste a Solana mint address to open any token.
            </p>
          ) : (
            hits.map((h, i) => [
              i === 0 || hits[i - 1]!.type !== h.type ? (
                <div key={`head:${h.type}`} role="presentation" className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-faint">
                  {h.type === "page" ? (q.trim() ? "Pages" : "Jump to") : h.type === "mint" ? "Token" : h.type === "predict" ? "Predictions" : q.trim() ? "Markets" : "Markets you can trade"}
                </div>
              ) : null,
              <button
                key={h.key}
                id={`search-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === cursor}
                type="button"
                onMouseMove={() => i !== cursor && setCursor(i)}
                onClick={() => open(i)}
                className={cx("flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left", i < 10 && "rise-in", i === cursor && "bg-white/[0.06]")}
                style={{ ["--i" as string]: i }}
              >
                {h.type === "market" ? (
                  <>
                    <TokenAvatar src={h.row.image} name={h.row.symbol} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">
                        {h.row.symbol} <span className="font-normal text-mute">{h.row.name}</span>
                      </span>
                      <span className="text-[11px] text-faint">{KIND_LABEL[h.row.kind]}</span>
                    </span>
                    <span className="num text-right text-[12px]">
                      <span className="block">{h.row.marketCap != null ? `MC ${compactUsd(h.row.marketCap)}` : price(h.row.price)}</span>
                      {h.row.change24h != null && (
                        <Change value={h.row.change24h} className="block text-[11px]">
                          {pct(h.row.change24h)} 24h
                        </Change>
                      )}
                    </span>
                  </>
                ) : h.type === "predict" ? (
                  <>
                    <span className="flex h-[30px] w-[30px] items-center justify-center rounded-md bg-white/[0.05]">
                      <VenueLogo venue={h.p.venue} size={18} round />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{h.p.name}</span>
                      <span className="block truncate text-[11px] text-faint">
                        {h.p.eventTitle ? `${h.p.eventTitle} · ` : ""}
                        {VENUE_LABEL[h.p.source]}
                      </span>
                    </span>
                    <span className="num text-[13px] font-semibold">{h.p.yes == null ? "—" : `${Math.round(h.p.yes)}%`}</span>
                  </>
                ) : h.type === "page" ? (
                  <>
                    <span className="flex h-[30px] w-[30px] items-center justify-center rounded-md bg-white/[0.05] text-mute">
                      <Icon name={h.icon} size={15} />
                    </span>
                    <span className="flex-1 text-[13px] font-medium">{h.label}</span>
                    <span className="text-[11px] text-faint">Page</span>
                  </>
                ) : (
                  <>
                    <span className="flex h-[30px] w-[30px] items-center justify-center rounded-md bg-white/[0.05] text-mute">
                      <Icon name="link" size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">Open this mint in the terminal</span>
                      <span className="num block truncate text-[11px] text-faint">{h.mint}</span>
                    </span>
                  </>
                )}
              </button>,
            ])
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-[11px] text-faint">
          <span>
            <kbd className="rounded bg-white/[0.06] px-1">↑</kbd> <kbd className="rounded bg-white/[0.06] px-1">↓</kbd> move
          </span>
          <span>
            <kbd className="rounded bg-white/[0.06] px-1">Enter</kbd> open
          </span>
          <span className="hidden sm:inline">
            <kbd className="rounded bg-white/[0.06] px-1">/</kbd> or <kbd className="rounded bg-white/[0.06] px-1">⌘K</kbd> opens this anywhere
          </span>
          <span className="ml-auto">{rows.length} markets listed</span>
        </div>
      </div>
    </div>
  );
}
