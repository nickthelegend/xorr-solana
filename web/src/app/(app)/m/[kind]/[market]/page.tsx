"use client";
/**
 * The market terminal: a stats strip, a candle chart, your trades and positions below, and the ticket on the right.
 *
 * Candles, as the Expo app's `src/trade/PriceChart.tsx` loads them: GeckoTerminal pool candles for a meme
 * (`/memes/pools/:pool/chart`), `/market/ohlc` for an xStock, and for a perp the spot reference series of its base
 * asset on the same route, labelled as spot because the venues publish no history.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import type { Candle } from "@/components/CandleChart";
import { Holders, PoolTape, SocialLinks, TokenInfoPanel, TopTraders, WindowBar } from "@/components/MemePanels";
import { Icon } from "@/components/Icon";
import { OrderTicket } from "@/components/OrderTicket";
import { OrderBook } from "@/components/OrderBook";
import { PerpTicket } from "@/components/PerpTicket";
import { Age, Badge, Change, CopyButton, Empty, Failure, Skeleton, Star, Tabs, Ticker, TokenAvatar, cx, useFlash } from "@/components/ui";
import { age, compactNumber, compactUsd, pct, price, shortAddress, signedUsd, units } from "@/lib/format";
import { stockRow, type Kind } from "@/lib/markets";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { useFavourites, useMemeFeed, usePerps, useXStocks } from "@/lib/useMarkets";
import type { MemePool, TokenInfo, TokenPage } from "@/lib/types";
import { xorr } from "@/lib/xorr";
import { VenueStack } from "@/components/VenueLogo";

// The chart library (lightweight-charts) loads with the chart, after the terminal's frame has drawn.
const CandleChart = dynamic(() => import("@/components/CandleChart").then((m) => m.CandleChart), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Skeleton className="h-[70%] w-[92%]" />
    </div>
  ),
});

type Range = "1D" | "1W" | "1M";
const DAYS: Record<Range, number> = { "1D": 1, "1W": 7, "1M": 30 };

type Stat = { label: string; value: React.ReactNode; tone?: number | null };

type Meta = {
  ok: boolean;
  loading: boolean;
  error?: unknown;
  name: string;
  symbol: string;
  image: string | null;
  headline: React.ReactNode;
  /** The headline as a number and its format, so it can roll and flash on each tick. */
  headlineValue?: number | null;
  headlineFormat?: (n: number) => string;
  change: number | null;
  stats: Stat[];
  chartKey: string | null;
  chartLabel: string;
  venues?: string[];
  maxLeverage?: number;
  createdAt?: string | null;
  /** Memes only: the feed's pool row, GeckoTerminal token info, and the XORR safety read. */
  pool?: MemePool;
  poolAddress?: string | null;
  info?: { data?: TokenInfo; error?: unknown; reload: () => void };
  safety?: TokenPage["safety"];
  /** Ask the market's source again; `retrying` when the page already does so on its own. */
  reload?: () => void;
  retrying?: boolean;
};

