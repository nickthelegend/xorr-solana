"use client";
/**
 * Every market of one kind. xStocks as Robinhood lists stocks: cards with the price, the day's move and a 24-hour line,
 * filtered by sector (`/market/xstocks`, `/market/sparklines`). Perps as Hyperliquid lists markets: one sortable table
 * with the mark, the day's move, funding, max leverage, fee and the venues that list it (`/perps/markets`). Memes
 * live in Trenches, so /m/memes goes there.
 */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Change, Empty, Failure, Skeleton, Sparkline, Ticker, TokenAvatar, cx } from "@/components/ui";
import { VenueLogo, VenueStack } from "@/components/VenueLogo";
import { compactUsd, pct, price } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import type { PerpRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { usePerps, useXStocks } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";

function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative w-full sm:w-64">
      <Icon name="search" size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={label}
        className="h-9 w-full rounded-full border border-line-strong bg-transparent pl-8 pr-3 text-[13px] outline-none placeholder:text-faint focus:border-peri"
      />
    </label>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors [@media(pointer:coarse)]:h-11",
        on ? "border-peri/50 bg-peri-tint text-peri" : "border-line-strong text-ink-2 hover:bg-white/5 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Stocks() {
  const stocks = useXStocks();
  const [sector, setSector] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const rows = useMemo(() => stocks.data?.rows ?? [], [stocks.data]);
  const symbols = useMemo(() => rows.map((r) => r.symbol), [rows]);
  const sparks = useApi(symbols.length ? `spark:${symbols.join(",")}` : null, () => xorr.sparklines(symbols), { staleMs: 300_000, refreshMs: 300_000 });
  const sectors = useMemo(() => [...new Set(rows.map((r) => r.sector).filter(Boolean))] as string[], [rows]);
  const s = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => (!sector || r.sector === sector) && (!s || `${r.symbol} ${r.name}`.toLowerCase().includes(s)))
    .sort((a, b) => (b.change24hPct ?? -Infinity) - (a.change24hPct ?? -Infinity));
  const up = rows.filter((r) => (r.change24hPct ?? 0) > 0).length;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scroll -mx-3 flex max-w-full items-center gap-1.5 overflow-x-auto px-3 py-1">
          <Chip on={!sector} onClick={() => setSector(null)}>
            All <span className="num text-faint">{rows.length || ""}</span>
          </Chip>
          {sectors.map((x) => (
            <Chip key={x} on={sector === x} onClick={() => setSector(sector === x ? null : x)}>
              {x}
            </Chip>
          ))}
        </div>
        <div className="ml-auto w-full sm:w-auto">
          <Search value={q} onChange={setQ} label="Search stocks" />
        </div>
      </div>
      {stocks.error && !stocks.data ? (
        <div className="rounded-panel bg-panel">
          <Failure error={stocks.error} onRetry={stocks.reload} />
        </div>
      ) : !stocks.data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-[18px]" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-panel bg-panel">
          <Empty art="cat-stocks" title="No stock matches" action={{ label: "Clear filters", onClick: () => (setQ(""), setSector(null)) }} />
        </div>
      ) : (
        <>
          <p className="mb-2 text-[12px] text-mute">
            {up} of {rows.length} up today. Tokenized shares, priced on Jupiter.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((r, i) => (
              <Link
                key={r.symbol}
                href={marketHref("stocks", r.symbol)}
                className="lift rise-in flex flex-col rounded-[18px] bg-panel p-4 transition-colors hover:bg-hover"
                style={{ ["--i" as string]: i }}
              >
                <div className="flex items-start gap-3">
                  <TokenAvatar name={r.symbol} size={40} badge={<VenueLogo venue="xstocks" size={14} round />} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold">{r.symbol}</div>
                    <div className="truncate text-[12px] text-mute">{r.name.replace(/ xStock$/, "")}</div>
                  </div>
                  <div className="text-right">
                    <Ticker value={r.price} format={price} className="text-[15px] font-semibold" />
                    <Change value={r.change24hPct} className="block text-[12px]">
                      {r.change24hPct == null ? "—" : pct(r.change24hPct)}
                    </Change>
                  </div>
                </div>
                <div className="mt-3">
                  <Sparkline
                    points={sparks.data?.[r.symbol]}
                    width={280}
                    height={44}
                    className="h-[44px] w-full"
                    empty={sparks.data ? "No 24h line yet" : <span className="skeleton block h-[2px] w-24" />}
                    title={`${r.symbol}: 24 hours of prices`}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-faint">
                  <span>{r.sector ?? "xStock"}</span>
                  <span className="num">{r.liquidityUsd != null ? `${compactUsd(r.liquidityUsd)} liquidity` : ""}</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}

type SortKey = "market" | "mark" | "change" | "funding" | "lev" | "venues";
const CLASSES = [
  { value: null, label: "All" },
  { value: "crypto", label: "Crypto" },
  { value: "equities", label: "Stocks" },
  { value: "commodities", label: "Commodities" },
] as const;

function Perps() {
  const perps = usePerps();
  const [cls, setCls] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "venues", dir: -1 });
  const rows = useMemo(
    () => (perps.data?.rows ?? []).map((r) => ({ ...r, change: (r as { change24hPct?: number | null }).change24hPct ?? null })),
    [perps.data],
  );
  const s = q.trim().toLowerCase();
  const val = (r: (typeof rows)[number], k: SortKey): number | string => {
    const p: PerpRow = r.row;
    if (k === "market") return p.market;
    if (k === "mark") return p.markPrice ?? -Infinity;
    if (k === "change") return r.change ?? -Infinity;
    if (k === "funding") return p.funding?.eightHourRatePercent ?? -Infinity;
    if (k === "lev") return p.maxLeverage;
    return r.venues.length;
  };
  const shown = rows
    .filter((r) => (!cls || r.row.assetClass === cls) && (!s || `${r.row.market} ${r.row.name ?? ""}`.toLowerCase().includes(s)))
    .sort((a, b) => {
      const x = val(a, sort.key);
      const y = val(b, sort.key);
      return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * sort.dir || b.venues.length - a.venues.length;
    });
  const head = (k: SortKey, label: string, right = false) => (
    <th className={cx("px-3 font-normal", right && "text-right")} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => setSort((o) => ({ key: k, dir: o.key === k ? ((o.dir * -1) as 1 | -1) : k === "market" ? 1 : -1 }))}
        className={cx("inline-flex h-9 items-center gap-1 hover:text-ink", sort.key === k && "text-ink")}
      >
        {label}
        {sort.key === k && <Icon name="chevronDown" size={11} className={cx("transition-transform", sort.dir === 1 && "rotate-180")} />}
      </button>
    </th>
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scroll -mx-3 flex max-w-full items-center gap-1.5 overflow-x-auto px-3 py-1">
          {CLASSES.map((c) => (
            <Chip key={c.label} on={cls === c.value} onClick={() => setCls(c.value)}>
              {c.label} <span className="num text-faint">{c.value ? rows.filter((r) => r.row.assetClass === c.value).length : rows.length || ""}</span>
            </Chip>
          ))}
        </div>
        <div className="ml-auto w-full sm:w-auto">
          <Search value={q} onChange={setQ} label="Search perps" />
        </div>
      </div>
      {perps.data?.errors?.length ? (
        <p className="mb-2 text-[12px] text-warn">
          Not answering now: {perps.data.errors.map((e) => e.venue).join(", ")}.
        </p>
      ) : null}
      {perps.error && !perps.data ? (
        <div className="rounded-panel bg-panel">
          <Failure error={perps.error} onRetry={perps.reload} />
        </div>
      ) : !perps.data ? (
        <div className="space-y-1.5 rounded-panel bg-panel p-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-panel bg-panel">
          <Empty art="cat-perps" title="No perp matches" action={{ label: "Clear filters", onClick: () => (setQ(""), setCls(null)) }} />
        </div>
      ) : (
        <>
          {/* Phones: one card per market. */}
          <ul className="space-y-2 md:hidden">
            {shown.slice(0, 80).map((r, i) => (
              <li key={r.row.market} className="rise-in" style={{ ["--i" as string]: i }}>
                <Link href={marketHref("perps", r.row.market)} className="flex items-center gap-3 rounded-[14px] bg-panel p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-semibold">{r.row.market}</span>
                      <span className="rounded bg-white/[0.06] px-1 text-[10px] text-mute">{r.row.maxLeverage}×</span>
                    </div>
                    <div className="mt-1">
                      <VenueStack venues={r.venues} size={14} max={5} />
                    </div>
                  </div>
                  <div className="text-right">
                    <Ticker value={r.row.markPrice} format={price} className="text-[14px] font-semibold" />
                    <Change value={r.change} className="block text-[12px]">
                      {r.change == null ? "—" : pct(r.change)}
                    </Change>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="scroll hidden overflow-x-auto rounded-panel bg-panel md:block">
            <table className="w-full min-w-[860px] text-[12px]">
              <thead className="sticky top-0 bg-panel text-left text-mute">
                <tr className="border-b border-line">
                  {head("market", "Market")}
                  {head("mark", "Mark", true)}
                  {head("change", "24h", true)}
                  {head("funding", "Funding 8h", true)}
                  {head("lev", "Max leverage", true)}
                  <th className="px-3 text-right font-normal">Taker fee</th>
                  {head("venues", "Venues")}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const f = r.row.funding?.eightHourRatePercent;
                  return (
                    <tr key={r.row.market} className={cx("relative h-11 border-b border-line hover:bg-hover", i < 14 && "rise-in")} style={{ ["--i" as string]: i }}>
                      <td className="px-3">
                        <Link href={marketHref("perps", r.row.market)} className="flex items-center gap-2 font-semibold hover:underline">
                          {r.row.market}
                          <span className="max-w-[160px] truncate font-normal text-mute">{r.row.name}</span>
                        </Link>
                      </td>
                      <td className="px-3 text-right">
                        <Ticker value={r.row.markPrice} format={price} className="justify-end" />
                      </td>
                      <td className="px-3 text-right">
                        <Change value={r.change}>{r.change == null ? "—" : pct(r.change)}</Change>
                      </td>
                      <td className="px-3 text-right">
                        <Change value={f ?? null}>{f == null ? "—" : `${f.toFixed(4)}%`}</Change>
                      </td>
                      <td className="num px-3 text-right">{r.row.maxLeverage}×</td>
                      <td className="num px-3 text-right text-ink-2">{r.row.takerFeeRate != null ? `${(r.row.takerFeeRate * 100).toFixed(3)}%` : "—"}</td>
                      <td className="px-3">
                        <VenueStack venues={r.venues} size={16} max={6} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-faint">
            {shown.length} markets. Funding is paid every 8 hours between longs and shorts.
          </p>
        </>
      )}
    </>
  );
}

export default function MarketsPage() {
  const { kind } = useParams<{ kind: string }>();
  const router = useRouter();
  useEffect(() => {
    if (kind === "memes") router.replace("/trenches");
  }, [kind, router]);
  const title = kind === "stocks" ? "xStocks" : kind === "perps" ? "Perps" : null;
  if (!title)
    return kind === "memes" ? (
      <p className="p-6 text-[12px] text-mute">Taking you to Trenches…</p>
    ) : (
      <Empty className="min-h-[50vh]" icon="alert" title="No such market list" action={{ label: "Back to Discover", href: "/" }} />
    );
  return (
    <div className="mx-auto w-full max-w-[1400px] px-3 py-4 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <img src={`/art/scenes/cat-${kind}.png`} alt="" width={48} height={48} className="float pop-in h-12 w-12 object-contain" />
        <h1 className="text-[20px] font-semibold tracking-tight">{title}</h1>
        <p className="text-[12px] text-mute">{kind === "stocks" ? "Real company shares as Solana tokens." : "Every Solana perp in one table."}</p>
        <Link href={kind === "stocks" ? "/m/perps" : "/m/stocks"} className="ml-auto text-[12px] text-peri hover:underline">
          {kind === "stocks" ? "See perps" : "See xStocks"}
        </Link>
      </div>
      {kind === "stocks" ? <Stocks /> : <Perps />}
    </div>
  );
}
