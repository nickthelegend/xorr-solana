"use client";
/**
 * Search (⌘K, Ctrl+K, / or the field in the top bar), laid out as Clashy's search sheet (`ui/search-sheet.tsx`) and
 * pump.fun's: the box on top with kind chips under it. Before anything is typed: what you searched and opened recently
 * (this browser only), the day's top movers as cards, the best strategies and the places people jump to. Typing searches
 * every listed market (perps majors, xStocks, trending and new memes), prediction markets, Strategy market listings,
 * people (`/people?q=`) and the app's pages, grouped by kind, best match first; a pasted Solana mint opens in the
 * terminal even when no feed lists it. ↑ ↓ move through every result, Enter opens, Tab changes the kind.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { compactUsd, pct, price } from "@/lib/format";
import { marketHref, type MarketRow } from "@/lib/markets";
import { useAllRows } from "@/lib/useMarkets";
import { VENUE_LABEL, venueRows, type PredictRow } from "@/lib/predict";
import { personName, type Profile } from "@/lib/social";
import { instrumentSymbol, returnPct, type ListedStrategy } from "@/lib/strategies";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { KEYS, market as strategyMarket, useLogos } from "./strategy/api";
import { InstrumentMark } from "./strategy/parts";
import { social } from "./social/api";
import { PersonAvatar } from "./social/parts";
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
  { label: "Strategy market", href: "/strategies", icon: "layers", words: "strategies copy trading receipts follow market sell backtest" },
  { label: "Sell a strategy", href: "/strategies/new", icon: "plus", words: "sell list strategy compose backtest" },
  { label: "My strategies", href: "/strategies/me", icon: "coins", words: "my strategies earnings fees settlement copying" },
  { label: "Crews", href: "/crews", icon: "users", words: "crews chat calls groups" },
  { label: "Portfolio", href: "/portfolio", icon: "chart", words: "portfolio pnl positions wallet balance history" },
  { label: "Trade with AI", href: "/agents", icon: "robot", words: "agents ai arena trade with ai fleet bot" },
  { label: "Rewards", href: "/rewards", icon: "gift", words: "rewards invites referral beta codes" },
  { label: "Profile", href: "/u/me", icon: "user", words: "profile me account avatar" },
  { label: "Inbox", href: "/inbox", icon: "chat", words: "inbox messages dm direct requests" },
  { label: "Leaderboard", href: "/leaderboard", icon: "trophy", words: "leaderboard top traders ranks" },
  { label: "Settings", href: "/settings", icon: "settings", words: "settings preferences account notifications risk" },
  { label: "Safety", href: "/safety", icon: "lock", words: "safety limits kill switch security revoke" },
  { label: "Help", href: "/help", icon: "info", words: "help support faq docs" },
];
/** Shown before anything is typed: the places people jump to most. */
const QUICK = ["/", "/trenches", "/predict", "/strategies", "/portfolio", "/agents"];
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Filter = "all" | "markets" | "predict" | "strategies" | "people" | "pages";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "markets", label: "Markets" },
  { value: "predict", label: "Predictions" },
  { value: "strategies", label: "Strategies" },
  { value: "people", label: "People" },
  { value: "pages", label: "Pages" },
];

/* ───────── recent searches and views, kept in this browser ───────── */

type Viewed = { key: string; href: string; title: string; sub: string; image?: string | null; kind: "market" | "predict" | "strategy" | "person" | "page" | "mint"; wallet?: string };
const RECENT_KEY = "xorr:web:search:recent";
const VIEWED_KEY = "xorr:web:search:viewed";
const memorySubs = new Set<() => void>();
const memoryCache = new Map<string, { raw: string | null; value: unknown }>();

