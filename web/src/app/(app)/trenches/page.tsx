"use client";
/**
 * Trenches: three live columns of memes from the server's GeckoTerminal routes. New pairs (`/memes/feed?kind=new`);
 * still on the pump curve (pools whose DEX is pump-fun in either feed, largest first, so the ones nearest graduation
 * lead); and trending (`kind=trending`, mostly graduated pumpswap and Raydium pools). Only fields the feed returns:
 * each card's change, volume, buys and sells are GeckoTerminal's own for the chosen window, and its glyph is the pool's
 * 5-minute closes from `/memes/sparklines`.
 */
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { MemeSpark, QuickBuyBox, TimeframeChips, tfLabel } from "@/components/MarketBits";
import { SolGlyph } from "@/components/Shell";
import { Age, Badge, CopyButton, Empty, Failure, Skeleton, Star, TokenAvatar, cx, useFlash } from "@/components/ui";
import { age, compactNumber, compactUsd, pct, shortAddress } from "@/lib/format";
import { TIMEFRAMES, closesFromWindows, marketHref, type Timeframe } from "@/lib/markets";
import { usePref } from "@/lib/prefs";
import { activeAmount, useQuickBuy } from "@/lib/quickBuy";
import type { MemePool } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { useFavourites, useMemeFeedPaged, useMemeSparks } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";
import { THEME } from "@/lib/theme";
import { describe } from "@/lib/errors";

function safetyTone(p: MemePool) {
  if (p.safety.score == null) return "mute" as const;
  return p.safety.score >= 70 ? ("up" as const) : p.safety.score >= 40 ? ("warn" as const) : ("down" as const);
}

type CardProps = {
  p: MemePool;
  tf: Timeframe;
  amount: string | null;
  spark: number[] | undefined;
  sparkPending: boolean;
  sparkWindow: "h1" | "h6" | "h24";
  starred: boolean;
  onStar: (p: MemePool) => void;
  /** Arrived since the column first drew: it rises in with a white wash. */
  isNew?: boolean;
};

