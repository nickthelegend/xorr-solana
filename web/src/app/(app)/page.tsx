"use client";
/**
 * Discover: every market XORR lists in one dense table. Perps majors from `/perps/markets`, tokenized stocks from
 * `/market/xstocks`, memes from GeckoTerminal through `/memes/feed`. Sparklines are `/market/sparklines` (xStocks and
 * perps); the meme feed carries no intraday series, so a meme row shows none rather than a drawn guess.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Badge, Change, CopyButton, Empty, Failure, Skeleton, Sparkline, Tabs, TokenAvatar, cx } from "@/components/ui";
import { SolGlyph } from "@/components/Shell";
import { age, compactUsd, pct, price } from "@/lib/format";
import { majors, marketHref, memeRow, sortRows, stockRow, type Kind, type MarketRow, type Sort } from "@/lib/markets";
import { activeAmount, setQuickBuy, useQuickBuy } from "@/lib/quickBuy";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { useMemeFeed, usePerps, useXStocks } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";

type Scope = "all" | Kind;
const WINDOWS = [
  { value: "1m", label: "1m", ms: 60_000 },
  { value: "5m", label: "5m", ms: 300_000 },
  { value: "30m", label: "30m", ms: 1_800_000 },
  { value: "1h", label: "1h", ms: 3_600_000 },
  { value: "any", label: "Any", ms: 0 },
] as const;
type Win = (typeof WINDOWS)[number]["value"];

const KIND_BADGE: Record<Kind, { label: string; color: string }> = {
  memes: { label: "M", color: "#f0be55" },
  stocks: { label: "S", color: "#b7a6ff" },
  perps: { label: "P", color: "#3d6bff" },
};

function PairInfo({ r }: { r: MarketRow }) {
  const b = KIND_BADGE[r.kind];
  return (
    <div className="flex min-w-0 items-center gap-3">
      <TokenAvatar
        src={r.image}
        name={r.symbol}
        size={48}
        ring={r.kind === "memes" ? "#6b5a2a" : "#2a2a2a"}
        badge={<span style={{ color: b.color }} className="font-bold">{b.label}</span>}
      />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[14px] font-semibold">{r.symbol}</span>
          <span className="hidden truncate text-[13px] text-mute xl:inline">{r.name}</span>
          {r.kind === "memes" && <CopyButton value={r.market} label="Copy mint address" className="relative z-10" />}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[12px]">
          {r.createdAt ? (
            <span className="num text-up" title={`Pool created ${r.createdAt}`}>
              {age(r.createdAt)}
            </span>
          ) : (
            <span className="text-mute">{r.kind === "stocks" ? "xStock" : "Perp"}</span>
          )}
          {r.kind === "memes" && (
            <a
              href={`https://solscan.io/token/${r.market}`}
              target="_blank"
              rel="noreferrer"
              className="relative z-10 text-mute hover:text-ink"
              aria-label="Open on Solscan"
            >
              <Icon name="link" size={12} />
            </a>
          )}
          {r.kind === "memes" && (
            <a
              href={`https://www.geckoterminal.com/solana/tokens/${r.market}`}
              target="_blank"
              rel="noreferrer"
              className="relative z-10 text-mute hover:text-ink"
              aria-label="Open on GeckoTerminal"
            >
              <Icon name="globe" size={12} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoGrid({ r }: { r: MarketRow }) {
  return (
    <div className="grid grid-cols-1 gap-y-0.5 text-[11px] leading-tight">
      {r.info.slice(0, 3).map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-faint">{i.label}</span>
          <span
            className={cx(
              "num capitalize",
              i.tone === "up" ? "text-up" : i.tone === "down" ? "text-down" : i.tone === "warn" ? "text-warn" : "text-ink-2",
            )}
          >
            {i.value}
          </span>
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
      className="relative z-10 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-blue px-2.5 text-[12px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-blue-hover"
    >
      {r.kind === "memes" ? (
        <>
          Buy {amount ?? "0"} <SolGlyph size={9} />
        </>
      ) : (
        "Trade"
      )}
    </Link>
  );
}

function Row({ r, spark, amount }: { r: MarketRow; spark: number[] | undefined; amount: string | null }) {
  return (
    <div className="relative grid min-h-[66px] grid-cols-[minmax(220px,2.4fr)_130px_1.1fr_1fr_1fr_1.3fr_96px] items-center gap-3 border-b border-line px-4 transition-colors hover:bg-hover">
      <Link href={marketHref(r.kind, r.market)} aria-label={`Open ${r.symbol}`} className="absolute inset-0" />
      <PairInfo r={r} />
      <div className="flex items-center">
        {r.sparkKey ? (
          spark ? (
            <Sparkline points={spark} width={120} height={38} />
          ) : (
            <span className="text-[11px] text-faint">No history</span>
          )
        ) : (
          <span className="text-[11px] text-faint" title="The meme feed carries no intraday series">
            {"—"}
          </span>
        )}
      </div>
      <div className="num">
        <div className="text-[13px] font-medium">{r.marketCap != null ? compactUsd(r.marketCap) : price(r.price)}</div>
        <Change value={r.change24h} className="text-[12px]">
          {r.change24h == null ? <span className="text-faint">{"—"} 24h</span> : pct(r.change24h)}
        </Change>
      </div>
      <div className="num text-[13px]">{compactUsd(r.liquidity)}</div>
      <div className="num text-[13px]">{compactUsd(r.volume24h)}</div>
      <InfoGrid r={r} />
      <div className="flex justify-end">
        <BuyButton r={r} amount={amount} />
      </div>
    </div>
  );
}

/** Below 1024px the table becomes cards, so nothing scrolls sideways. */
function Card({ r, spark, amount }: { r: MarketRow; spark: number[] | undefined; amount: string | null }) {
  return (
    <div className="relative border-b border-line px-3 py-3 hover:bg-hover">
      <Link href={marketHref(r.kind, r.market)} aria-label={`Open ${r.symbol}`} className="absolute inset-0" />
      <div className="flex items-center justify-between gap-3">
        <PairInfo r={r} />
        <BuyButton r={r} amount={amount} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
        <div>
          <div className="text-faint">{r.marketCap != null ? "MC" : "Price"}</div>
          <div className="num">{r.marketCap != null ? compactUsd(r.marketCap) : price(r.price)}</div>
          <Change value={r.change24h} className="text-[11px]">{r.change24h == null ? "" : pct(r.change24h)}</Change>
        </div>
        <div>
          <div className="text-faint">Liq</div>
          <div className="num">{compactUsd(r.liquidity)}</div>
        </div>
        <div>
          <div className="text-faint">Vol 24h</div>
          <div className="num">{compactUsd(r.volume24h)}</div>
        </div>
      </div>
      {spark && <Sparkline points={spark} width={320} height={28} className="mt-2 w-full" />}
    </div>
  );
}