function readList<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = null;
  }
  const hit = memoryCache.get(key);
  if (hit && hit.raw === raw) return hit.value as T[];
  let value: T[] = [];
  try {
    const v = raw ? JSON.parse(raw) : [];
    value = Array.isArray(v) ? v : [];
  } catch {
    value = [];
  }
  memoryCache.set(key, { raw, value });
  return value;
}
function writeList<T>(key: string, list: T[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Storage blocked: the list is simply not remembered.
  }
  memorySubs.forEach((f) => f());
}
const EMPTY: never[] = [];
function useList<T>(key: string): T[] {
  return useSyncExternalStore(
    (cb) => {
      memorySubs.add(cb);
      return () => void memorySubs.delete(cb);
    },
    () => readList<T>(key),
    () => EMPTY as T[],
  );
}

/** Best match first: exact, starts with, a word starts with, contains. -1 when it does not match. */
function score(hay: string, q: string) {
  const h = hay.toLowerCase();
  if (h === q) return 4;
  if (h.startsWith(q)) return 3;
  if (h.split(/[\s/-]+/).some((w) => w.startsWith(q))) return 2;
  return h.includes(q) ? 1 : -1;
}

type Hit =
  | { type: "page"; key: string; label: string; href: string; icon: IconName }
  | { type: "mint"; key: string; href: string; mint: string }
  | { type: "market"; key: string; href: string; row: MarketRow }
  | { type: "predict"; key: string; href: string; p: PredictRow }
  | { type: "strategy"; key: string; href: string; s: ListedStrategy }
  | { type: "person"; key: string; href: string; p: Profile }
  | { type: "viewed"; key: string; href: string; v: Viewed }
  | { type: "mover"; key: string; href: string; row: MarketRow };

const GROUP: Record<Hit["type"], string> = {
  viewed: "Recently viewed",
  mover: "Top movers, 24h",
  mint: "Token",
  market: "Markets",
  predict: "Predictions",
  strategy: "Strategies",
  person: "People",
  page: "Pages",
};