function useMeme(mint: string): Meta {
  const token = useApi(mint ? `meme:${mint}` : null, () => xorr.memeToken(mint), { refreshMs: 30_000, retryMs: 8_000 });
  const info = useApi(mint ? `meme:info:${mint}` : null, () => xorr.memeInfo(mint), { staleMs: 600_000, retryMs: 10_000 });
  const trending = useMemeFeed("trending");
  const fresh = useMemeFeed("new");
  const pool = [...(trending.data?.pools ?? []), ...(fresh.data?.pools ?? [])].find((p) => p.mint === mint);
  const m = token.data?.market;
  const s = token.data?.safety;
  const supply =
    s?.supplyRaw && s.decimals != null ? Number(BigInt(s.supplyRaw) / 10n ** BigInt(Math.max(0, s.decimals - 2))) / 100 : null;
  // The token read and the feed are both GeckoTerminal; when the token read is refused, the feed's row still prices it.
  const priceUsd = m?.priceUsd ?? pool?.priceUsd ?? null;
  const mc = m?.marketCapUsd ?? m?.fdvUsd ?? pool?.marketCapUsd ?? pool?.fdvUsd ?? null;
  return {
    ok: !!m || !!pool,
    loading: token.loading && !token.data && !pool,
    error:
      token.error ??
      (token.data && !m && !pool
        ? new Error(
            token.data.unavailable?.length
              ? `${token.data.unavailable.join(", ")} unavailable right now (GeckoTerminal shares a small request budget). Asking again every 30s.`
              : "GeckoTerminal has no market for this token",
          )
        : undefined),
    reload: token.reload,
    retrying: token.retryAt != null || (!!token.data && !m && !!token.data.unavailable?.length),
    name: m?.name ?? pool?.name ?? info.data?.mint ?? shortAddress(mint),
    symbol: m?.symbol ?? pool?.symbol ?? "",
    image: pool?.imageUrl ?? info.data?.image ?? null,
    createdAt: pool?.createdAt ?? null,
    headline: compactUsd(mc),
    headlineValue: mc,
    headlineFormat: compactUsd,
    change: pool?.change24hPct ?? null,
    stats: [
      { label: "Price", value: price(priceUsd) },
      { label: "Liquidity", value: compactUsd(m?.liquidityUsd ?? pool?.liquidityUsd ?? null) },
      { label: "FDV", value: compactUsd(m?.fdvUsd ?? pool?.fdvUsd ?? null) },
      { label: "Supply", value: compactNumber(supply) },
      { label: "Holders", value: compactNumber(s?.holders ?? info.data?.holders?.count ?? null) },
      { label: "Safety", value: s ? `${s.badge} ${s.score}${s.incomplete ? "*" : ""}` : "—" },
      { label: "Mint authority", value: s ? (s.mintAuthority ? "Active" : "Revoked") : info.data?.mintAuthority ? (info.data.mintAuthority === "active" ? "Active" : "Revoked") : "—" },
    ],
    chartKey: m?.pool ?? pool?.pool ?? null,
    chartLabel: "GeckoTerminal",
    pool,
    poolAddress: m?.pool ?? pool?.pool ?? null,
    info: { data: info.data, error: info.error, reload: info.reload },
    safety: s,
  };
}

function useStock(symbol: string): Meta {
  const stocks = useXStocks();
  const r = stocks.data?.rows.find((x) => x.symbol === symbol);
  const row = r ? stockRow(r) : null;
  return {
    ok: !!r,
    loading: stocks.loading && !stocks.data,
    error: stocks.error ?? (stocks.data && !r ? new Error(`${symbol} is not in the xStocks catalog.`) : undefined),
    name: row?.name ?? symbol,
    symbol,
    image: null,
    headline: price(r?.price),
    headlineValue: r?.price ?? null,
    headlineFormat: price,
    change: r?.change24hPct ?? null,
    stats: [
      { label: "Share price", value: price(r?.underlyingPrice) },
      ...(row?.info ?? []).map((i) => ({ label: i.label, value: i.value })),
      { label: "Liquidity", value: compactUsd(r?.liquidityUsd) },
      { label: "Mint", value: r ? shortAddress(r.address) : "—" },
    ],
    chartKey: symbol,
    chartLabel: "Jupiter prices",
  };
}

function usePerp(base: string): Meta {
  const perps = usePerps();
  const hit = perps.data?.rows.find((x) => x.row.market === base);
  const r = hit?.row;
  return {
    ok: !!r,
    loading: perps.loading && !perps.data,
    error: perps.error ?? (perps.data && !r ? new Error(`No venue lists a ${base} perp right now.`) : undefined),
    name: r?.name ?? base,
    symbol: `${base}-PERP`,
    image: null,
    headline: price(r?.markPrice),
    headlineValue: r?.markPrice ?? null,
    headlineFormat: price,
    change: null,
    stats: [
      { label: "Max leverage", value: r ? `${r.maxLeverage}×` : "—" },
      { label: "Funding 8h", value: r?.funding?.eightHourRatePercent != null ? `${r.funding.eightHourRatePercent.toFixed(4)}%` : "—", tone: r?.funding?.eightHourRatePercent ?? null },
      { label: "Funding APR", value: r?.funding?.annualizedRatePercent != null ? `${r.funding.annualizedRatePercent.toFixed(2)}%` : "—" },
      { label: "Taker fee", value: r?.takerFeeRate != null ? `${(r.takerFeeRate * 100).toFixed(3)}%` : "—" },
      { label: "Class", value: r?.assetClass ?? "—" },
      { label: "Venues", value: hit ? hit.venues.join(", ") : "—" },
    ],
    chartKey: base,
    chartLabel: "Spot reference",
    venues: hit?.venues,
    maxLeverage: r?.maxLeverage,
  };
}

