"use client";
/**
 * One prediction market and its Yes/No ticket, laid out as Polymarket lays out a market: the question and its chance,
 * the chance over time, the event's other outcomes with their own Yes/No, the market's rules and facts, and the ticket
 * on the right with what a win pays.
 *
 * Prices are cents (Jupiter's micro-USD converted as `lib/prices.ts` does). The chance history is Triad's own fills on
 * Solana (`/predict/triad/history`); the other venues serve none, and the page says so. An order is prepared on the
 * executor with the venue's eligibility accepted on this device, signed in the wallet, and sent, as every other order.
 * The venue's compliance notice (`/predict/:venue/compliance`) is shown first.
 */
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, CopyButton, Empty, Failure, InfoTip, Skeleton, Tabs, Ticker, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { execute, type Outcome } from "@/lib/execute";
import { compactUsd, duration, shortAddress } from "@/lib/format";
import { cents, jupiterCents } from "@/lib/prices";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { VENUE_LABEL } from "@/lib/predict";
import { THEME } from "@/lib/theme";
import { xorr } from "@/lib/xorr";
import { OddsBar } from "@/components/OddsBar";
import { PredictionHoldings } from "@/components/PredictionHoldings";
import { PositionActions } from "@/components/PositionActions";
import { VenueLogo } from "@/components/VenueLogo";

type Venue = "jupiter" | "pmamm" | "triad" | "world";
type Window = "1d" | "1w" | "1m" | "all";
type OutcomeRow = { market: string; title: string; yes: number | null; no: number | null; tradable: boolean; volume: number | null };
type MarketView = {
  name: string;
  event: string | null;
  eventTitle: string | null;
  category: string | null;
  yes: number | null;
  no: number | null;
  yesLabel: string | null;
  noLabel: string | null;
  tradable: boolean;
  status: string;
  liquidity: number | null;
  volume: number | null;
  feeBps: number | null;
  startsAt: number | null;
  endsAt: number | null;
  address: string | null;
  outcomes: OutcomeRow[];
};

const num = (v: string | number | null | undefined) => {
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};
/** Line colours for the event's outcomes: the accent, then the phone's whites and greys (green and red stay for sides). */
const SERIES = [THEME.ink, THEME.second, THEME.third, "#d4d4d8"];

async function loadMarket(venue: Venue, market: string, devnet: boolean): Promise<MarketView> {
  const blank = { event: null, eventTitle: null, category: null, yesLabel: null, noLabel: null, volume: null, feeBps: null, startsAt: null, endsAt: null, address: null, outcomes: [] };
  if (venue === "jupiter") {
    const r = await xorr.jupiterMarket(market);
    return { ...blank, name: r.title ?? r.question ?? market, yes: jupiterCents(r.pricing?.buyYesPriceUsd), no: jupiterCents(r.pricing?.buyNoPriceUsd), tradable: r.tradable === true, status: r.status, liquidity: null };
  }
  if (venue === "triad") {
    const r = await xorr.triadMarket(market);
    const yl = num(r.yesLiquidityUsdc);
    const nl = num(r.noLiquidityUsdc);
    return {
      name: r.question,
      event: r.event ?? null,
      eventTitle: r.eventTitle ?? null,
      category: r.category ?? null,
      yes: r.yesCents,
      no: r.noCents,
      yesLabel: r.yesLabel ?? null,
      noLabel: r.noLabel ?? null,
      tradable: r.tradable,
      status: r.resolved ? "resolved" : "open",
      liquidity: yl != null && nl != null ? yl + nl : null,
      volume: num(r.volumeUsdc),
      feeBps: r.feeBps ?? null,
      startsAt: r.startTs ? r.startTs * 1000 : null,
      endsAt: r.endTs ? r.endTs * 1000 : null,
      address: r.address ?? null,
      outcomes: (r.outcomes ?? []).map((o) => ({ market: o.market, title: o.title, yes: o.yesCents, no: o.noCents, tradable: o.tradable, volume: num(o.volumeUsd) })),
    };
  }
  if (venue === "world") {
    const r = await xorr.worldMarket(market);
    return { ...blank, name: r.title, yes: r.yesCents, no: r.noCents, tradable: false, status: "read-only", liquidity: num(r.lockedCash), address: r.market };
  }
  const r = await xorr.pmammMarket(market, devnet);
  return { ...blank, name: r.name, yes: r.yesCents, no: r.noCents, tradable: r.tradable, status: r.resolved ? "resolved" : "open", liquidity: r.effectiveLiquidityUsdc, address: r.market };
}

