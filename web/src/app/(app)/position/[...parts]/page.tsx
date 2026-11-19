"use client";
/**
 * One position, `/position/<venue>/<market>?owner=&side=` or one booked trade, `/position/fill/<signature>`
 * (2026-11-19): the phone's `src/position/PositionPage.tsx` laid out as Hyperliquid lays out a position, the chart wide
 * on the left with the entry, live and liquidation lines on it, and the result, the details and the actions on the right.
 *
 * Two sources, one shape (`fromVenue`, `fromFill` in `@/lib/social`): a venue's own position read for any wallet
 * (positions on Solana venues are public), polled every fifteen seconds while open; or one of your booked fills. Every
 * figure is the venue's or the fill's; one nothing reported says "Not reported". Copy trade opens the real perps ticket
 * for the market, with the side and leverage to match named above it, at your own size.
 */
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { PerpTicket } from "@/components/PerpTicket";
import { VenueLogo } from "@/components/VenueLogo";
import { Empty, Failure, Skeleton, TokenAvatar, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { Page, PersonAvatar, Pill, PillLink, BackButton } from "@/components/social/parts";
import { PositionChart } from "@/components/social/PositionChart";
import { useAuth } from "@/lib/auth";
import { pct, price, shortAddress, signedUsd, units, usd } from "@/lib/format";
import { chartDays, fromFill, fromVenue, heldFor, holdWindow, liqDistance, parsePositionPath, personName, roiOf, type PositionView, type Profile } from "@/lib/social";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

const LIVE_MS = 15_000;
const when = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function PositionInner() {
  const { parts } = useParams<{ parts: string[] }>();
  const search = useSearchParams();
  const { address } = useAuth();
  const path = parsePositionPath(parts ?? []);
  const fillMode = path?.kind === "fill";
  const owner = fillMode ? address : search.get("owner") || address;
  const side = search.get("side");
  const mine = !!address && owner === address;

  const fill = useApi(fillMode ? `social:fill:${path.signature}` : null, () => social.fill((path as { signature: string }).signature), { staleMs: 60_000 });
  const venue = fillMode ? (fill.data?.kind === "perps" ? fill.data.venue : "") : path?.kind === "venue" ? path.venue : "";
  const book = useApi(venue && owner ? `social:book:${venue}:${owner}` : null, () => social.venuePositions(venue, owner!), { refreshMs: LIVE_MS, staleMs: 5_000 });
  const venues = useApi("perps:venues", xorr.perpVenues, { staleMs: 600_000 });
  const venueLabel = (id: string) => venues.data?.venues.find((v) => v.id === id)?.label ?? id;

  const market = fillMode ? fill.data?.market : path?.kind === "venue" ? path.market : undefined;
  const raw = book.data?.positions.find((p) => p.market === market && (!side || p.side.toLowerCase() === side.toLowerCase()));
  const view: PositionView | null = useMemo(() => {
    if (fillMode) {
      if (!fill.data) return null;
      const v = fromFill(fill.data);
      if (raw && fill.data.kind === "perps" && v.status === "filled") {
        const live = fromVenue(fill.data.venue, raw);
        return { ...live, openedAt: live.openedAt ?? v.openedAt, marginUsd: live.marginUsd ?? v.marginUsd, leverage: live.leverage ?? v.leverage, signature: v.signature };
      }
      return v;
    }
    return raw && path?.kind === "venue" ? fromVenue(path.venue, raw) : null;
  }, [fillMode, fill.data, raw, path]);

  if (!path)
    return <Empty art="search" title="No position at this address" detail="A position page is /position/<venue>/<market>, or /position/fill/<signature> for one of your trades." action={{ label: "Your portfolio", href: "/portfolio" }} />;

  const loading = fillMode ? fill.loading && !fill.data : book.loading && !book.data;
  const error = fillMode ? fill.error : book.error;
  const base = view?.base ?? (market ? market.replace(/[-/].*$/, "").toUpperCase() : null);
  const perp = view ? view.side !== null : !fillMode;

  return (
    <>
      <Header base={base} perp={perp} market={market ?? null} venue={view?.venue ?? venue} venueLabel={venueLabel(view?.venue ?? venue)} owner={mine ? null : owner} />
      {loading ? (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Skeleton className="h-[420px] rounded-panel" />
          <div className="space-y-3">
            <Skeleton className="h-[180px] rounded-panel" />
            <Skeleton className="h-[260px] rounded-panel" />
          </div>
        </div>
      ) : error && !view ? (
        <Failure error={error} onRetry={fillMode ? fill.reload : book.reload} />
      ) : fillMode && fill.data === null ? (
        <Empty art="search" title="No trade with that signature in this wallet" detail="A booked trade opens here from its signature, for the wallet that made it." action={{ label: "Your portfolio", href: "/portfolio" }} />
      ) : !view ? (
        <Empty
          art="empty-positions"
          title="No open position here"
          detail={`${venueLabel(venue)} reports no open ${market ?? ""} position for ${mine ? "your wallet" : shortAddress(owner)} right now. It may have closed.`}
          action={{ label: base ? `Trade ${base}` : "Discover", href: base ? `/m/perps/${encodeURIComponent(base)}` : "/" }}
        />
      ) : (
        <Body v={view} mine={mine} venueLabel={venueLabel(view.venue)} owner={owner} />
      )}
    </>
  );
}

function Header({ base, perp, market, venue, venueLabel, owner }: { base: string | null; perp: boolean; market: string | null; venue: string; venueLabel: string; owner: string | null }) {
  const who = useApi<Profile | null>(owner ? `social:person:${owner}` : null, () => social.person(owner!), { staleMs: 300_000 });
  return (
    <div className="flex min-h-[60px] flex-wrap items-center gap-3">
      <BackButton fallback="/portfolio" />
      {base ? <TokenAvatar name={base} size={42} badge={venue ? <VenueLogo venue={venue} size={14} round /> : undefined} /> : null}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[20px] font-semibold tracking-[-0.015em]">{!base ? "Trade" : perp ? `${base}-PERP` : market}</h1>
        <div className="flex items-center gap-1.5 text-[12px] text-mute">
          {venue ? <VenueLogo venue={venue} size={13} round /> : null}
          {venue ? venueLabel : " "}
        </div>
      </div>
      {owner && (
        <Link href={`/u/${owner}`} className="inline-flex h-10 items-center gap-2 rounded-full bg-chip pl-1 pr-3.5 text-[12px] transition-colors hover:bg-[#26272a]" title={owner}>
          <PersonAvatar wallet={owner} avatar={who.data?.avatar} size={32} />
          <span className="max-w-[160px] truncate font-medium">{personName(who.data, owner)}</span>
        </Link>
      )}
    </div>
  );
}

function Body({ v, mine, venueLabel, owner }: { v: PositionView; mine: boolean; venueLabel: string; owner: string | null }) {
  const now = useNow();
  const [copying, setCopying] = useState(false);
  const open = v.status === "open";
  const perp = v.side !== null;
  const roi = roiOf(v);
  const tone = v.pnlUsd == null ? "text-ink" : v.pnlUsd >= 0 ? "text-up" : "text-down";
  const lev = v.leverage != null ? `${Math.round(v.leverage * 10) / 10}×` : v.cross ? "cross" : null;
  const sideText = perp ? [v.side === "long" ? "Long" : "Short", lev].filter(Boolean).join(" ") : v.status === "closed" ? "Sold" : "Bought";
  const dist = open ? liqDistance(v) : null;
  const heading = v.source === "fill" && v.pnlUsd == null ? (v.status === "closed" ? "Closed at" : "Filled") : open ? (mine ? "Profit if you close now" : "Profit now") : "Closed profit";
  const figure =
    v.pnlUsd != null ? signedUsd(v.pnlUsd) : v.source === "fill" ? (v.sizeUsd != null ? usd(v.sizeUsd) : v.exit != null ? price(v.exit) : v.entry != null ? price(v.entry) : "—") : "—";

  const details: [string, React.ReactNode, ("ink" | "mute" | "up" | "down")?][] = [
    ["Entry price", v.entry != null ? price(v.entry) : "Not reported", v.entry != null ? "ink" : "mute"],
    ...(v.exit != null ? [["Exit price", price(v.exit)] as [string, React.ReactNode]] : open ? [["Live price", v.mark != null ? price(v.mark) : "Not reported", v.mark != null ? "ink" : "mute"] as [string, React.ReactNode, "ink" | "mute"]] : []),
    [
      "Size",
      v.sizeUsd != null ? `${usd(v.sizeUsd)}${v.units != null ? ` · ${units(v.units, v.units >= 100 ? 2 : 4)} ${v.base}` : ""}` : v.units != null ? `${units(v.units)} ${v.base}` : "Not reported",
      v.sizeUsd != null || v.units != null ? "ink" : "mute",
    ],
    ...(perp
      ? ([
          ["Margin", v.marginUsd != null ? usd(v.marginUsd) : v.cross ? "Cross · the whole account" : "Not reported", v.marginUsd != null ? "ink" : "mute"],
          ["Leverage", v.leverage != null ? `${Math.round(v.leverage * 10) / 10}× ${v.side}` : v.cross ? "Cross" : "Not reported", v.leverage != null ? (v.side === "long" ? "up" : "down") : "mute"],
        ] as [string, React.ReactNode, "ink" | "mute" | "up" | "down"][])
      : []),
    ...(open && perp ? [["Liquidation price", v.liq != null ? `${price(v.liq)}${dist != null ? ` · ${dist.toFixed(1)}% away` : ""}` : "None reported", v.liq != null ? "down" : "mute"] as [string, React.ReactNode, "down" | "mute"]] : []),
    ...(v.openedAt != null ? [["Opened", when(v.openedAt)] as [string, React.ReactNode]] : []),
    ...(v.closedAt != null ? [["Closed", when(v.closedAt)] as [string, React.ReactNode]] : []),
    ...(v.openedAt != null && v.source === "venue" ? [[open ? "Open for" : "Held for", heldFor((v.closedAt ?? now) - v.openedAt)] as [string, React.ReactNode]] : []),
    ...(v.openedAt == null && v.closedAt == null ? [["Opened", `Not reported by ${venueLabel}`, "mute"] as [string, React.ReactNode, "mute"]] : []),
    ["Fees", v.feesUsd != null ? usd(v.feesUsd) : "Not reported", v.feesUsd != null ? "ink" : "mute"],
  ];

  return (
    <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-3">
        <ChartPanel v={v} />
        <section className="overflow-hidden rounded-panel bg-panel">
          <h2 className="px-4 pt-4 text-[14px] font-semibold">Details</h2>
          <dl className="mt-2 grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
            {details.map(([k, val, t = "ink"], i) => (
              <div key={k} className={cx("flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5", "sm:border-t sm:border-line", i % 2 === 0 && "sm:border-r")}>
                <dt className="text-[13px] text-mute">{k}</dt>
                <dd className={cx("num min-w-0 truncate text-right text-[13px] font-medium", t === "mute" ? "text-mute" : t === "up" ? "text-up" : t === "down" ? "text-down" : "text-ink")}>{val}</dd>
              </div>
            ))}
            <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5 sm:border-t sm:border-line">
              <dt className="text-[13px] text-mute">Venue</dt>
              <dd className="flex items-center gap-1.5 text-[13px] font-medium">
                <VenueLogo venue={v.venue} size={16} round />
                {venueLabel}
              </dd>
            </div>
            {v.signature && (
              <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5 sm:border-t sm:border-l sm:border-line">
                <dt className="text-[13px] text-mute">Receipt</dt>
                <dd>
                  <a href={`https://solscan.io/tx/${v.signature}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-peri hover:underline">
                    On Solana <Icon name="external" size={12} />
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <aside className="min-w-0 space-y-3">
        {/* The result */}
        <section className={cx("relative overflow-hidden rounded-panel p-5", v.pnlUsd == null ? "bg-panel" : v.pnlUsd >= 0 ? "bg-up/[0.08]" : "bg-down/[0.08]")}>
          {v.pnlUsd != null && v.pnlUsd !== 0 && (
            <img src={`/art/scenes/${v.pnlUsd > 0 ? "win" : "loss"}.png`} alt="" width={96} height={96} className="pointer-events-none absolute right-3 top-3 h-24 w-24 object-contain" />
          )}
          <div className="flex flex-wrap gap-2">
            <span className={cx("inline-flex h-7 items-center rounded-[8px] px-2.5 text-[12px] font-semibold", v.side === "long" ? "bg-up/12 text-up" : v.side === "short" ? "bg-down/12 text-down" : "bg-raise text-ink")}>{sideText}</span>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-raise px-2.5 text-[12px] font-semibold">
              {open && <span className="live-dot h-[7px] w-[7px] rounded-full bg-up" aria-hidden />}
              {open ? "Open" : v.status === "closed" ? "Closed" : "Filled"}
            </span>
          </div>
          <p className="mt-4 text-[12px] text-mute">{heading}</p>
          <p className={cx("num mt-0.5 text-[36px] font-semibold leading-tight tracking-[-0.03em]", tone)}>{figure}</p>
          <p className={cx("mt-1 text-[12px]", roi ? tone : "text-mute")}>
            {roi ? `${pct(roi.pct)} ROI · on ${roi.basis}${open ? " · live" : ""}` : v.source === "fill" ? "One transaction; the venue keeps the running profit" : "The venue reports no profit for this position"}
          </p>
        </section>

        {/* The actions */}
        <section className="rounded-panel bg-panel p-4">
          {mine && open && perp ? (
            <>
              <div className="flex items-center gap-3">
                <img src="/art/scenes/stop-loss.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" />
                <p className="text-[12px] leading-relaxed text-mute">Close, or set a take-profit and stop-loss, from the {v.base} market’s order ticket.</p>
              </div>
              <PillLink href={`/m/perps/${encodeURIComponent(v.base)}`} className="mt-3 w-full">
                Manage on the {v.base} market
              </PillLink>
            </>
          ) : (
            <>
              {perp && !copying && (
                <Pill className="w-full" icon="copy" onClick={() => setCopying(true)}>
                  Copy trade
                </Pill>
              )}
              {perp && copying && (
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-[14px] font-semibold">Copy this trade</h2>
                    <button type="button" onClick={() => setCopying(false)} aria-label="Close the copy ticket" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-mute">
                    To match: <b className={v.side === "long" ? "text-up" : "text-down"}>{v.side === "long" ? "Long" : "Short"}</b>
                    {v.leverage != null ? (
                      <>
                        {" "}
                        at <b className="text-ink">{Math.round(v.leverage * 10) / 10}×</b>
                      </>
                    ) : null}
                    {v.entry != null ? ` (they entered at ${price(v.entry)})` : ""}. Pick the same side and leverage below, at your own size and today’s price.
                  </p>
                  <div className="-mx-4 mt-1 border-t border-line">
                    <PerpTicket market={v.base} />
                  </div>
                </div>
              )}
              <PillLink href={perp ? `/m/perps/${encodeURIComponent(v.base)}` : `/m/stocks/${encodeURIComponent(v.market)}`} kind={perp ? "grey" : "primary"} className="mt-2 w-full">
                Trade {v.base}
              </PillLink>
              {!mine && v.source === "venue" && (
                <p className="mt-3 text-[11px] leading-relaxed text-faint">
                  A public {venueLabel} position{owner ? ` of ${shortAddress(owner)}` : ""}, read from the venue. Copying opens the same side and leverage at today’s price, with your own size, from your own wallet.
                </p>
              )}
            </>
          )}
        </section>
      </aside>
    </div>
  );
}

function ChartPanel({ v }: { v: PositionView }) {
  const now = useNow();
  // The window is chosen once a minute so a tick does not refetch the candles.
  const minute = Math.floor((now || 0) / 60_000) * 60_000;
  const days = chartDays(v.openedAt, v.closedAt, minute);
  const candles = useApi(`social:ohlc:${v.base}:${days}`, () => social.ohlc(v.base, days), { refreshMs: 60_000, staleMs: 30_000 });
  const rows = useMemo(() => holdWindow(candles.data?.rows ?? [], v.openedAt, v.closedAt, minute), [candles.data, v.openedAt, v.closedAt, minute]);
  const span = rows.length > 1 ? rows.at(-1)![0] - rows[0]![0] : 0;
  const pnlTone = v.pnlUsd == null ? "bg-ink" : v.pnlUsd >= 0 ? "bg-up" : "bg-down";
  return (
    <section className="overflow-hidden rounded-panel bg-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
        <h2 className="text-[14px] font-semibold">On the chart</h2>
        {rows.length > 1 && (
          <span className="text-[12px] text-mute">
            {rows.length} candles · {heldFor(span)} · {v.base} price
          </span>
        )}
      </div>
      <div className="mt-3">
        {candles.loading && !candles.data ? (
          <Skeleton className="mx-4 mb-4 h-[360px] rounded-[12px]" />
        ) : candles.error && !candles.data ? (
          <Failure error={candles.error} onRetry={candles.reload} compact className="mx-4 mb-4" />
        ) : rows.length < 2 ? (
          <p className="px-4 pb-6 pt-2 text-[13px] text-mute">No price history for {v.base} over this window.</p>
        ) : (
          <PositionChart rows={rows} p={{ side: v.side, entry: v.entry, exit: v.exit, mark: v.mark, liq: v.status === "open" ? v.liq : null, openedAt: v.openedAt, closedAt: v.closedAt, pnl: v.pnlUsd }} className="h-[300px] w-full sm:h-[380px]" />
        )}
      </div>
      {rows.length > 1 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-line px-4 py-3 text-[12px]">
          {v.entry != null && <Key className="bg-lavender" text={`Entry ${price(v.entry)}`} />}
          {v.exit != null ? <Key className={pnlTone} text={`Exit ${price(v.exit)}`} /> : v.mark != null ? <Key className={pnlTone} text={`Now ${price(v.mark)}`} dashed /> : null}
          {v.status === "open" && v.liq != null && <Key className="bg-down" text={`Liq. ${price(v.liq)}`} dashed />}
          <span className="ml-auto text-faint">Index price candles</span>
        </div>
      )}
    </section>
  );
}

function Key({ className, text, dashed }: { className: string; text: string; dashed?: boolean }) {
  return (
    <span className="num inline-flex items-center gap-2 text-ink-2">
      <span className={cx("h-[2px] w-4 rounded", className, dashed && "opacity-70 [mask-image:repeating-linear-gradient(90deg,#000_0_4px,transparent_4px_6px)]")} aria-hidden />
      {text}
    </span>
  );
}

export default function PositionPage() {
  return (
    <Page width={1320}>
      <Suspense>
        <PositionInner />
      </Suspense>
    </Page>
  );
}