/** The market's live figure: its changed digits roll, and the figure washes green or red on each tick. */
function Headline({ meta }: { meta: Meta }) {
  const flash = useFlash(meta.headlineValue);
  return (
    <div className={cx("-mx-1 rounded-md px-1 text-[18px] font-semibold", flash === "up" && "flash-up text-up", flash === "down" && "flash-down text-down")}>
      {meta.headlineFormat ? <Ticker value={meta.headlineValue} format={meta.headlineFormat} /> : <span className="num">{meta.headline}</span>}
    </div>
  );
}

function Chart({ kind, chartKey, label }: { kind: Kind; chartKey: string | null; label: string }) {
  const [range, setRange] = useState<Range>("1D");
  // An xStock opens on Robinhood's line; memes and perps on candles. Either can switch.
  const [mode, setMode] = useState<"candles" | "line">(kind === "stocks" ? "line" : "candles");
  const data = useApi(
    chartKey ? `chart:${kind}:${chartKey}:${kind === "memes" ? "all" : range}` : null,
    async (): Promise<Candle[]> => {
      if (kind === "memes") {
        const { candles } = await xorr.memeChart(chartKey!);
        return candles.map((c) => [c[0]! * (c[0]! < 1e12 ? 1000 : 1), c[1]!, c[2]!, c[3]!, c[4]!] as Candle);
      }
      return (await xorr.ohlc(chartKey!, DAYS[range])).rows;
    },
    { refreshMs: 60_000, staleMs: 30_000, retryMs: kind === "memes" ? 10_000 : undefined },
  );
  const now = useNow();
  const rows = useMemo(() => {
    const all = data.data ?? [];
    if (kind !== "memes") return all;
    const since = now - DAYS[range] * 86_400_000;
    const inRange = all.filter((r) => r[0] >= since);
    return inRange.length > 1 ? inRange : all;
  }, [data.data, kind, range, now]);
  const last = rows.at(-1);
  return (
    <div className="flex h-full min-h-[340px] flex-col">
      <div className="flex min-h-9 items-center gap-2 border-b border-line px-3 text-[12px]">
        <Tabs kind="pill" value={range} onChange={setRange} items={["1D", "1W", "1M"] as const} />
        <span className="mx-1 h-4 w-px bg-line-strong" />
        <div role="radiogroup" aria-label="Chart style" className="flex items-center gap-0.5">
          {(["candles", "line"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cx("flex h-7 items-center gap-1 rounded px-2 text-[12px] max-sm:h-11 [@media(pointer:coarse)]:h-11", mode === m ? "bg-white/[0.07] text-ink" : "text-mute hover:text-ink")}
            >
              <Icon name={m === "candles" ? "candles" : "chart"} size={13} /> {m === "candles" ? "Candles" : "Line"}
            </button>
          ))}
        </div>
        {last && (
          <span className="num ml-2 hidden gap-2 text-[11px] text-mute md:flex">
            O <span className={last[4] >= last[1] ? "text-up" : "text-down"}>{price(last[1])}</span> H{" "}
            <span className={last[4] >= last[1] ? "text-up" : "text-down"}>{price(last[2])}</span> L{" "}
            <span className={last[4] >= last[1] ? "text-up" : "text-down"}>{price(last[3])}</span> C{" "}
            <span className={last[4] >= last[1] ? "text-up" : "text-down"}>{price(last[4])}</span>
          </span>
        )}
        <span className="ml-auto truncate text-[11px] text-faint">{label}</span>
      </div>
      <div className="relative min-h-0 flex-1">
        {data.error && !data.data ? (
          <Failure error={data.error} onRetry={data.reload} retrying={data.retryAt != null} className="h-full" />
        ) : data.loading && !data.data ? (
          <div className="flex h-full items-center justify-center">
            <Skeleton className="h-[70%] w-[92%]" />
          </div>
        ) : rows.length < 2 ? (
          <Empty icon="candles" title="Not enough history yet" />
        ) : (
          <div key={`${mode}:${range}`} className="draw-in absolute inset-0">
            <CandleChart rows={rows} mode={mode} className="absolute inset-0" />
          </div>
        )}
      </div>
      <div className="flex h-6 items-center justify-between border-t border-line px-3 text-[10px] text-faint">
        <span>{rows.length ? `${rows.length} candles` : ""}</span>
        <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer" className="hit hover:text-mute">
          Charts by TradingView Lightweight Charts
        </a>
      </div>
    </div>
  );
}

type BelowTab = "tape" | "traders" | "holders" | "trades" | "positions" | "orders";