const PoolCard = memo(
  function PoolCard({ p, tf, amount, spark, sparkPending, sparkWindow, starred, onStar, isNew }: CardProps) {
    const mc = p.marketCapUsd ?? p.fdvUsd ?? null;
    const w = p.windows?.[tf];
    const change = w?.changePct ?? (tf === "h24" ? (p.change24hPct ?? null) : null);
    const volume = w?.volumeUsd ?? (tf === "h24" ? (p.volume24hUsd ?? null) : null);
    const flash = useFlash(mc);
    return (
      <div
        className={cx(
          // Off-screen cards skip layout and paint (content-visibility), so a column of a few hundred pools scrolls as one of twenty.
          "cv-card relative flex gap-3 border-b border-line px-3 py-2.5 transition-colors hover:bg-hover",
          isNew ? "flash-new" : flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : null,
        )}
      >
        <Link
          href={marketHref("memes", p.mint)}
          aria-label={`Open ${p.symbol} ${p.name}`}
          className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lavender"
        />
        <div className="flex shrink-0 flex-col items-center gap-1">
          <TokenAvatar src={p.imageUrl} name={p.symbol} size={60} ring={p.dex === "pump-fun" ? `${THEME.up}55` : `${THEME.second}55`} />
          <span className="num text-[10px] text-faint">{shortAddress(p.mint, 4)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold">{p.symbol}</span>
            <span className="min-w-0 truncate text-[12px] text-mute">{p.name}</span>
            <CopyButton value={p.mint} label="Copy mint" className="relative z-10 shrink-0" />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
            <Age at={p.createdAt} className="text-up" />
            <Star on={starred} onToggle={() => onStar(p)} label={p.symbol} className="-my-1" />
            {p.dex && <span className="text-mute">{p.dex}</span>}
            <a href={`https://solscan.io/token/${p.mint}`} target="_blank" rel="noreferrer" className="hit relative z-10 text-mute hover:text-ink" aria-label={`${p.symbol} on Solscan`} title="Solscan">
              <Icon name="link" size={11} />
            </a>
            <a href={`https://www.geckoterminal.com/solana/pools/${p.pool}`} target="_blank" rel="noreferrer" className="hit relative z-10 text-mute hover:text-ink" aria-label={`${p.symbol} on GeckoTerminal`} title="GeckoTerminal pool">
              <Icon name="globe" size={11} />
            </a>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <Badge tone={safetyTone(p)}>
              <Icon name="lock" size={9} /> {p.safety.badge}
              {p.safety.score != null ? ` ${p.safety.score}` : ""}
            </Badge>
            {change != null && (
              <Badge tone={change > 0 ? "up" : change < 0 ? "down" : "mute"}>
                {pct(change, 1)} {tfLabel(tf)}
              </Badge>
            )}
            <span className="num inline-flex items-center gap-1 text-[11px]" title={`Buys / sells in ${tfLabel(tf)}, GeckoTerminal`}>
              <span className="text-faint">TX</span>
              <span className="text-up">{compactNumber(w?.buys ?? null)}</span>
              <span className="text-faint">/</span>
              <span className="text-down">{compactNumber(w?.sells ?? null)}</span>
            </span>
          </div>
          <div className="mt-1.5 hidden h-[22px] overflow-hidden xl:block">
            <MemeSpark closes={spark} pending={sparkPending} window={sparkWindow} width={180} height={22} fallback={spark ? null : closesFromWindows(p.priceUsd, p.windows, sparkWindow)} />
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-between text-right">
          <div className="num text-[12px] leading-[1.35]">
            <div>
              <span className="text-faint">MC </span>
              <span className="font-semibold text-ink">{compactUsd(mc)}</span>
            </div>
            <div>
              <span className="text-faint">V </span>
              {volume == null ? <span className="text-faint">—</span> : compactUsd(volume)}
            </div>
            <div>
              <span className="text-faint">L </span>
              {compactUsd(p.liquidityUsd)}
            </div>
          </div>
          <Link
            href={`${marketHref("memes", p.mint)}${amount ? `?buy=${encodeURIComponent(amount)}` : ""}`}
            title={`Open the Buy ticket with ${amount ?? "no"} SOL filled in`}
            aria-label={`Buy ${p.symbol} with ${amount ?? "no"} SOL`}
            className="press relative z-10 mt-1 inline-flex h-6 items-center gap-1 rounded-full bg-up px-2 text-[11px] font-semibold text-black transition-[filter] hover:brightness-110 max-sm:h-11 max-sm:px-3.5 max-sm:text-[13px]"
          >
            <Icon name="bolt" size={10} /> Buy {amount ?? "0"} <SolGlyph size={8} />
          </Link>
        </div>
      </div>
    );
  },
  (a, b) =>
    a.p.pool === b.p.pool &&
    a.p.priceUsd === b.p.priceUsd &&
    a.p.marketCapUsd === b.p.marketCapUsd &&
    a.p.liquidityUsd === b.p.liquidityUsd &&
    JSON.stringify(a.p.windows ?? null) === JSON.stringify(b.p.windows ?? null) &&
    a.p.safety.score === b.p.safety.score &&
    a.p.safety.badge === b.p.safety.badge &&
    a.tf === b.tf &&
    a.amount === b.amount &&
    a.starred === b.starred &&
    a.isNew === b.isNew &&
    a.sparkPending === b.sparkPending &&
    a.sparkWindow === b.sparkWindow &&
    (a.spark ?? []).join() === (b.spark ?? []).join(),
);

type More = {
  onEnd: () => void;
  loadingMore: boolean;
  error: unknown;
  reload: () => void;
  done: boolean;
};

/**
 * The column's end: asks for the next page as it scrolls into view (an IntersectionObserver on the column's own
 * scroller), and says honestly what is happening there: loading, refused (in the source's words, retried on its own),
 * or the end of the feed.
 */
function FeedEnd({ more, count }: { more: More; count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { onEnd } = more;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onEnd(), { root: el.closest(".scroll"), rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [onEnd]);
  return (
    <div ref={ref} className="px-3 py-3">
      {more.loadingMore ? (
        <div className="flex gap-3" aria-label="Loading more pools">
          <Skeleton className="h-[60px] w-[60px]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ) : more.error ? (
        <p className="flex items-center justify-center gap-2 text-center text-[11px] text-mute">
          <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
          <span className="min-w-0">{describe(more.error).detail} · retrying</span>
          <button type="button" onClick={more.reload} className="shrink-0 text-ink hover:underline">
            Retry
          </button>
        </p>
      ) : (
        <p className="num text-center text-[11px] text-faint">{more.done ? `End of the feed · ${count} pools` : `${count} pools`}</p>
      )}
    </div>
  );
}

function Column({
  title,
  icon,
  hint,
  pools,
  loading,
  error,
  reload,
  stale,
  empty,
  card,
  more,
}: {
  title: string;
  icon: IconName;
  hint: string;
  pools: MemePool[];
  loading: boolean;
  error: unknown;
  reload: () => void;
  stale?: boolean;
  empty: string;
  card: (p: MemePool) => React.ReactNode;
  more: More;
}) {
  return (
    <section aria-label={title} className="flex min-h-[420px] w-full min-w-0 flex-col rounded-panel bg-panel lg:min-h-0">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
        <Icon name={icon} size={14} className="text-mute" />
        <h2 className="text-[13px] font-semibold" title={hint}>
          {title}
        </h2>
        <span className="num text-[11px] text-faint">{pools.length}</span>
        {error && pools.length > 0 ? (
          <button type="button" onClick={reload} className="ml-auto text-[11px] text-warn hover:underline" title="The last refresh failed; showing the previous list">
            Stale · retry
          </button>
        ) : stale ? (
          <span className="ml-auto text-[11px] text-warn" title="GeckoTerminal refused the last read; this is the last list it returned">
            Stale
          </span>
        ) : null}
      </header>
      <div className="scroll min-h-0 flex-1 overflow-y-auto">
        {error && pools.length === 0 ? (
          <Failure error={error} onRetry={reload} />
        ) : loading && pools.length === 0 ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-3 border-b border-line p-3">
              <Skeleton className="h-[60px] w-[60px]" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-40" />
              </div>
            </div>
          ))
        ) : pools.length === 0 && !more.loadingMore ? (
          <Empty icon={icon} art="cat-memes" title={empty} />
        ) : (
          <>
            {pools.map(card)}
            <FeedEnd more={more} count={pools.length} />
          </>
        )}
      </div>
    </section>
  );
}