function viewedOf(h: Hit): Viewed | null {
  switch (h.type) {
    case "market":
    case "mover":
      return { key: h.key, href: h.href, title: h.row.symbol, sub: `${KIND_LABEL[h.row.kind]} · ${h.row.name}`, image: h.row.image, kind: "market" };
    case "predict":
      return { key: h.key, href: h.href, title: h.p.name, sub: VENUE_LABEL[h.p.source], kind: "predict" };
    case "strategy":
      return { key: h.key, href: h.href, title: h.s.title, sub: `Strategy · ${h.s.instrument.label}`, kind: "strategy" };
    case "person":
      return { key: h.key, href: h.href, title: personName(h.p, h.p.wallet), sub: h.p.handle ? `@${h.p.handle}` : "Trader", kind: "person", wallet: h.p.wallet ?? undefined };
    case "page":
      return { key: h.key, href: h.href, title: h.label, sub: "Page", kind: "page" };
    case "mint":
      return { key: h.key, href: h.href, title: `${h.mint.slice(0, 4)}…${h.mint.slice(-4)}`, sub: "Token", kind: "mint" };
    case "viewed":
      return h.v;
  }
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [cursor, setCursor] = useState(0);
  const [debounced, setDebounced] = useState("");
  const { rows, loading } = useAllRows();
  // The same kept listing the Predict page reads, so prediction markets are searchable too.
  const predict = useApi("predict:markets", () => xorr.predictMarkets(40), { refreshMs: 60_000, persist: 30 * 60_000 });
  const strategies = useApi(KEYS.list("deflated_sharpe"), () => strategyMarket.list({ sort: "deflated_sharpe" }), { staleMs: 60_000 });
  const s = debounced.trim().toLowerCase();
  const people = useApi(s.length >= 2 && !MINT.test(debounced.trim()) ? `search:people:${s}` : null, () => social.search(s), { staleMs: 60_000 });
  const recent = useList<string>(RECENT_KEY);
  const viewed = useList<Viewed>(VIEWED_KEY);
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // People are asked of the server, so wait for a pause in typing.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 220);
    return () => clearTimeout(t);
  }, [q]);

  const typed = q.trim().toLowerCase();
  const hits = useMemo<Hit[]>(() => {
    const want = (f: Filter) => filter === "all" || filter === f;
    if (!typed) {
      const out: Hit[] = [];
      const kindOf: Record<Viewed["kind"], Filter> = { market: "markets", mint: "markets", predict: "predict", strategy: "strategies", person: "people", page: "pages" };
      for (const v of viewed.slice(0, 6)) if (want(kindOf[v.kind])) out.push({ type: "viewed", key: `viewed:${v.key}`, href: v.href, v });
      if (want("markets"))
        out.push(
          ...rows
            .filter((r) => r.change24h != null && (r.liquidity ?? 0) >= 20_000)
            .sort((a, b) => Math.abs(b.change24h!) - Math.abs(a.change24h!))
            .slice(0, 6)
            .map((r): Hit => ({ type: "mover", key: `mover:${r.kind}:${r.market}`, href: marketHref(r.kind, r.market), row: r })),
        );
      if (want("strategies"))
        out.push(...(strategies.data?.strategies ?? []).slice(0, filter === "strategies" ? 12 : 3).map((x): Hit => ({ type: "strategy", key: `strategy:${x.id}`, href: `/strategies/${encodeURIComponent(x.id)}`, s: x })));
      if (want("pages")) out.push(...PAGES.filter((p) => filter === "pages" || QUICK.includes(p.href)).map((p): Hit => ({ type: "page", key: `page:${p.href}`, ...p })));
      return out;
    }
    const pasted = q.trim();
    const mint: Hit[] = MINT.test(pasted) && !rows.some((r) => r.market === pasted) ? [{ type: "mint", key: `mint:${pasted}`, href: marketHref("memes", pasted), mint: pasted }] : [];
    const best = <T,>(items: T[], text: (t: T) => string[], n: number) =>
      items
        .map((t) => [t, Math.max(...text(t).map((x) => score(x, typed)))] as const)
        .filter(([, sc]) => sc >= 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([t]) => t);
    const markets: Hit[] = want("markets") ? best(rows, (r) => [r.symbol, r.name, r.market], filter === "markets" ? 40 : 12).map((r) => ({ type: "market", key: `${r.kind}:${r.pool ?? r.market}`, href: marketHref(r.kind, r.market), row: r })) : [];
    const predictions: Hit[] =
      want("predict") && typed.length >= 2
        ? best(venueRows(predict.data?.data ?? []), (r) => [r.name, r.eventTitle ?? ""], filter === "predict" ? 20 : 5).map((r) => ({ type: "predict", key: `predict:${r.venue}:${r.market}`, href: `/predict/${r.venue}/${encodeURIComponent(r.market)}`, p: r }))
        : [];
    const strats: Hit[] = want("strategies")
      ? best(strategies.data?.strategies ?? [], (x) => [x.title, x.instrument.label, x.author.wallet ?? ""], filter === "strategies" ? 20 : 5).map((x) => ({ type: "strategy", key: `strategy:${x.id}`, href: `/strategies/${encodeURIComponent(x.id)}`, s: x }))
      : [];
    const persons: Hit[] = want("people") ? (people.data?.people ?? []).filter((p) => p.wallet).slice(0, filter === "people" ? 20 : 5).map((p) => ({ type: "person", key: `person:${p.wallet}`, href: `/u/${p.wallet}`, p })) : [];
    const pages: Hit[] = want("pages") ? PAGES.filter((p) => p.words.includes(typed) || p.label.toLowerCase().includes(typed)).map((p) => ({ type: "page", key: `page:${p.href}`, ...p })) : [];
    return [...mint, ...markets, ...predictions, ...strats, ...persons, ...pages];
  }, [rows, q, typed, filter, predict.data, strategies.data, people.data, viewed]);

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
    const v = viewedOf(h);
    if (v) writeList(VIEWED_KEY, [v, ...viewed.filter((x) => x.key !== v.key)].slice(0, 8));
    const term = q.trim();
    if (term && !MINT.test(term)) writeList(RECENT_KEY, [term, ...recent.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 8));
    onClose();
    router.push(h.href);
  };

  const searchingPeople = (filter === "all" || filter === "people") && s.length >= 2 && people.loading && !people.data;
  const strategySymbols = useMemo(() => (strategies.data?.strategies ?? []).map((x) => instrumentSymbol(x.instrument.label, x.instrument.kind)), [strategies.data]);
  const logos = useLogos(strategySymbols);
  const movers = hits.map((h, i) => [h, i] as const).filter(([h]) => h.type === "mover");
  // The top movers as a grid of cards, drawn where the first of them falls in the results, so the order on screen is the
  // order ↑ and ↓ move through.
  const moverGrid = (
                <div className="px-2 pt-3">
                  <Head title={GROUP.mover} />
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {movers.map(([h, i]) => (
                      <button
                        key={h.key}
                        id={`search-${i}`}
                        data-index={i}
                        role="option"
                        aria-selected={i === cursor}
                        type="button"
                        onMouseMove={() => i !== cursor && setCursor(i)}
                        onClick={() => open(i)}
                        className={cx("rise-in flex items-center gap-2.5 rounded-[14px] p-2.5 text-left transition-colors", i === cursor ? "bg-white/[0.08]" : "bg-white/[0.035] hover:bg-white/[0.06]")}
                        style={{ ["--i" as string]: i }}
                      >
                        {h.type === "mover" && (
                          <>
                            <TokenAvatar src={h.row.image} name={h.row.symbol} size={34} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold">{h.row.symbol}</span>
                              <span className="num block truncate text-[11px] text-mute">{h.row.marketCap != null ? compactUsd(h.row.marketCap) : price(h.row.price)}</span>
                            </span>
                            <Change value={h.row.change24h} className="text-[12px] font-semibold">
                              {pct(h.row.change24h)}
                            </Change>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );

  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-3 pt-[8vh] sm:p-4 sm:pt-[10vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="pop-in flex max-h-[80vh] w-full max-w-[720px] flex-col overflow-hidden rounded-[20px] bg-[#0f0f12] shadow-2xl shadow-black/60 ring-1 ring-white/[0.08]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-4 pt-4">
          <div className="flex h-12 items-center gap-2.5 rounded-full bg-raise px-4 focus-within:ring-2 focus-within:ring-lavender/50">
            <Icon name="search" size={17} className="shrink-0 text-mute" />
            <input
              ref={input}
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
                if (e.key === "Tab") {
                  e.preventDefault();
                  const i = FILTERS.findIndex((f) => f.value === filter);
                  setFilter(FILTERS[(i + (e.shiftKey ? FILTERS.length - 1 : 1)) % FILTERS.length]!.value);
                  setCursor(0);
                }
                if (e.key === "Enter") open(cursor);
              }}
              placeholder="Search markets, strategies, people, or paste a mint"
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
            />
            {q ? (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  input.current?.focus();
                }}
                aria-label="Clear the search" className="hit flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-mute hover:text-ink">
                <Icon name="close" size={12} />
              </button>
            ) : (
              <kbd className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-mute">ESC</kbd>
            )}
          </div>
          <div role="tablist" aria-label="Search in" className="scroll -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => {
                  setFilter(f.value);
                  setCursor(0);
                  input.current?.focus();
                }}
                className={cx("h-8 shrink-0 rounded-full px-3.5 text-[12px] font-medium transition-colors", filter === f.value ? "bg-ink text-black" : "bg-white/[0.05] text-ink-2 hover:text-ink")}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={list} id="search-results" role="listbox" aria-label="Results" className="scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1">
          {!typed && recent.length > 0 && filter === "all" && (
            <div className="px-2 pt-2">
              <Head title="Recent searches" onClear={() => writeList(RECENT_KEY, [])} />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {recent.map((r) => (
                  <span key={r} className="inline-flex h-8 items-center gap-1 rounded-full bg-white/[0.05] pl-3 pr-1 text-[12px] text-ink-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQ(r);
                        setCursor(0);
                        input.current?.focus();
                      }}
                      className="flex items-center gap-1.5 hover:text-ink"
                    >
                      <Icon name="history" size={12} className="text-faint" />
                      {r}
                    </button>
                    <button type="button" aria-label={`Forget ${r}`} onClick={() => writeList(RECENT_KEY, recent.filter((x) => x !== r))} className="flex h-6 w-6 items-center justify-center rounded-full text-faint hover:bg-white/10 hover:text-ink">
                      <Icon name="close" size={10} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {loading && rows.length === 0 && hits.length === 0 ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-11" />
              <Skeleton className="h-11" />
              <Skeleton className="h-11" />
            </div>
          ) : hits.length === 0 && !searchingPeople ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <img src="/art/scenes/search.png" alt="" width={84} height={84} className="h-[84px] w-[84px] object-contain" />
              <p className="text-[13px] font-semibold">{typed ? `Nothing matches “${q.trim()}”` : "Nothing here yet"}</p>
              {typed && <p className="text-[12px] text-mute">Paste a Solana mint address to open any token</p>}
            </div>
          ) : (
            <>
              {hits.map((h, i) =>
                h.type === "mover"
                  ? i === movers[0]?.[1]
                    ? <div key="movers">{moverGrid}</div>
                    : null
                  : [
                      i === 0 || hits[i - 1]!.type !== h.type ? (
                        <div key={`head:${h.type}:${i}`} role="presentation" className="px-2 pb-1 pt-4">
                          <Head title={h.type === "page" && !typed ? "Jump to" : h.type === "strategy" && !typed ? "Top strategies" : GROUP[h.type]} onClear={h.type === "viewed" ? () => writeList(VIEWED_KEY, []) : undefined} />
                        </div>
                      ) : null,
                      <ResultRow key={h.key} h={h} i={i} on={i === cursor} logos={logos} onHover={() => i !== cursor && setCursor(i)} onOpen={() => open(i)} />,
                    ],
              )}
              {searchingPeople && (
                <div className="px-2 pt-3">
                  <Head title="People" />
                  <Skeleton className="mt-2 h-11" />
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-line px-4 py-2.5 text-[11px] text-faint">
          <span>
            <kbd className="rounded bg-white/[0.06] px-1">↑</kbd> <kbd className="rounded bg-white/[0.06] px-1">↓</kbd> move
          </span>
          <span>
            <kbd className="rounded bg-white/[0.06] px-1">Enter</kbd> open
          </span>
          <span>
            <kbd className="rounded bg-white/[0.06] px-1">Tab</kbd> kind
          </span>
          <span className="ml-auto hidden sm:inline">
            <kbd className="rounded bg-white/[0.06] px-1">/</kbd> or <kbd className="rounded bg-white/[0.06] px-1">⌘K</kbd> anywhere
          </span>
        </div>
      </div>
    </div>
  );
}

function Head({ title, onClear }: { title: string; onClear?: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[12px] font-semibold text-ink-2">{title}</span>
      {onClear && (
        <button type="button" onClick={onClear} className="text-[11px] text-faint hover:text-ink">
          Clear
        </button>
      )}
    </div>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-mute">{children}</span>;
}

function ResultRow({ h, i, on, logos, onHover, onOpen }: { h: Hit; i: number; on: boolean; logos: Record<string, string | null>; onHover: () => void; onOpen: () => void }) {
  let body: ReactNode = null;
  if (h.type === "market") {
    body = (
      <>
        <TokenAvatar src={h.row.image} name={h.row.symbol} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">
            {h.row.symbol} <span className="font-normal text-mute">{h.row.name}</span>
          </span>
          <span className="text-[12px] text-faint">{KIND_LABEL[h.row.kind]}</span>
        </span>
        <span className="num text-right text-[13px]">
          <span className="block">{h.row.marketCap != null ? `MC ${compactUsd(h.row.marketCap)}` : price(h.row.price)}</span>
          {h.row.change24h != null && (
            <Change value={h.row.change24h} className="block text-[11px]">
              {pct(h.row.change24h)} 24h
            </Change>
          )}
        </span>
      </>
    );
  } else if (h.type === "predict") {
    body = (
      <>
        <Lead>
          <VenueLogo venue={h.p.venue} size={18} round />
        </Lead>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{h.p.name}</span>
          <span className="block truncate text-[12px] text-faint">
            {h.p.eventTitle ? `${h.p.eventTitle} · ` : ""}
            {VENUE_LABEL[h.p.source]}
          </span>
        </span>
        <span className="num text-[13px] font-semibold">{h.p.yes == null ? "—" : `${Math.round(h.p.yes)}% yes`}</span>
      </>
    );
  } else if (h.type === "strategy") {
    body = (
      <>
        <InstrumentMark label={h.s.instrument.label} kind={h.s.instrument.kind} logos={logos} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{h.s.title}</span>
          <span className="block truncate text-[12px] text-faint">
            {h.s.instrument.label} · {h.s.sealed ? "sealed" : "open"} · {h.s.subscribers} copying
          </span>
        </span>
        <span className="text-right">
          <Change value={h.s.forward.returnPct} className="num block text-[13px] font-semibold">
            {returnPct(h.s.forward.returnPct)}
          </Change>
          <span className="block text-[11px] text-faint">live</span>
        </span>
      </>
    );
  } else if (h.type === "person") {
    body = (
      <>
        <PersonAvatar wallet={h.p.wallet!} avatar={h.p.avatar} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{personName(h.p, h.p.wallet)}</span>
          <span className="num block truncate text-[12px] text-faint">{h.p.handle ? `@${h.p.handle} · ` : ""}{h.p.wallet ? `${h.p.wallet.slice(0, 4)}…${h.p.wallet.slice(-4)}` : ""}</span>
        </span>
        <span className="text-[11px] text-faint">Trader</span>
      </>
    );
  } else if (h.type === "viewed") {
    body = (
      <>
        {h.v.kind === "person" && h.v.wallet ? (
          <PersonAvatar wallet={h.v.wallet} size={36} />
        ) : h.v.kind === "market" ? (
          <TokenAvatar src={h.v.image} name={h.v.title} size={36} />
        ) : (
          <Lead>
            <Icon name={h.v.kind === "strategy" ? "layers" : h.v.kind === "predict" ? "target" : h.v.kind === "mint" ? "link" : "history"} size={15} />
          </Lead>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{h.v.title}</span>
          <span className="block truncate text-[12px] text-faint">{h.v.sub}</span>
        </span>
        <Icon name="history" size={13} className="text-faint" />
      </>
    );
  } else if (h.type === "page") {
    body = (
      <>
        <Lead>
          <Icon name={h.icon} size={15} />
        </Lead>
        <span className="flex-1 text-[14px] font-medium">{h.label}</span>
        <span className="text-[11px] text-faint">Page</span>
      </>
    );
  } else if (h.type === "mint") {
    body = (
      <>
        <Lead>
          <Icon name="link" size={15} />
        </Lead>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium">Open this mint in the terminal</span>
          <span className="num block truncate text-[12px] text-faint">{h.mint}</span>
        </span>
      </>
    );
  }
  return (
    <button
      id={`search-${i}`}
      data-index={i}
      role="option"
      aria-selected={on}
      type="button"
      onMouseMove={onHover}
      onClick={onOpen}
      className={cx("flex min-h-[52px] w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors", i < 12 && "rise-in", on ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
      style={{ ["--i" as string]: i }}
    >
      {body}
    </button>
  );
}