function Below({ kind, market, symbol, meta }: { kind: Kind; market: string; symbol: string; meta: Meta }) {
  const [tab, setTab] = useState<BelowTab>(kind === "memes" ? "tape" : "trades");
  const fills = useApi(tab === "trades" ? "fills" : null, xorr.fills, { refreshMs: 30_000 });
  const positions = useApi(tab === "positions" ? "positions" : null, xorr.positions, { refreshMs: 30_000 });
  const mine = (fills.data?.fills ?? []).filter((f) => f.market === market || f.market === symbol);
  const held = (positions.data ?? []).filter((p) => p.symbol === market || p.symbol === symbol || p.symbol === symbol.replace(/-PERP$/, ""));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center border-b border-line px-1">
        <Tabs
          kind="underline"
          className="scroll overflow-x-auto"
          value={tab}
          onChange={setTab}
          items={[
            ...(kind === "memes"
              ? ([
                  { value: "tape", label: "Trades" },
                  { value: "traders", label: "Top traders" },
                  {
                    value: "holders",
                    label: `Holders${(meta.safety?.holders ?? meta.info?.data?.holders?.count) != null ? ` (${compactNumber(meta.safety?.holders ?? meta.info?.data?.holders?.count ?? null)})` : ""}`,
                  },
                ] as const)
              : []),
            { value: "trades", label: "Your trades" },
            { value: "positions", label: "Positions" },
            { value: "orders", label: "Orders" },
          ]}
        />
      </div>
      <div className="scroll min-h-0 flex-1 overflow-auto">
        {tab === "tape" && <PoolTape pool={meta.poolAddress ?? null} symbol={symbol} />}
        {tab === "traders" && <TopTraders pool={meta.poolAddress ?? null} />}
        {tab === "holders" && <Holders mint={market} info={meta.info?.data} />}
        {tab === "trades" &&
          (fills.error ? (
            <Failure error={fills.error} onRetry={fills.reload} />
          ) : !fills.data ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-6" />
              <Skeleton className="h-6" />
            </div>
          ) : mine.length === 0 ? (
            <Empty icon="history" art="empty-positions" title="No trades here yet" />
          ) : (
            <table className="w-full min-w-[560px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-8 border-b border-line">
                  <th className="px-3 font-normal">Age</th>
                  <th className="px-3 font-normal">Type</th>
                  <th className="px-3 font-normal">Amount</th>
                  <th className="px-3 font-normal">Price</th>
                  <th className="px-3 font-normal">Total</th>
                  <th className="px-3 text-right font-normal">Tx</th>
                </tr>
              </thead>
              <tbody>
                {mine.map((f) => (
                  <tr key={f.signature} className="h-8 border-b border-line hover:bg-hover">
                    <td className="num px-3 text-mute">{age(f.landedAt)}</td>
                    <td className={cx("px-3 capitalize", ["buy", "long", "yes"].includes(f.side) ? "text-up" : "text-down")}>{f.side}</td>
                    <td className="num px-3">
                      {f.amount} {f.amountUnit}
                    </td>
                    <td className="num px-3">{f.price == null ? "—" : f.priceUnit === "SOL" ? `${units(f.price)} SOL` : price(f.price)}</td>
                    <td className="num px-3">{f.notional == null ? "—" : f.notionalUnit === "SOL" ? `${units(f.notional)} SOL` : compactUsd(f.notional)}</td>
                    <td className="px-3 text-right">
                      <a href={f.solscan} target="_blank" rel="noreferrer" className="num text-mute hover:text-ink">
                        {shortAddress(f.signature)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === "positions" &&
          (positions.error ? (
            <Failure error={positions.error} onRetry={positions.reload} />
          ) : !positions.data ? (
            <div className="p-3">
              <Skeleton className="h-6" />
            </div>
          ) : held.length === 0 ? (
            <Empty icon="layers" art="empty-positions" title="No open position here" />
          ) : (
            <table className="w-full min-w-[520px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-8 border-b border-line">
                  <th className="px-3 font-normal">Side</th>
                  <th className="px-3 font-normal">Units</th>
                  <th className="px-3 font-normal">Entry</th>
                  <th className="px-3 font-normal">Mark</th>
                  <th className="px-3 text-right font-normal">Unrealized</th>
                </tr>
              </thead>
              <tbody>
                {held.map((p) => (
                  <tr key={p.id} className="h-8 border-b border-line">
                    <td className="px-3 capitalize">{p.side}</td>
                    <td className="num px-3">{units(p.units)}</td>
                    <td className="num px-3">{price(p.entry)}</td>
                    <td className="num px-3">{p.feed === "live" ? price(p.mark) : "—"}</td>
                    <td className="px-3 text-right">
                      <Change value={p.unrealised}>
                        {signedUsd(p.unrealised)} ({pct(p.unrealisedPct)})
                      </Change>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === "orders" && (
          <Empty icon="list" title="No resting orders" />
        )}
      </div>
    </div>
  );
}

function Terminal() {
  const params = useParams<{ kind: string; market: string }>();
  const search = useSearchParams();
  const kind = (["memes", "stocks", "perps"].includes(params.kind) ? params.kind : "memes") as Kind;
  const market = decodeURIComponent(params.market);
  const meme = useMeme(kind === "memes" ? market : "");
  const stock = useStock(kind === "stocks" ? market : "");
  const perp = usePerp(kind === "perps" ? market : "");
  const meta = kind === "memes" ? meme : kind === "stocks" ? stock : perp;
  // `?side=sell` (the bottom bar's Sell, or a link) opens the ticket on that side.
  const side = search.get("side") === "sell" ? "sell" : "buy";
  const fav = useFavourites();
  const balance = useApi(kind === "memes" ? `meme:balance:${market}` : null, () => xorr.memeBalance(market), { refreshMs: 30_000 });
  const held = balance.data ? Number(balance.data.balanceRaw) / 10 ** balance.data.decimals : null;

  if (!["memes", "stocks", "perps"].includes(params.kind))
    return <Empty icon="alert" title="Unknown market type" action={{ label: "Back to Discover", href: "/" }} />;

  return (
    <>
    <div className="grid min-h-[calc(100dvh-52px-30px-34px)] grid-cols-1 gap-2 p-2 pb-[72px] lg:h-[calc(100dvh-52px-30px-34px)] lg:grid-cols-[minmax(0,1fr)_320px] lg:pb-2">
      <div className="flex min-h-0 flex-col gap-2">
        {/* Stats strip */}
        <div className="flex min-h-[64px] flex-wrap items-center gap-x-6 gap-y-2 bg-bg px-1 py-2 sm:px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TokenAvatar src={meta.image} name={meta.symbol || meta.name} size={40} ring={kind === "memes" ? "#6b5a2a" : "#2a2a2a"} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[15px] font-semibold">{meta.loading ? <Skeleton className="h-4 w-20" /> : meta.symbol || meta.name}</span>
                <span className="truncate text-[12px] text-mute">{meta.name !== meta.symbol ? meta.name : ""}</span>
                {kind === "memes" && <CopyButton value={market} label="Copy mint address" />}
                {meta.ok && (
                  <Star
                    on={fav.has(kind, market)}
                    onToggle={() => void fav.toggle({ kind, market, venue: kind === "perps" ? "auto" : "jupiter", name: meta.symbol || meta.name })}
                    label={meta.symbol || meta.name}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {meta.createdAt ? <Age at={meta.createdAt} className="text-up" /> : <Badge>{kind === "stocks" ? "xStock" : kind === "perps" ? "Perp" : "Meme"}</Badge>}
                {kind === "memes" && <SocialLinks info={meta.info?.data} />}
                {kind !== "perps" && (
                  <a href={`https://solscan.io/token/${kind === "memes" ? market : ""}`} target="_blank" rel="noreferrer" className={cx("text-mute hover:text-ink", kind !== "memes" && "hidden")} aria-label="Solscan">
                    <Icon name="link" size={11} />
                  </a>
                )}
              </div>
            </div>
          </div>
          <div>
            <Headline meta={meta} />
            <Change value={meta.change} className="text-[11px]">
              {meta.change == null ? <span className="text-faint">{kind === "memes" ? "Market cap" : kind === "perps" ? "Mark" : "Price"}</span> : `${pct(meta.change)} 24h`}
            </Change>
          </div>
          <div className="scroll -mx-1 flex w-full gap-x-6 overflow-x-auto px-1 pb-1 lg:contents">
          {meta.stats.map((s) => (
            <div key={s.label} className="min-w-0 shrink-0 lg:shrink">
              <div className="text-[11px] text-mute">{s.label}</div>
              {s.label === "Venues" && meta.venues?.length ? (
                // The venues listing it, as their real logos (2026-11-19).
                <div className="flex items-center gap-1.5 text-[13px]">
                  <VenueStack venues={meta.venues} size={16} max={8} />
                </div>
              ) : (
                <div className={cx("num truncate text-[13px]", s.tone != null && (s.tone > 0 ? "text-up" : s.tone < 0 ? "text-down" : ""))}>{s.value}</div>
              )}
            </div>
          ))}
          </div>
          {kind === "memes" && (
            <div className="ml-auto hidden text-right lg:block">
              <div className="text-[11px] text-mute">You hold</div>
              <div className="num text-[13px]">{held == null ? (balance.error ? "—" : "…") : `${units(held, 2)} ${meta.symbol}`}</div>
            </div>
          )}
        </div>
        {meta.error && !meta.ok ? (
          <div className="flex-1 overflow-hidden rounded-panel bg-panel">
            <Failure error={meta.error} onRetry={meta.reload} retrying={meta.retrying} />
            <div className="flex justify-center pb-6">
              <Link href="/" className="text-[12px] text-ink hover:underline">
                Back to Discover
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Chart left, the live order book beside it on a perp (Phoenix's book), stacked under it on a phone. */}
            <div className="flex flex-col gap-2 lg:min-h-[360px] lg:flex-[3] lg:flex-row">
              <div className="h-[360px] min-w-0 overflow-hidden rounded-panel bg-panel lg:h-auto lg:flex-1">
                <Chart kind={kind} chartKey={meta.chartKey} label={meta.chartLabel} />
              </div>
              {kind === "perps" && (
                <div className="h-[440px] overflow-hidden rounded-panel bg-panel lg:h-auto lg:w-[280px] lg:shrink-0">
                  <OrderBook market={market} />
                </div>
              )}
            </div>
            <div className="min-h-[320px] overflow-hidden rounded-panel bg-panel lg:min-h-[220px] lg:flex-[2]">
              <Below kind={kind} market={market} symbol={meta.symbol} meta={meta} />
            </div>
          </>
        )}
      </div>
      <aside id="ticket" className="scroll scroll-mt-[60px] overflow-hidden rounded-panel bg-panel lg:overflow-y-auto">
        {kind === "memes" && <WindowBar pool={meme.pool} />}
        {meta.ok && kind === "perps" ? (
          <PerpTicket key={`${market}:${side}`} market={market} maxLeverage={meta.maxLeverage} initialSide={side} />
        ) : meta.ok ? (
          <OrderTicket
            key={`${kind}:${market}:${side}`}
            kind={kind}
            market={market}
            symbol={meta.symbol.replace(/-PERP$/, "")}
            venues={meta.venues}
            maxLeverage={meta.maxLeverage}
            initialAmount={kind === "memes" ? search.get("buy") : null}
            initialSide={side}
          />
        ) : meta.loading ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-9" />
            <Skeleton className="h-20" />
            <Skeleton className="h-11" />
          </div>
        ) : (
          <Empty icon="lock" title="Ticket unavailable" detail="No price to trade at" />
        )}
        {kind === "memes" && meme.ok && (
          <TokenInfoPanel info={meme.info?.data} error={meme.info?.error} reload={meme.info?.reload ?? (() => {})} safety={meme.safety} />
        )}
      </aside>
    </div>
    {/* On a phone the ticket sits below the chart; Robinhood's bottom bar keeps the price and the way to it in reach. */}
    {meta.ok && (
      <div className="fixed inset-x-0 bottom-[var(--bar-h)] z-30 flex items-center gap-3 border-t border-line bg-bg/95 px-3 py-2 backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] text-mute">{meta.symbol || meta.name}</div>
          <div className="num truncate text-[15px] font-semibold">
            {meta.headlineFormat ? <Ticker value={meta.headlineValue} format={meta.headlineFormat} /> : meta.headline}
          </div>
        </div>
        <Link href="?side=buy#ticket" className={cx("press inline-flex h-11 items-center rounded-full px-6 text-[14px] font-semibold hover:brightness-110", kind === "perps" ? "bg-btn text-btn-ink" : "bg-up text-black")}>
          Buy
        </Link>
        <Link href="?side=sell#ticket" className={cx("press inline-flex h-11 items-center rounded-full px-6 text-[14px] font-semibold hover:brightness-110", kind === "perps" ? "bg-select text-ink" : "bg-down text-white")}>
          Sell
        </Link>
      </div>
    )}
    </>
  );
}

export default function MarketPage() {
  return (
    <Suspense>
      <Terminal />
    </Suspense>
  );
}
