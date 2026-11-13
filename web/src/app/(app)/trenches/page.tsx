"use client";
/**
 * Trenches: three live columns of memes from the server's GeckoTerminal routes. New pairs (`/memes/feed?kind=new`);
 * still on the pump curve (pools whose DEX is pump-fun in either feed, largest first, so the ones nearest graduation
 * lead); and trending (`kind=trending`, mostly graduated pumpswap and Raydium pools). Only fields the feed returns.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { SolGlyph } from "@/components/Shell";
import { Badge, Change, CopyButton, Empty, Failure, Skeleton, TokenAvatar, cx } from "@/components/ui";
import { age, compactUsd, pct, shortAddress } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import { activeAmount, setQuickBuy, useQuickBuy } from "@/lib/quickBuy";
import type { MemePool } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useMemeFeed } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";

function safetyTone(p: MemePool) {
  if (p.safety.score == null) return "mute" as const;
  return p.safety.score >= 70 ? ("up" as const) : p.safety.score >= 40 ? ("warn" as const) : ("down" as const);
}

function PoolCard({ p, amount }: { p: MemePool; amount: string | null }) {
  const mc = p.marketCapUsd ?? p.fdvUsd ?? null;
  return (
    <div className="relative flex gap-3 border-b border-line px-3 py-3 transition-colors hover:bg-hover">
      <Link href={marketHref("memes", p.mint)} aria-label={`Open ${p.symbol}`} className="absolute inset-0" />
      <div className="flex flex-col items-center gap-1">
        <TokenAvatar src={p.imageUrl} name={p.symbol} size={64} ring={p.dex === "pump-fun" ? "#2bd87a55" : "#3d6bff55"} />
        <span className="num text-[10px] text-faint">{shortAddress(p.mint, 4)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[14px] font-semibold">{p.symbol}</span>
          <span className="truncate text-[12px] text-mute">{p.name}</span>
          <CopyButton value={p.mint} label="Copy mint" className="relative z-10" />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          <span className="num text-up">{age(p.createdAt)}</span>
          {p.dex && <span className="text-mute">{p.dex}</span>}
          <a href={`https://solscan.io/token/${p.mint}`} target="_blank" rel="noreferrer" className="relative z-10 text-mute hover:text-ink" aria-label="Solscan">
            <Icon name="link" size={11} />
          </a>
          <a href={`https://www.geckoterminal.com/solana/pools/${p.pool}`} target="_blank" rel="noreferrer" className="relative z-10 text-mute hover:text-ink" aria-label="GeckoTerminal">
            <Icon name="globe" size={11} />
          </a>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <Badge tone={safetyTone(p)}>
            <Icon name="lock" size={9} /> {p.safety.badge}
            {p.safety.score != null ? ` ${p.safety.score}` : ""}
          </Badge>
          {p.change24hPct != null && p.change24hPct !== 0 && (
            <Badge tone={p.change24hPct > 0 ? "up" : "down"}>{pct(p.change24hPct, 1)}</Badge>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between text-right">
        <div className="num text-[12px] leading-tight">
          <div>
            <span className="text-faint">MC </span>
            <span className="font-semibold text-lavender">{compactUsd(mc)}</span>
          </div>
          <div>
            <span className="text-faint">V </span>
            {compactUsd(p.volume24hUsd)}
          </div>
          <div>
            <span className="text-faint">L </span>
            {compactUsd(p.liquidityUsd)}
          </div>
        </div>
        <Link
          href={`${marketHref("memes", p.mint)}${amount ? `?buy=${encodeURIComponent(amount)}` : ""}`}
          className="relative z-10 mt-1 inline-flex h-6 items-center gap-1 rounded-full bg-blue px-2 text-[11px] font-semibold text-white hover:bg-blue-hover"
        >
          <Icon name="bolt" size={10} /> {amount ?? "0"} <SolGlyph size={8} />
        </Link>
      </div>
    </div>
  );
}

function Column({
  title,
  icon,
  pools,
  loading,
  error,
  reload,
  amount,
  empty,
}: {
  title: string;
  icon: IconName;
  pools: MemePool[];
  loading: boolean;
  error: unknown;
  reload: () => void;
  amount: string | null;
  empty: string;
}) {
  const q = useQuickBuy();
  return (
    <section className="flex min-h-[420px] w-full min-w-0 flex-col rounded-[6px] bg-panel lg:min-h-0">
      <header className="flex h-10 items-center gap-2 border-b border-line px-3">
        <Icon name={icon} size={14} className="text-mute" />
        <h2 className="text-[13px] font-semibold">{title}</h2>
        <span className="num text-[11px] text-faint">{pools.length}</span>
        <div className="ml-auto flex items-center gap-1 text-[11px]">
          {(["P1", "P2", "P3"] as const).map((p, i) => (
            <button key={p} type="button" onClick={() => setQuickBuy({ preset: i as 0 | 1 | 2 })} className={cx("rounded px-1 font-semibold", q.preset === i ? "text-peri" : "text-mute hover:text-ink")}>
              {p}
            </button>
          ))}
        </div>
      </header>
      <div className="scroll min-h-0 flex-1 overflow-y-auto">
        {error && pools.length === 0 ? (
          <Failure error={error} onRetry={reload} />
        ) : loading && pools.length === 0 ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex gap-3 border-b border-line p-3">
              <Skeleton className="h-16 w-16" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))
        ) : pools.length === 0 ? (
          <Empty icon={icon} title={empty} />
        ) : (
          pools.map((p) => <PoolCard key={p.pool} p={p} amount={amount} />)
        )}
      </div>
    </section>
  );
}

export default function TrenchesPage() {
  const fresh = useMemeFeed("new");
  const trending = useMemeFeed("trending");
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const [mobile, setMobile] = useState<0 | 1 | 2>(0);

  const curve = useMemo(() => {
    const seen = new Set<string>();
    return [...(fresh.data?.pools ?? []), ...(trending.data?.pools ?? [])]
      .filter((p) => p.dex === "pump-fun" && (seen.has(p.pool) ? false : (seen.add(p.pool), true)))
      .sort((a, b) => (b.marketCapUsd ?? b.fdvUsd ?? 0) - (a.marketCapUsd ?? a.fdvUsd ?? 0));
  }, [fresh.data, trending.data]);

  const cols = [
    { title: "New pairs", icon: "sparkle" as const, pools: fresh.data?.pools ?? [], s: fresh, empty: "No new pools in the feed right now" },
    { title: "On the pump curve", icon: "flame" as const, pools: curve, s: { loading: fresh.loading || trending.loading, error: fresh.error ?? trending.error, reload: () => { fresh.reload(); trending.reload(); } }, empty: "No pump-curve pools in the feeds right now" },
    { title: "Trending", icon: "pulse" as const, pools: trending.data?.pools ?? [], s: trending, empty: "Nothing trending in the feed" },
  ];

  return (
    <div className="flex flex-col px-3 py-3 lg:h-[calc(100dvh-52px-34px)] lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-[18px] font-semibold">Trenches</h1>
        <span className="flex items-center gap-1.5 text-[11px] text-faint">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-up" /> Live from GeckoTerminal
          {fresh.data?.observedAt && <> · new pairs {age(fresh.data.observedAt)} ago</>}
        </span>
        <span className="ml-auto flex items-center gap-1.5 rounded-md border border-line-strong px-2 py-1 text-[12px]">
          Quick Buy <span className="num font-semibold">{amount ?? "—"}</span> <SolGlyph />
        </span>
      </div>
      <div className="mb-2 flex gap-1 lg:hidden">
        {cols.map((c, i) => (
          <button key={c.title} type="button" onClick={() => setMobile(i as 0 | 1 | 2)} className={cx("h-8 flex-1 rounded-md text-[12px] font-medium", mobile === i ? "bg-peri-tint text-peri" : "bg-white/[0.04] text-mute")}>
            {c.title}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 min-h-0 flex-1 gap-px lg:grid-cols-3">
        {cols.map((c, i) => (
          <div key={c.title} className={cx("min-h-0 lg:flex", mobile === i ? "flex" : "hidden")}>
            <Column title={c.title} icon={c.icon} pools={c.pools} loading={c.s.loading} error={c.s.error} reload={c.s.reload} amount={amount} empty={c.empty} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-faint">
        <Change value={null}>Figures are the feed&apos;s own: market cap (or FDV where the pool reports none), 24h volume and pool liquidity.</Change>
      </p>
    </div>
  );
}
