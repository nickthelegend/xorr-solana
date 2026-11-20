"use client";
/**
 * Discover: every market XORR lists in one dense table. Perps majors from `/perps/markets`, tokenized stocks from
 * `/market/xstocks`, memes from GeckoTerminal through `/memes/feed`.
 *
 * The timeframe (5m, 1h, 6h, 24h) switches every figure that has one: a meme's change, volume, buys and sells are
 * GeckoTerminal's own per window; an xStock's or perp's change is measured from the series the chart routes serve
 * (`/market/windows`), with the span it was measured over. A window a source has no figure for shows a dash.
 * Sparklines: `/memes/sparklines` (GeckoTerminal 5-minute closes) for memes, `/market/sparklines` for the rest.
 */
import Link from "next/link";
import { memo, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { MemeSpark, QuickBuyBox, TimeframeChips, Txns, spanNote, tfLabel } from "@/components/MarketBits";
import { SolGlyph } from "@/components/Shell";
import { VirtualRows } from "@/components/VirtualRows";
import { Age, Badge, Change, CopyButton, Empty, Failure, InfoTip, Skeleton, Sparkline, Star, Tabs, Ticker, TokenAvatar, cx, useFlash } from "@/components/ui";
import { age, compactNumber, compactUsd, pct, price } from "@/lib/format";
import {
  TIMEFRAMES,
  closesFromWindows,
  majors,
  marketHref,
  memeRow,
  sortRows,
  stockRow,
  windowStats,
  type Kind,
  type MarketRow,
  type Sort,
  type Timeframe,
  type WindowStats,
} from "@/lib/markets";
import { useMedia, usePref } from "@/lib/prefs";
import { activeAmount, useQuickBuy } from "@/lib/quickBuy";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { useFavourites, useMarketWindows, useMemeFeed, useMemeSparks, usePerps, useXStocks } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";
import { THEME } from "@/lib/theme";
import { VenueStack } from "@/components/VenueLogo";

type Scope = "all" | Kind | "starred";
const AGES = [
  { value: "any", label: "Any age", ms: 0 },
  { value: "5m", label: "5m", ms: 300_000 },
  { value: "30m", label: "30m", ms: 1_800_000 },
  { value: "1h", label: "1h", ms: 3_600_000 },
  { value: "6h", label: "6h", ms: 21_600_000 },
] as const;
type AgeWin = (typeof AGES)[number]["value"];

const KIND_BADGE: Record<Kind, { label: string; color: string; title: string }> = {
  memes: { label: "M", color: "#f0be55", title: "Meme" },
  stocks: { label: "S", color: THEME.second, title: "xStock" },
  perps: { label: "P", color: THEME.ink, title: "Perp" },
};

const COLS = "grid-cols-[minmax(220px,2.2fr)_118px_minmax(96px,1fr)_minmax(80px,0.8fr)_minmax(80px,0.8fr)_minmax(84px,0.85fr)_minmax(156px,1.35fr)_88px]";
const ROW_H = 66;

type RowProps = {
  /** The row's place in the list: the first screenful rises in, staggered. */
  index?: number;
  r: MarketRow;
  stats: WindowStats;
  tf: Timeframe;
  spark: number[] | undefined;
  sparkPending: boolean;
  sparkWindow: "h1" | "h6" | "h24";
  amount: string | null;
  starred: boolean;
  onStar: (r: MarketRow) => void;
};

function PairInfo({ r, starred, onStar }: Pick<RowProps, "r" | "starred" | "onStar">) {
  const b = KIND_BADGE[r.kind];
  return (
    <div className="flex min-w-0 items-center gap-3">
      <TokenAvatar
        src={r.image}
        name={r.symbol}
        size={46}
        ring={r.kind === "memes" ? "#6b5a2a" : "#2a2a2a"}
        badge={
          <span style={{ color: b.color }} className="font-bold" title={b.title}>
            {b.label}
          </span>
        }
      />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="max-w-[120px] shrink-0 truncate text-[14px] font-semibold" title={r.symbol}>{r.symbol}</span>
          <span className="hidden min-w-0 truncate text-[13px] text-mute xl:inline">{r.name}</span>
          {r.kind === "memes" && <CopyButton value={r.market} label="Copy mint address" className="relative z-10 shrink-0" />}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[12px]">
          {r.createdAt ? (
            <Age at={r.createdAt} className="text-up" title={`Pool created ${new Date(r.createdAt).toUTCString()}`} />
          ) : (
            <span className="text-mute">{r.kind === "stocks" ? "xStock" : "Perp"}</span>
          )}
          <Star on={starred} onToggle={() => onStar(r)} label={r.symbol} className="-my-1" />
          {r.kind === "memes" && (
            <>
              <a href={`https://solscan.io/token/${r.market}`} target="_blank" rel="noreferrer" className="hit relative z-10 text-mute hover:text-ink" aria-label={`${r.symbol} on Solscan`} title="Solscan">
                <Icon name="link" size={12} />
              </a>
              <a href={`https://www.geckoterminal.com/solana/pools/${r.pool}`} target="_blank" rel="noreferrer" className="hit relative z-10 text-mute hover:text-ink" aria-label={`${r.symbol} pool on GeckoTerminal`} title="GeckoTerminal pool">
                <Icon name="globe" size={12} />
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoGrid({ r, stats }: { r: MarketRow; stats: WindowStats }) {
  const items =
    r.kind === "memes"
      ? [
          r.info[0]!,
          {
            label: "Makers",
            value: stats.buyers == null && stats.sellers == null ? "—" : `${compactNumber(stats.buyers)} / ${compactNumber(stats.sellers)}`,
            tone: undefined,
          },
          ...(r.info[1] ? [r.info[1]] : []),
        ]
      : r.info.slice(0, 3);
  return (
    <div className="grid grid-cols-1 gap-y-0.5 text-[11px] leading-tight">
      {items.map((i) => (
        <span key={i.label} className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          <span className="text-faint">{i.label}</span>
          {i.label === "Venues" && r.venues?.length ? (
            // The venues listing it, as their real logos (2026-11-19).
            <VenueStack venues={r.venues} size={14} max={4} />
          ) : (
            <span
              className={cx(
                "num truncate capitalize",
                i.tone === "up" ? "text-up" : i.tone === "down" ? "text-down" : i.tone === "warn" ? "text-warn" : "text-ink-2",
              )}
            >
              {i.value}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function BuyButton({ r, amount }: { r: MarketRow; amount: string | null }) {
  const href = `${marketHref(r.kind, r.market)}${r.kind === "memes" && amount ? `?buy=${encodeURIComponent(amount)}` : ""}`;
  return (
    <Link
      href={href}
      title={r.kind === "memes" ? `Open the Buy ticket with ${amount ?? "no"} SOL filled in` : "Open the Buy ticket"}
      aria-label={r.kind === "memes" ? `Buy ${r.symbol} with ${amount ?? "no"} SOL` : `Buy ${r.symbol}`}
      className="press relative z-10 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full bg-up px-2.5 text-[12px] font-semibold text-black transition-[filter] hover:brightness-110 max-sm:h-11 max-sm:px-4 max-sm:text-[13px]"
    >
      {r.kind === "memes" ? (
        <>
          <Icon name="bolt" size={11} /> Buy {amount ?? "0"} <SolGlyph size={9} />
        </>
      ) : (
        "Buy"
      )}
    </Link>
  );
}

function Glyph({ r, spark, sparkPending, sparkWindow, width = 110, height = 36 }: Pick<RowProps, "r" | "spark" | "sparkPending" | "sparkWindow"> & { width?: number; height?: number }) {
  if (r.kind === "memes")
    return (
      <MemeSpark
        closes={spark}
        pending={sparkPending}
        window={sparkWindow}
        width={width}
        height={height}
        fallback={spark ? null : closesFromWindows(r.price, r.windows, sparkWindow)}
      />
    );
  return (
    <Sparkline
      points={spark}
      width={width}
      height={height}
      empty={spark === undefined ? <span className="skeleton block h-[2px] w-16" /> : "No history"}
      title={r.kind === "stocks" ? "24h of XORR-recorded Jupiter prices" : "24h spot reference, CoinGecko"}
    />
  );
}

function ChangeLine({ stats, tf, className }: { stats: WindowStats; tf: Timeframe; className?: string }) {
  return (
    <Change value={stats.change} className={className}>
      {stats.change == null ? (
        <span className="text-faint" title={`The source has no ${tfLabel(tf)} change for this market`}>
          {"—"} {tfLabel(tf)}
        </span>
      ) : (
        <span title={spanNote(stats.changeSpanMs, tf)}>{pct(stats.change)}</span>
      )}
    </Change>
  );
}

const Row = memo(
  function Row(p: RowProps) {
    const { r, stats, tf, amount } = p;
    const flash = useFlash(r.marketCap ?? r.price);
    return (
      <div
        role="row"
        className={cx(
          "group relative grid items-center gap-3 border-b border-line px-4 transition-colors hover:bg-hover",
          COLS,
          flash === "up" && "flash-up",
          flash === "down" && "flash-down",
          (p.index ?? 99) < 14 && "rise-in",
        )}
        style={{ height: ROW_H, ["--i" as string]: p.index ?? 0 }}
      >
        <Link
          href={marketHref(r.kind, r.market)}
          aria-label={`Open ${r.symbol} ${r.name}`}
          className="absolute inset-0 rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lavender"
        />
        <PairInfo r={r} starred={p.starred} onStar={p.onStar} />
        <div className="flex items-center">
          <Glyph {...p} />
        </div>
        <div className="num min-w-0">
          <div className="truncate text-[13px] font-medium">
            {r.marketCap != null ? <Ticker value={r.marketCap} format={compactUsd} /> : <Ticker value={r.price} format={price} />}
          </div>
          <ChangeLine stats={stats} tf={tf} className="text-[12px]" />
        </div>
        <div className="num text-[13px]">{compactUsd(r.liquidity)}</div>
        <div className="num text-[13px]" title={stats.volume == null ? `No ${tfLabel(tf)} volume from the source` : undefined}>
          {stats.volume == null ? <span className="text-faint">{"—"}</span> : compactUsd(stats.volume)}
        </div>
        <Txns buys={stats.buys} sells={stats.sells} />
        <InfoGrid r={r} stats={stats} />
        <div className="flex justify-end">
          <BuyButton r={r} amount={amount} />
        </div>
      </div>
    );
  },
  (a, b) =>
    a.r.rev === b.r.rev &&
    a.r.market === b.r.market &&
    a.tf === b.tf &&
    a.amount === b.amount &&
    a.starred === b.starred &&
    a.sparkPending === b.sparkPending &&
    a.sparkWindow === b.sparkWindow &&
    a.stats.change === b.stats.change &&
    a.stats.changeSpanMs === b.stats.changeSpanMs &&
    (a.spark ?? []).join() === (b.spark ?? []).join(),
);

/** Below 1024px the table becomes cards, so nothing scrolls sideways. */
const Card = memo(function Card(p: RowProps) {
  const { r, stats, tf, amount } = p;
  return (
    <div className={cx("relative border-b border-line px-3 py-3 hover:bg-hover", (p.index ?? 99) < 10 && "rise-in")} style={{ ["--i" as string]: p.index ?? 0 }}>
      <Link href={marketHref(r.kind, r.market)} aria-label={`Open ${r.symbol}`} className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lavender" />
      <div className="flex items-center justify-between gap-3">
        <PairInfo r={r} starred={p.starred} onStar={p.onStar} />
        <BuyButton r={r} amount={amount} />
      </div>
      <div className="mt-2 grid grid-cols-[1.15fr_0.85fr_0.95fr_1.25fr] gap-2 text-[12px]">
        <div className="min-w-0">
          <div className="text-faint">{r.marketCap != null ? "MC" : "Price"}</div>
          <div className="num truncate">{r.marketCap != null ? compactUsd(r.marketCap) : price(r.price)}</div>
          <ChangeLine stats={stats} tf={tf} className="text-[11px]" />
        </div>
        <div>
          <div className="text-faint">Liq</div>
          <div className="num">{compactUsd(r.liquidity)}</div>
        </div>
        <div>
          <div className="text-faint">Vol {tfLabel(tf)}</div>
          <div className="num">{stats.volume == null ? "—" : compactUsd(stats.volume)}</div>
        </div>
        <div>
          <div className="text-faint">TXNS</div>
          <Txns buys={stats.buys} sells={stats.sells} />
        </div>
      </div>
      <div className="mt-2">
        <Glyph {...p} width={320} height={28} />
      </div>
    </div>
  );
});

export default function Discover() {
  const [sort, setSort] = usePref<Sort>("discover:sort", "top", ["top", "trending", "new"]);
  const [scope, setScope] = usePref<Scope>("discover:scope", "all", ["all", "memes", "stocks", "perps", "starred"]);
  const [tf, setTf] = usePref<Timeframe>("discover:tf", "h24", TIMEFRAMES.map((t) => t.value));
  const [ageWin, setAgeWin] = useState<AgeWin>("any");
  const [minLiq, setMinLiq] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const trending = useMemeFeed("trending");
  const fresh = useMemeFeed("new");
  const stocks = useXStocks();
  const perps = usePerps();
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const fav = useFavourites();
  const now = useNow();
  const desktop = useMedia("(min-width: 1024px)");

  const memePools = sort === "new" ? fresh.data?.pools : trending.data?.pools;
  const memeError = sort === "new" ? fresh.error : trending.error;
  const ageMs = AGES.find((x) => x.value === ageWin)!.ms;
  // Only the age filter needs the clock; rounding to the minute keeps the rows stable between ticks.
  const minute = sort === "new" && ageMs ? Math.floor(now / 60_000) : 0;

  const base = useMemo(() => {
    const memes = (memePools ?? []).map(memeRow).filter((r) => {
      if (sort !== "new" || !ageMs) return true;
      return r.createdAt != null && minute * 60_000 - Date.parse(r.createdAt) <= ageMs;
    });
    if (sort === "new") return memes;
    return [
      ...majors(perps.data?.rows ?? []),
      ...(stocks.data?.rows ?? []).map(stockRow),
      ...memes,
    ];
  }, [memePools, perps.data, stocks.data, sort, ageMs, minute]);

  const seriesKeys = useMemo(() => base.filter((r) => r.sparkKey).map((r) => r.sparkKey!), [base]);
  const windows = useMarketWindows(seriesKeys);
  const marketWin = windows.data?.windows;

  const rows = useMemo(() => {
    const scoped = base.filter(
      (r) =>
        (sort === "new" || scope === "all" || (scope === "starred" ? fav.has(r.kind, r.market) : r.kind === scope)) &&
        (minLiq === 0 || (r.liquidity ?? 0) >= minLiq),
    );
    return sortRows(scoped, sort, tf, marketWin);
    // fav.has changes identity with the watchlist; the list re-sorts only then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, sort, scope, minLiq, tf, marketWin, scope === "starred" ? fav : null]);

  const memePoolKeys = useMemo(() => rows.filter((r) => r.pool).map((r) => r.pool!), [rows]);
  const sparks = useMemeSparks(memePoolKeys, tf);
  const legacySymbols = useMemo(() => rows.filter((r) => r.sparkKey).map((r) => r.sparkKey!).slice(0, 24), [rows]);
  const legacy = useApi(legacySymbols.length ? `spark:${legacySymbols.join(",")}` : null, () => xorr.sparklines(legacySymbols), {
    staleMs: 300_000,
    refreshMs: 300_000,
  });

  const onStar = fav.toggle;
  const star = useMemo(
    () => (r: MarketRow) =>
      void onStar({ kind: r.kind, market: r.market, venue: r.kind === "memes" ? "jupiter" : r.kind === "stocks" ? "jupiter" : "auto", name: r.symbol }),
    [onStar],
  );

  const props = (r: MarketRow): RowProps => ({
    r,
    stats: windowStats(r, tf, marketWin),
    tf,
    spark: r.kind === "memes" ? sparks.get(r.pool)?.closes : r.sparkKey ? (legacy.data?.[r.sparkKey] ?? (legacy.data ? [] : undefined)) : undefined,
    sparkPending: r.kind === "memes" && sparks.isPending(r.pool),
    sparkWindow: sparks.window,
    amount,
    starred: fav.has(r.kind, r.market),
    onStar: star,
  });

  const loading = rows.length === 0 && (trending.loading || fresh.loading || stocks.loading || perps.loading);
  const sourceErrors = [
    memeError ? { name: "Memes (GeckoTerminal)", e: memeError } : null,
    sort !== "new" && stocks.error ? { name: "xStocks", e: stocks.error } : null,
    sort !== "new" && perps.error ? { name: "Perps", e: perps.error } : null,
    sparks.error ? { name: "Sparklines", e: sparks.error } : null,
  ].filter(Boolean) as { name: string; e: unknown }[];
  const observed = (sort === "new" ? fresh.data : trending.data)?.observedAt;
  const queued = memePoolKeys.filter((p) => sparks.isPending(p)).length;
  const filtered = minLiq > 0 || (sort === "new" && ageWin !== "any");

  return (
    <div className="mx-auto w-full max-w-[1560px] px-3 py-4 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          value={sort}
          onChange={setSort}
          items={[
            { value: "top", label: "Top" },
            { value: "trending", label: "Trending" },
            { value: "new", label: "New pairs" },
          ]}
        />
        {sort !== "new" && (
          <Tabs
            kind="pill"
            className="ml-1"
            value={scope}
            onChange={setScope}
            items={[
              { value: "all", label: "All" },
              { value: "memes", label: "Memes" },
              { value: "stocks", label: "xStocks" },
              { value: "perps", label: "Perps" },
              {
                value: "starred",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="star" size={11} /> Starred
                  </span>
                ),
              },
            ]}
          />
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <TimeframeChips value={tf} onChange={setTf} />
          <div className="relative">
            <button
              type="button"
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((o) => !o)}
              className={cx(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors max-sm:h-11 max-sm:rounded-lg",
                filtered ? "bg-select text-ink" : "bg-white/[0.06] text-ink hover:bg-white/10",
              )}
            >
              <Icon name="filter" size={13} /> Filter
            </button>
            {filterOpen && (
              <div
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-[260px] rounded-lg border border-line-strong bg-[#141414] p-3 shadow-2xl"
                onKeyDown={(e) => e.key === "Escape" && setFilterOpen(false)}
              >
                <div className="mb-2 flex items-center gap-1 text-[12px] font-semibold">
                  Minimum liquidity
                  <InfoTip label="About the liquidity filter" align="left">Perps have no pool liquidity, so a minimum hides them.</InfoTip>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[0, 10_000, 100_000, 1_000_000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={minLiq === v}
                      onClick={() => setMinLiq(v)}
                      className={cx("h-8 rounded-md text-[12px]", minLiq === v ? "bg-select text-ink" : "bg-white/[0.05] text-ink-2 hover:bg-white/10")}
                    >
                      {v === 0 ? "Any" : compactUsd(v)}
                    </button>
                  ))}
                </div>
                {sort === "new" && (
                  <>
                    <div className="mb-2 mt-3 text-[12px] font-semibold">Launched within</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {AGES.map((a) => (
                        <button
                          key={a.value}
                          type="button"
                          aria-pressed={ageWin === a.value}
                          onClick={() => setAgeWin(a.value)}
                          className={cx("h-8 rounded-md text-[12px]", ageWin === a.value ? "bg-select text-ink" : "bg-white/[0.05] text-ink-2 hover:bg-white/10")}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="mt-3 flex justify-between">
                  <button
                    type="button"
                    className="text-[12px] text-mute hover:text-ink"
                    onClick={() => {
                      setMinLiq(0);
                      setAgeWin("any");
                    }}
                  >
                    Clear
                  </button>
                  <button type="button" className="text-[12px] font-medium text-ink hover:underline" onClick={() => setFilterOpen(false)}>
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
          <QuickBuyBox />
        </div>
      </div>

      {sourceErrors.length > 0 && rows.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {sourceErrors.map((s) => (
            <Failure key={s.name} error={s.e} compact className="text-[12px]" />
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-[6px] border border-line bg-panel" role="table" aria-label="Markets">
        <div role="row" className={cx("hidden h-10 items-center gap-3 border-b border-line px-4 text-[12px] text-mute lg:grid", COLS)}>
          <span role="columnheader">Pair info</span>
          <span role="columnheader" title={sparks.window === "h1" && tf === "m5" ? "The last hour of 5-minute closes" : undefined}>
            Chart
          </span>
          <span role="columnheader">Market cap · {tfLabel(tf)}</span>
          <span role="columnheader">Liquidity</span>
          <span role="columnheader">Volume {tfLabel(tf)}</span>
          <span role="columnheader">TXNS {tfLabel(tf)}</span>
          <span role="columnheader">Token info</span>
          <span role="columnheader" className="text-right">
            Action
          </span>
        </div>
        {loading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex h-[66px] items-center gap-3 border-b border-line px-4">
              <Skeleton className="h-11 w-11" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="hidden h-8 w-28 lg:block" />
              <Skeleton className="h-7 w-20" />
            </div>
          ))
        ) : rows.length === 0 ? (
          sourceErrors.length > 0 && !(memePools?.length || stocks.data || perps.data) ? (
            <Failure
              error={sourceErrors[0]!.e}
              onRetry={() => {
                trending.reload();
                fresh.reload();
                stocks.reload();
                perps.reload();
              }}
            />
          ) : scope === "starred" && sort !== "new" ? (
            <Empty icon="star" art="watchlist-empty" title="Nothing starred yet" action={{ label: "Show all markets", onClick: () => setScope("all") }} />
          ) : (
            <Empty
              icon="search"
              art={sort === "new" || scope === "memes" ? "cat-memes" : scope === "stocks" ? "cat-stocks" : scope === "perps" ? "cat-perps" : "search"}
              title={sort === "new" && ageWin !== "any" ? `No pools launched in the last ${ageWin}` : "No markets match"}
              detail={minLiq > 0 ? `Nothing above ${compactUsd(minLiq)} liquidity` : undefined}
              action={filtered ? { label: "Clear filters", onClick: () => (setMinLiq(0), setAgeWin("any")) } : undefined}
            />
          )
        ) : desktop ? (
          <VirtualRows
            items={rows}
            rowHeight={ROW_H}
            label="Markets"
            className="scroll max-h-[calc(100dvh-218px)] min-h-[320px] overflow-y-auto"
            render={(r, i) => <Row key={`${r.kind}:${r.pool ?? r.market}`} index={i} {...props(r)} />}
          />
        ) : (
          <div>
            {rows.map((r, i) => (
              <Card key={`${r.kind}:${r.pool ?? r.market}`} index={i} {...props(r)} />
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-up" /> Live
        </span>
        <span>{rows.length} markets</span>
        {observed && <span>Memes {age(observed, now || undefined)} ago via GeckoTerminal</span>}
        {queued > 0 && <span title="GeckoTerminal allows a few chart reads a minute; these draw from window changes until their 5-minute closes arrive.">{queued} charts loading</span>}
        <span>xStocks via Jupiter, perps via {perps.data ? new Set(perps.data.rows.flatMap((r) => r.venues)).size : "—"} venues</span>
        <Link href="/m/stocks" className="hit text-ink hover:underline">
          All xStocks
        </Link>
        <Link href="/m/perps" className="hit text-ink hover:underline">
          All perps
        </Link>
        {(trending.data?.stale || fresh.data?.stale) && <Badge tone="warn">Meme feed stale</Badge>}
        {fav.error ? <span className="text-down">Watchlist not saved</span> : null}
      </div>
    </div>
  );
}