export default function Discover() {
  const [sort, setSort] = useState<Sort>("top");
  const [scope, setScope] = useState<Scope>("all");
  const [win, setWin] = useState<Win>("any");
  const [minLiq, setMinLiq] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const trending = useMemeFeed("trending");
  const fresh = useMemeFeed("new");
  const stocks = useXStocks();
  const perps = usePerps();
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const amounts = q.amounts ?? (presets.data?.buySol.slice(0, 3) as [string, string, string] | undefined);
  const now = useNow();

  const memePools = sort === "new" ? fresh.data?.pools : trending.data?.pools;
  const memeError = sort === "new" ? fresh.error : trending.error;

  const rows = useMemo(() => {
    const w = WINDOWS.find((x) => x.value === win)!;
    const memes = (memePools ?? []).map(memeRow).filter((r) => {
      if (sort !== "new" || !w.ms) return true;
      return r.createdAt != null && now - Date.parse(r.createdAt) <= w.ms;
    });
    const parts: MarketRow[] =
      sort === "new"
        ? memes
        : [
            ...(scope === "all" || scope === "perps" ? majors(perps.data?.rows ?? []) : []),
            ...(scope === "all" || scope === "stocks" ? (stocks.data?.rows ?? []).map(stockRow) : []),
            ...(scope === "all" || scope === "memes" ? memes : []),
          ];
    const scoped = parts.filter((r) => (scope === "all" || r.kind === scope) && (minLiq === 0 || (r.liquidity ?? 0) >= minLiq));
    return sortRows(scoped, sort);
  }, [memePools, perps.data, stocks.data, sort, scope, win, minLiq, now]);

  const sparkSymbols = useMemo(
    () => rows.filter((r) => r.sparkKey).map((r) => r.sparkKey!).slice(0, 24),
    [rows],
  );
  const sparks = useApi(
    sparkSymbols.length ? `spark:${sparkSymbols.join(",")}` : null,
    () => xorr.sparklines(sparkSymbols),
    { staleMs: 300_000 },
  );

  const loading = rows.length === 0 && (trending.loading || fresh.loading || stocks.loading || perps.loading);
  const sourceErrors = [
    memeError ? { name: "Memes (GeckoTerminal)", e: memeError } : null,
    sort !== "new" && stocks.error ? { name: "xStocks", e: stocks.error } : null,
    sort !== "new" && perps.error ? { name: "Perps", e: perps.error } : null,
  ].filter(Boolean) as { name: string; e: unknown }[];
  const observed = (sort === "new" ? fresh.data : trending.data)?.observedAt;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-3 py-4 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          value={sort}
          onChange={(v) => {
            setSort(v);
            if (v === "new") setScope("memes");
            else if (scope === "memes" && sort === "new") setScope("all");
          }}
          items={[
            { value: "top", label: "Top" },
            { value: "trending", label: "Trending" },
            { value: "new", label: "New" },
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
            ]}
          />
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {sort === "new" ? (
            <div className="flex items-center gap-1">
              <span className="mr-1 hidden text-[11px] text-faint sm:inline">Launched within</span>
              <Tabs kind="pill" value={win} onChange={setWin} items={WINDOWS.map((w) => ({ value: w.value, label: w.label }))} />
            </div>
          ) : (
            <span className="rounded bg-peri-tint px-2.5 py-1 text-[12px] font-medium text-peri" title="The sources report 24-hour figures">
              24h
            </span>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((o) => !o)}
              className={cx(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium",
                minLiq > 0 ? "bg-peri-tint text-peri" : "bg-white/[0.06] text-ink hover:bg-white/10",
              )}
            >
              <Icon name="filter" size={13} /> Filter
            </button>
            {filterOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-[240px] rounded-lg border border-line-strong bg-[#141414] p-3 shadow-2xl">
                <div className="mb-2 text-[12px] font-semibold">Minimum liquidity</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[0, 10_000, 100_000, 1_000_000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setMinLiq(v);
                        setFilterOpen(false);
                      }}
                      className={cx(
                        "h-8 rounded-md text-[12px]",
                        minLiq === v ? "bg-peri-tint text-peri" : "bg-white/[0.05] text-ink-2 hover:bg-white/10",
                      )}
                    >
                      {v === 0 ? "Any" : compactUsd(v)}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-faint">Perps have no pool liquidity, so a minimum hides them.</p>
              </div>
            )}
          </div>
          <div className="flex h-8 items-center gap-2 rounded-md border border-line-strong pl-3 pr-1.5">
            <span className="text-[13px] font-semibold">Quick Buy</span>
            <input
              aria-label="Quick Buy amount in SOL"
              inputMode="decimal"
              value={amount ?? ""}
              placeholder="0.0"
              onChange={(e) => {
                if (!amounts) return;
                const next = [...amounts] as [string, string, string];
                next[q.preset] = e.target.value.replace(/[^0-9.]/g, "");
                setQuickBuy({ amounts: next });
              }}
              className="num w-12 bg-transparent text-[13px] text-ink-2 outline-none placeholder:text-faint"
            />
            {(["P1", "P2", "P3"] as const).map((p, i) => (
              <button
                key={p}
                type="button"
                title={amounts ? `${amounts[i]} SOL` : p}
                onClick={() => setQuickBuy({ preset: i as 0 | 1 | 2 })}
                className={cx(
                  "h-6 rounded px-1.5 text-[12px] font-semibold",
                  q.preset === i ? "text-blue" : "text-ink-2 hover:text-ink",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sourceErrors.length > 0 && rows.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {sourceErrors.map((s) => (
            <Failure key={s.name} error={s.e} compact className="text-[12px]" />
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-[6px] border border-line bg-panel">
        <div className="hidden h-10 grid-cols-[minmax(220px,2.4fr)_130px_1.1fr_1fr_1fr_1.3fr_96px] items-center gap-3 border-b border-line px-4 text-[12px] text-mute lg:grid">
          <span>Pair info</span>
          <span>Chart</span>
          <span>Market cap</span>
          <span>Liquidity</span>
          <span>Volume 24h</span>
          <span>Token info</span>
          <span className="text-right">Action</span>
        </div>
        <div className="scroll lg:max-h-[calc(100dvh-210px)] lg:overflow-y-auto">
          {loading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex h-[66px] items-center gap-3 border-b border-line px-4">
                <Skeleton className="h-12 w-12" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="hidden h-8 w-28 lg:block" />
                <Skeleton className="h-7 w-20" />
              </div>
            ))
          ) : rows.length === 0 ? (
            sourceErrors.length > 0 ? (
              <Failure error={sourceErrors[0]!.e} onRetry={() => { trending.reload(); fresh.reload(); stocks.reload(); perps.reload(); }} />
            ) : (
              <Empty
                icon="search"
                title={sort === "new" && win !== "any" ? `No pools launched in the last ${win}` : "No markets match"}
                detail={minLiq > 0 ? `Nothing above ${compactUsd(minLiq)} liquidity.` : "The feed is live; new pools appear as they launch."}
                action={win !== "any" ? { label: "Show any age", onClick: () => setWin("any") } : minLiq > 0 ? { label: "Clear filter", onClick: () => setMinLiq(0) } : undefined}
              />
            )
          ) : (
            rows.map((r) => (
              <div key={`${r.kind}:${r.market}`}>
                <div className="hidden lg:block">
                  <Row r={r} spark={r.sparkKey ? sparks.data?.[r.sparkKey] : undefined} amount={amount} />
                </div>
                <div className="lg:hidden">
                  <Card r={r} spark={r.sparkKey ? sparks.data?.[r.sparkKey] : undefined} amount={amount} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-up" /> Live
        </span>
        <span>{rows.length} markets</span>
        {observed && <span>Memes observed {age(observed)} ago via GeckoTerminal</span>}
        <span>xStocks via Jupiter, perps via {perps.data ? new Set(perps.data.rows.flatMap((r) => r.venues)).size : "—"} venues</span>
        {(trending.data?.stale || fresh.data?.stale) && <Badge tone="warn">Meme feed stale</Badge>}
      </div>
    </div>
  );
}