function fmtDate(ms: number) {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * The chance over time, one stepped line per outcome (a mark holds until the next fill moves it), with a crosshair
 * that reads every line at the hovered moment.
 */
function ChanceChart({ series, names }: { series: { id: string; marks: [number, number][] }[]; names: Record<string, string> }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 240;
  const all = series.flatMap((s) => s.marks);
  if (all.length === 0) return null;
  const t0 = Math.min(...all.map((m) => m[0]));
  const t1 = Math.max(...all.map((m) => m[0]), t0 + 1);
  const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const y = (v: number) => H - (Math.max(0, Math.min(100, v)) / 100) * H;
  const valueAt = (marks: [number, number][], t: number) => {
    let v: number | null = null;
    for (const [mt, mv] of marks) {
      if (mt > t) break;
      v = mv;
    }
    return v;
  };
  const tHover = hover == null ? null : t0 + (hover / W) * (t1 - t0);
  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
        {series.map((s, i) => {
          const v = tHover == null ? s.marks[s.marks.length - 1]?.[1] ?? null : valueAt(s.marks, tHover);
          return (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
              <span className="max-w-[160px] truncate text-ink-2">{names[s.id] ?? s.id}</span>
              <span className="num font-semibold">{v == null ? "—" : `${v.toFixed(1)}%`}</span>
            </span>
          );
        })}
        {tHover != null && <span className="num ml-auto text-faint">{fmtDate(tHover * 1000)}</span>}
      </div>
      {/* The lines stop short of the right edge, so the percent labels never sit on them. */}
      <div className="relative pr-10">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-[220px] w-full touch-none sm:h-[260px]"
          role="img"
          aria-label="Chance over time"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {[25, 50, 75].map((g) => (
            <line key={g} x1="0" x2={W} y1={y(g)} y2={y(g)} stroke="rgb(255 255 255 / 0.06)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
          ))}
          {series.map((s, i) => {
            if (s.marks.length === 0) return null;
            let d = `M${x(s.marks[0]![0])},${y(s.marks[0]![1])}`;
            for (let k = 1; k < s.marks.length; k++) d += `H${x(s.marks[k]![0])}V${y(s.marks[k]![1])}`;
            d += `H${W}`;
            return <path key={s.id} d={d} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth={i === 0 ? 2.2 : 1.6} vectorEffect="non-scaling-stroke" />;
          })}
          {hover != null && <line x1={hover} x2={hover} y1="0" y2={H} stroke="rgb(255 255 255 / 0.25)" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex flex-col justify-between py-0 text-[10px] text-faint">
          {[100, 75, 50, 25, 0].map((g) => (
            <span key={g} className="num -translate-y-1/2 pl-1 first:translate-y-0 last:-translate-y-full">
              {g}%
            </span>
          ))}
        </div>
      </div>
      <div className="num mt-1 flex justify-between pr-10 text-[10px] text-faint">
        <span>{fmtDate(t0 * 1000)}</span>
        <span>{fmtDate(t1 * 1000)}</span>
      </div>
    </div>
  );
}

function History({ venue, ids, names }: { venue: Venue; ids: string[]; names: Record<string, string> }) {
  const [win, setWin] = useState<Window>("all");
  const key = venue === "triad" && ids.length ? `predict:history:${ids.join(",")}:${win}` : null;
  const h = useApi(key, () => xorr.predictHistory(ids, win), { staleMs: 120_000, refreshMs: 120_000 });
  const series = useMemo(() => ids.map((id) => ({ id, marks: h.data?.series[id]?.marks ?? [] })).filter((s) => s.marks.length > 0), [ids, h.data]);
  return (
    <section className="rounded-[18px] bg-panel p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold">Chance over time</h2>
        {venue === "triad" && (
          <Tabs
            kind="pill"
            value={win}
            onChange={setWin}
            items={[
              { value: "1d", label: "1D" },
              { value: "1w", label: "1W" },
              { value: "1m", label: "1M" },
              { value: "all", label: "All" },
            ]}
          />
        )}
      </div>
      {venue !== "triad" ? (
        <p className="py-8 text-center text-[12px] text-mute">No chance history from {VENUE_LABEL[venue]}</p>
      ) : h.error && !h.data ? (
        <Failure error={h.error} compact onRetry={h.reload} />
      ) : !h.data ? (
        <Skeleton className="h-[240px] rounded-xl" />
      ) : series.length === 0 ? (
        <p className="py-8 text-center text-[12px] text-mute">
          {h.data.pending.length ? "Reading trades from Solana…" : "No fills in this window"}
        </p>
      ) : (
        <>
          <div key={win} className="draw-in">
            <ChanceChart series={series} names={names} />
          </div>
          {/* The server's source line: its short label shows, the rest of the sentence sits behind an info tip. */}
          <p className="mt-2 flex items-center gap-1 text-[11px] text-faint">
            {h.data.source.includes(":") ? (
              <>
                {h.data.source.split(":")[0]}
                <InfoTip label="About this line" align="left">{h.data.source}</InfoTip>
              </>
            ) : (
              h.data.source
            )}
          </p>
        </>
      )}
    </section>
  );
}

function Detail() {
  const params = useParams<{ venue: string; market: string }>();
  const search = useSearchParams();
  const source = search.get("source");
  const venue = (["jupiter", "pmamm", "triad", "world"] as const).find((v) => v === params.venue) ?? "pmamm";
  const market = decodeURIComponent(params.market);
  const auth = useAuth();
  const now = useNow();
  const devnetPreview = venue === "pmamm" && source === "xorr";
  const m = useApi(`predict:market:${venue}:${market}:${devnetPreview}`, () => loadMarket(venue, market, devnetPreview), { refreshMs: 30_000 });
  const [accepted, setAccepted] = useState(false);
  const compliance = useApi(`predict:compliance:${venue}:${accepted}`, () => xorr.compliance(venue, accepted));
  const [side, setSide] = useState<"yes" | "no">(search.get("side") === "no" ? "no" : "yes");
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const d = m.data;

  async function place() {
    setBusy(true);
    setProblem(null);
    setOutcome(null);
    try {
      const p = await xorr.prepare({ kind: "predict", venue, market, action: side, amount, ...(devnetPreview ? { cluster: "devnet" } : {}), slippageBps: 100 }, accepted);
      setOutcome(await execute(p, auth, accepted));
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  const yesName = d?.yesLabel ?? "Yes";
  const noName = d?.noLabel ?? "No";
  const price = side === "yes" ? d?.yes : d?.no;
  const amt = Number(amount);
  // At the quoted price, before the venue's fee: the venue's own fill decides the exact count.
  const shares = price && amt > 0 ? amt / (price / 100) : null;
  const blocked =
    auth.cannotSign ??
    (!d?.tradable ? "This market is not open for trading." : !accepted ? "Accept the venue's eligibility terms first." : null);

  // The chart draws this market and, in an event, the likeliest other outcomes beside it (the route reads up to 8).
  const chartIds = useMemo(() => {
    if (!d) return [];
    const others = [...d.outcomes].filter((o) => o.market !== market).sort((a, b) => (b.yes ?? -1) - (a.yes ?? -1));
    return [market, ...others.slice(0, 3).map((o) => o.market)];
  }, [d, market]);
  const names = useMemo(() => Object.fromEntries([[market, d?.name ?? market], ...(d?.outcomes ?? []).map((o) => [o.market, o.title])]), [d, market]);
  const outcomes = useMemo(() => [...(d?.outcomes ?? [])].sort((a, b) => (b.yes ?? -1) - (a.yes ?? -1)), [d]);

  return (
    <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-3 px-3 py-4 pb-[80px] lg:grid-cols-[minmax(0,1fr)_360px] lg:px-5 lg:pb-4">
      <div className="rise-in min-w-0 space-y-3">
        <section className="rounded-[18px] bg-panel p-4 sm:p-5">
          <Link href="/predict" className="mb-3 inline-flex h-11 items-center gap-1 sm:h-8 rounded-full pr-2 text-[12px] text-mute hover:text-ink">
            <Icon name="chevronLeft" size={12} /> Predict
          </Link>
          {m.error && !d ? (
            <Failure error={m.error} onRetry={m.reload} />
          ) : !d ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Skeleton className="h-14 w-14 rounded-[14px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-6 w-3/4" />
                </div>
              </div>
              <Skeleton className="h-10 w-40" />
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] bg-raise">
                  {devnetPreview ? <Icon name="target" size={24} className="text-ink" /> : <VenueLogo venue={venue} size={32} round />}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-mute">
                    <span>{devnetPreview ? "XORR Markets" : VENUE_LABEL[venue]}</span>
                    {d.category && <span className="capitalize">· {d.category}</span>}
                    {d.eventTitle && <span className="truncate">· {d.eventTitle}</span>}
                  </p>
                  <h1 className="mt-0.5 text-[20px] font-semibold leading-tight sm:text-[24px]">{d.name}</h1>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
                <div>
                  <Ticker value={d.yes == null ? null : Math.round(d.yes)} format={(n) => `${n}%`} className="text-[34px] font-semibold leading-none text-ink" />
                  <span className="ml-2 text-[13px] text-mute">chance</span>
                  <div className="mt-2 w-48">
                    <OddsBar yes={d.yes} />
                  </div>
                </div>
                <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
                  {d.volume != null && (
                    <div className="flex gap-1.5">
                      <dt className="text-mute">Volume</dt>
                      <dd className="num">{compactUsd(d.volume)}</dd>
                    </div>
                  )}
                  {d.liquidity != null && (
                    <div className="flex gap-1.5">
                      <dt className="text-mute">Liquidity</dt>
                      <dd className="num">{compactUsd(d.liquidity)}</dd>
                    </div>
                  )}
                  {d.endsAt != null && (
                    <div className="flex gap-1.5">
                      <dt className="text-mute">{d.endsAt > (now || 0) ? "Ends" : "Ended"}</dt>
                      <dd className="num">
                        {fmtDate(d.endsAt)}
                        {now > 0 && d.endsAt > now ? <span className="text-faint"> · in {duration(d.endsAt - now)}</span> : null}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </>
          )}
        </section>

        {d && <History venue={venue} ids={chartIds} names={names} />}

        {d && outcomes.length > 1 && (
          <section className="overflow-hidden rounded-[18px] bg-panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[13px] font-semibold">Outcomes</h2>
              <span className="text-[12px] text-mute">{outcomes.length} open</span>
            </div>
            <ul>
              {outcomes.map((o) => {
                const here = o.market === market;
                return (
                  <li key={o.market} className={cx("flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0", here && "bg-select/40")}>
                    <Link href={`/predict/${venue}/${encodeURIComponent(o.market)}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center hover:underline">
                      <span className="block truncate text-[13px] font-medium">{o.title}</span>
                      <span className="num text-[11px] text-faint">{o.volume != null ? `${compactUsd(o.volume)} Vol.` : "—"}</span>
                    </Link>
                    <span className="num w-12 text-right text-[16px] font-semibold">{o.yes == null ? "—" : `${Math.round(o.yes)}%`}</span>
                    <div className="hidden gap-1.5 sm:flex">
                      <Link href={`/predict/${venue}/${encodeURIComponent(o.market)}?side=yes`} className="flex h-9 w-[92px] items-center justify-center rounded-lg bg-select text-[12px] font-semibold text-ink hover:bg-btn hover:text-btn-ink">
                        Yes {cents(o.yes)}
                      </Link>
                      <Link href={`/predict/${venue}/${encodeURIComponent(o.market)}?side=no`} className="flex h-9 w-[92px] items-center justify-center rounded-lg bg-raise text-[12px] font-semibold text-ink hover:bg-select">
                        No {cents(o.no)}
                      </Link>
                    </div>
                    <Link href={`/predict/${venue}/${encodeURIComponent(o.market)}`} aria-label={`Trade ${o.title}`} className="flex h-11 w-11 items-center justify-center rounded-lg bg-raise text-ink-2 sm:hidden">
                      <Icon name="chevronRight" size={14} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {d && (
          <section className="rounded-[18px] bg-panel p-4">
            <h2 className="mb-2 text-[13px] font-semibold">Rules</h2>
            <p className="text-[12px] leading-relaxed text-mute">
              {venue === "triad"
                ? "Triad runs and settles this market. A winning share pays $1 to your Triad balance."
                : venue === "world"
                  ? "World settles this market in CASH. XORR shows it view-only."
                  : venue === "jupiter"
                    ? "Jupiter settles winning contracts at $1 each. Eligible holdings appear below."
                    : "The pm-AMM prices Yes and No on chain; a winning share pays $1."}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
              {[
                ["Status", d.status],
                [yesName === "Yes" ? "Yes price" : yesName, cents(d.yes)],
                [noName === "No" ? "No price" : noName, cents(d.no)],
                ["Venue fee", d.feeBps == null ? "—" : `${(d.feeBps / 100).toFixed(d.feeBps % 100 ? 2 : 0)}%`],
                ["Opened", d.startsAt ? fmtDate(d.startsAt) : "—"],
                ["Ends", d.endsAt ? fmtDate(d.endsAt) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-white/[0.03] p-2.5">
                  <dt className="text-mute">{k}</dt>
                  <dd className="num mt-0.5 font-medium capitalize">{v}</dd>
                </div>
              ))}
              {d.address && (
                <div className="col-span-2 rounded-xl bg-white/[0.03] p-2.5">
                  <dt className="text-mute">Market account</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 font-medium">
                    <span className="num">{shortAddress(d.address, 6)}</span>
                    <CopyButton value={d.address} label="Copy market address" />
                    {venue !== "pmamm" || !devnetPreview ? (
                      <a href={`https://solscan.io/account/${d.address}`} target="_blank" rel="noreferrer" className="hit text-mute hover:text-ink" aria-label="Open on Solscan">
                        <Icon name="external" size={12} />
                      </a>
                    ) : null}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}
        {venue === "pmamm" && d && <section className="grid gap-3 rounded-panel bg-panel p-4">
          <h2 className="text-sm font-semibold">Liquidity</h2>
          <PositionActions base={{kind:"predict", venue, market, ...(devnetPreview ? {cluster:"devnet"} : {})}}
            actions={d.tradable ? ["lp-deposit","lp-withdraw","redeem-pair"] : ["lp-withdraw","redeem-pair"]} onDone={m.reload} />
        </section>}
        {(venue === "pmamm" || venue === "jupiter") && <PredictionHoldings venue={venue} devnet={devnetPreview} market={market} accepted={accepted} />}
        {!d && !m.loading && !m.error && <Empty art="search" title="Market not found" action={{ label: "Back to Predict", href: "/predict" }} />}
      </div>

      {venue === "world" ? (
        <aside className="h-fit space-y-3 rounded-[18px] bg-panel p-4 text-[12px] lg:sticky lg:top-[68px]">
          <p className="flex items-center gap-1 text-[14px] font-semibold">
            View-only here
            <InfoTip label="Why view-only" align="left">World signs its own fills and has no public order API, so trading happens on world.xyz.</InfoTip>
          </p>
          <a
            href="https://world.xyz"
            target="_blank"
            rel="noreferrer"
            className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-btn text-[13px] font-semibold text-btn-ink hover:bg-btn-hover"
          >
            Open world.xyz <Icon name="external" size={13} />
          </a>
        </aside>
      ) : (
        <aside id="ticket" className="rise-in h-fit scroll-mt-[64px] space-y-3 rounded-[18px] bg-panel p-4 [--i:3] lg:sticky lg:top-[68px]">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold">Buy</span>
            {d && <span className="line-clamp-1 max-w-[220px] text-right text-[12px] text-mute">{d.name}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Side">
            {(["yes", "no"] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={side === s}
                onClick={() => setSide(s)}
                className={cx(
                  "h-12 rounded-xl text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-lavender",
                  side === s ? (s === "yes" ? "bg-btn text-btn-ink" : "bg-select text-ink") : "bg-raise text-ink-2 hover:text-ink",
                )}
              >
                {s === "yes" ? yesName : noName} {cents(s === "yes" ? d?.yes : d?.no)}
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-white/[0.03] p-3">
            <label className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-ink-2">Amount</span>
              <span className="ml-auto text-[20px] font-semibold text-mute">{devnetPreview ? "mUSDC" : "$"}</span>
              <input
                inputMode="decimal"
                aria-label={devnetPreview ? "Amount in test mUSDC" : "Amount in USDC"}
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="num h-11 w-28 min-w-0 bg-transparent text-right text-[24px] font-semibold outline-none"
              />
            </label>
            <div className="mt-2 flex justify-end gap-1.5">
              {[1, 5, 20, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(String(Number((Number(amount) || 0) + v)))}
                  className="num h-8 min-w-[44px] rounded-full bg-raise px-2.5 text-[12px] text-ink-2 hover:text-ink max-sm:h-11 max-sm:px-3.5 max-sm:text-[13px]"
                >
                  +${v}
                </button>
              ))}
            </div>
          </div>
          <dl className="space-y-1 text-[12px]">
            <div className="flex justify-between">
              <dt className="text-mute">Indicative price</dt>
              <dd className="num">{cents(price)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-mute">Estimated shares</dt>
              <dd className="num">{shares ? shares.toFixed(2) : "—"}</dd>
            </div>
            {d?.feeBps != null && (
              <div className="flex justify-between">
                <dt className="text-mute">Venue fee</dt>
                <dd className="num">{(d.feeBps / 100).toFixed(d.feeBps % 100 ? 2 : 0)}%</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1">
              <dt className="flex items-center gap-1 text-[13px] text-ink-2">
                To win
                <InfoTip label="About this estimate" align="left">At today&apos;s price, before fees. The fill can move up to 1%.</InfoTip>
              </dt>
              <dd className="num text-[20px] font-semibold text-ink">{shares ? `$${shares.toFixed(2)}` : "—"}</dd>
            </div>
          </dl>
          <div className="rounded-xl border border-line bg-white/[0.02] p-3 text-[11px] leading-relaxed text-mute">
            {compliance.error ? (
              <Failure error={compliance.error} compact />
            ) : (
              <>
                <p className="line-clamp-4 hover:line-clamp-none">{compliance.data?.text ?? "Loading the venue's terms…"}</p>
                {compliance.data && !compliance.data.allowed && accepted && <p className="mt-1 text-warn">The server could not verify your region for this venue.</p>}
              </>
            )}
            <label className="mt-2 flex min-h-[32px] items-center gap-2 text-[12px] text-ink-2">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="h-4 w-4 accent-white" />
              I accept these eligibility terms
            </label>
          </div>
          <Button size="lg" className="w-full" disabled={busy || !!blocked || !d || !(amt > 0)} onClick={() => void place()}>
            {busy ? "Working…" : `Buy ${side === "yes" ? yesName : noName}`}
          </Button>
          <p className="flex justify-center text-center text-[11px] text-faint">{blocked ?? <InfoTip label="How signing works">You sign the order in your wallet.</InfoTip>}</p>
          {problem && <div className="pop-in rounded-xl border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</div>}
          {outcome && (
            <div className={cx("pop-in flex items-center gap-3 rounded-xl px-3 py-2 text-[12px]", outcome.kind === "landed" ? "bg-up/5 text-up" : "bg-panel text-ink")}>
              {outcome.kind === "landed" && <img src="/art/scenes/filled.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 object-contain" />}
              {outcome.kind === "landed" ? (
                <a href={`https://solscan.io/tx/${outcome.signature}${devnetPreview ? "?cluster=devnet" : ""}`} target="_blank" rel="noreferrer" className="hover:underline">
                  Confirmed {shortAddress(outcome.signature, 6)}
                </a>
              ) : (
                `${outcome.status}: ${outcome.message}`
              )}
            </div>
          )}
        </aside>
      )}
      {/* Polymarket's phone bar: both sides in reach while reading the chart and outcomes. */}
      {d && venue !== "world" && (
        <div className="fixed inset-x-0 bottom-[var(--bar-h)] z-30 grid grid-cols-2 gap-2 border-t border-line bg-bg/95 p-2 backdrop-blur lg:hidden">
          {(["yes", "no"] as const).map((s) => (
            <a
              key={s}
              href="#ticket"
              onClick={() => setSide(s)}
              className={cx("flex h-11 items-center justify-center rounded-xl text-[14px] font-semibold", s === "yes" ? "bg-btn text-btn-ink" : "bg-select text-ink")}
            >
              Buy {s === "yes" ? yesName : noName} {cents(s === "yes" ? d.yes : d.no)}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PredictMarketPage() {
  return (
    <Suspense>
      <Detail />
    </Suspense>
  );
}