export default function TrenchesPage() {
  const fresh = useMemeFeedPaged("new");
  const trending = useMemeFeedPaged("trending");
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const [tf, setTf] = usePref<Timeframe>("trenches:tf", "m5", TIMEFRAMES.map((t) => t.value));
  const [mobile, setMobile] = useState<0 | 1 | 2>(0);
  const fav = useFavourites();
  const now = useNow();

  const curve = useMemo(() => {
    const seen = new Set<string>();
    return [...fresh.pools, ...trending.pools]
      .filter((p) => p.dex === "pump-fun" && (seen.has(p.pool) ? false : (seen.add(p.pool), true)))
      .sort((a, b) => (b.marketCapUsd ?? b.fdvUsd ?? 0) - (a.marketCapUsd ?? a.fdvUsd ?? 0));
  }, [fresh.pools, trending.pools]);

  const allPools = useMemo(() => [...fresh.pools, ...trending.pools].map((p) => p.pool), [fresh.pools, trending.pools]);
  const sparks = useMemeSparks(allPools, tf);
  // Pools seen since the page first drew; one that appears after that is new and washes in. Derived from the previous
  // render's lists (React's pattern for it), so nothing waits for an effect.
  const poolKey = allPools.join(",");
  const [seen, setSeen] = useState<{ key: string; known: Set<string>; fresh: Set<string> }>({ key: "", known: new Set(), fresh: new Set() });
  // Both feeds must have answered once, or the second feed's whole first page would read as new.
  const bothRead = !!fresh.data && !!trending.data;
  if (bothRead && poolKey && seen.key !== poolKey) {
    const arrived = seen.known.size ? new Set(allPools.filter((p) => !seen.known.has(p))) : new Set<string>();
    setSeen({ key: poolKey, known: new Set([...seen.known, ...allPools]), fresh: arrived });
  }
  const toggle = fav.toggle;
  const onStar = useCallback((p: MemePool) => void toggle({ kind: "memes", market: p.mint, venue: "jupiter", name: p.symbol }), [toggle]);
  const card = (p: MemePool) => (
    <PoolCard
      key={p.pool}
      p={p}
      tf={tf}
      amount={amount}
      spark={sparks.get(p.pool)?.closes}
      sparkPending={sparks.isPending(p.pool)}
      sparkWindow={sparks.window}
      starred={fav.has("memes", p.mint)}
      onStar={onStar}
      isNew={seen.fresh.has(p.pool)}
    />
  );

  const freshMore = useMemo<More>(
    () => ({ onEnd: fresh.loadMore, loadingMore: fresh.loadingMore, error: fresh.moreError, reload: fresh.reloadMore, done: fresh.done }),
    [fresh.loadMore, fresh.loadingMore, fresh.moreError, fresh.reloadMore, fresh.done],
  );
  const trendingMore = useMemo<More>(
    () => ({ onEnd: trending.loadMore, loadingMore: trending.loadingMore, error: trending.moreError, reload: trending.reloadMore, done: trending.done }),
    [trending.loadMore, trending.loadingMore, trending.moreError, trending.reloadMore, trending.done],
  );
  // The curve column is drawn from both feeds, so its end asks both for their next page.
  const curveMore = useMemo<More>(
    () => ({
      onEnd: () => {
        fresh.loadMore();
        trending.loadMore();
      },
      loadingMore: fresh.loadingMore || trending.loadingMore,
      error: fresh.moreError ?? trending.moreError,
      reload: () => {
        fresh.reloadMore();
        trending.reloadMore();
      },
      done: fresh.done && trending.done,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fresh.loadMore, trending.loadMore, fresh.loadingMore, trending.loadingMore, fresh.moreError, trending.moreError, fresh.reloadMore, trending.reloadMore, fresh.done, trending.done],
  );

  const cols = [
    { title: "New pairs", icon: "sparkle" as const, hint: "GeckoTerminal's newest Solana pools", pools: fresh.pools, s: fresh, stale: fresh.data?.stale, more: freshMore, empty: "No new pools right now" },
    {
      title: "On the pump curve",
      icon: "flame" as const,
      hint: "Pools still on Pump.fun's bonding curve, in either feed, largest first",
      pools: curve,
      s: {
        loading: fresh.loading || trending.loading,
        error: fresh.error ?? trending.error,
        reload: () => {
          fresh.reload();
          trending.reload();
        },
      },
      stale: fresh.data?.stale || trending.data?.stale,
      more: curveMore,
      empty: "No pump-curve pools right now",
    },
    { title: "Trending", icon: "pulse" as const, hint: "GeckoTerminal's trending Solana pools, in its order", pools: trending.pools, s: trending, stale: trending.data?.stale, more: trendingMore, empty: "Nothing trending in the feed" },
  ];

  return (
    <div className="flex flex-col px-3 py-3 lg:h-[calc(100dvh-52px-34px)] lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[18px] font-semibold">Trenches</h1>
        <span className="flex items-center gap-1.5 text-[11px] text-faint">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-up" /> Live
          {fresh.data?.observedAt && <> · {age(fresh.data.observedAt, now || undefined)} ago</>}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <TimeframeChips value={tf} onChange={setTf} />
          <QuickBuyBox />
        </div>
      </div>
      <div role="tablist" aria-label="Columns" className="mb-2 flex gap-1 lg:hidden">
        {cols.map((c, i) => (
          <button
            key={c.title}
            type="button"
            role="tab"
            aria-selected={mobile === i}
            onClick={() => setMobile(i as 0 | 1 | 2)}
            className={cx("h-11 flex-1 truncate rounded-lg px-1 text-[12px] font-medium", mobile === i ? "bg-select text-ink" : "bg-white/[0.04] text-mute")}
          >
            {c.title} <span className="num text-faint">{c.pools.length}</span>
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-3">
        {cols.map((c, i) => (
          <div key={c.title} className={cx("min-h-0 lg:flex", mobile === i ? "flex" : "hidden")}>
            <Column title={c.title} icon={c.icon} hint={c.hint} pools={c.pools} loading={c.s.loading} error={c.s.error} reload={c.s.reload} stale={c.stale} empty={c.empty} card={card} more={c.more} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-faint" title="Charts fill in a few pools a minute.">
        Data via GeckoTerminal
      </p>
    </div>
  );
}
