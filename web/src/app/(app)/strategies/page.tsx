"use client";
/**
 * The Strategy Market on the web (2026-11-19): strategies people and their agents made, each with a sealed forward record
 * anchored on Solana and an honest luck score. Laid out as the copy-trading leaders lay out their lead-trader lists
 * (Binance, Bitget): what a receipt is, the top three on a podium, then every listing in one dense table that becomes
 * cards on a phone. Every row is a listing as `GET /market/strategies` returned it; the counts are sums over those rows.
 *
 * Sort, filters and search live in the URL, so a view can be shared.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { VenueLogo } from "@/components/VenueLogo";
import { Button, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { shortAddress } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import {
  KINDS,
  PLAIN,
  SORTS,
  VERDICTS,
  day,
  daysLive,
  daysShort,
  instrumentSymbol,
  isKind,
  isSort,
  isVerdict,
  orderRows,
  plainPct,
  priceShort,
  ratio,
  receipts,
  returnPct,
  searchRows,
  serverSort,
  sideText,
  sortFigure,
  worstDrawdown,
  type InstrumentKind,
  type ListedStrategy,
  type MarketSort,
  type Verdict,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { Chips, InstrumentMark, Page, RankMark, VerdictBadge, VerdictMedal } from "@/components/strategy/parts";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { Ticker, rise } from "@/components/strategy/motion";

const DEFAULT_SORT: MarketSort = "deflated_sharpe";

function tone(n: number) {
  return n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink-2";
}

function Market() {
  const params = useSearchParams();
  const router = useRouter();
  const sort: MarketSort = isSort(params.get("sort")) ? (params.get("sort") as MarketSort) : DEFAULT_SORT;
  const kind = isKind(params.get("kind")) ? (params.get("kind") as InstrumentKind) : undefined;
  const verdict = isVerdict(params.get("verdict")) ? (params.get("verdict") as Verdict) : undefined;
  const [q, setQ] = useState(params.get("q") ?? "");
  const [subscribing, setSubscribing] = useState<ListedStrategy | null>(null);

  function setParam(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === "" || (k === "sort" && v === DEFAULT_SORT)) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `/strategies?${qs}` : "/strategies", { scroll: false });
  }

  const ss = serverSort(sort);
  const list = useApi(KEYS.list(ss, kind, verdict), () => market.list({ sort: ss, kind, verdict }), { refreshMs: 60_000 });
  // The whole market, unfiltered, for the receipts strip: it counts every listing, not just this view's.
  const all = useApi(KEYS.list("deflated_sharpe"), () => market.list({ sort: "deflated_sharpe" }), { refreshMs: 60_000 });
  const rows = useMemo(() => searchRows(orderRows(list.data?.strategies ?? [], sort), q), [list.data, sort, q]);
  const logos = useLogos(useMemo(() => [...(all.data?.strategies ?? []), ...rows].map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)), [all.data, rows]));
  const narrowed = !!(kind || verdict || q.trim());
  const podium = !narrowed && rows.length >= 3 ? rows.slice(0, 3) : [];
  const sortMeta = SORTS.find((s) => s.value === sort)!;

  return (
    <Page>
      <Hero all={all.data?.strategies} failed={!!all.error && !all.data} />
      <Receipts all={all.data?.strategies} failed={!!all.error && !all.data} />

      <section aria-labelledby="market-title" className="mt-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="market-title" className="text-[17px] font-semibold">
              Strategies
            </h2>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative min-w-0 flex-1 lg:w-[280px] lg:flex-none">
                <span className="sr-only">Search strategies</span>
                <Icon name="search" size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setParam({ q: e.target.value.trim() || undefined });
                  }}
                  placeholder="Search a strategy, asset or author"
                  className="h-11 w-full rounded-full bg-chip pl-10 pr-4 text-[13px] text-ink outline-none placeholder:text-faint focus:ring-2 focus:ring-lavender/50 lg:h-9"
                />
              </label>
              <div className="flex items-center gap-2">
                <label className="relative min-w-0 flex-1 sm:flex-none">
                  <span className="sr-only">Sort by</span>
                  <select
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => setParam({ sort: e.target.value })}
                    title={sortMeta.hint}
                    className="h-11 w-full cursor-pointer appearance-none rounded-full bg-chip pl-4 pr-9 text-[13px] font-medium text-ink outline-none focus:ring-2 focus:ring-lavender/50 lg:h-9"
                  >
                    {SORTS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevronDown" size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-mute" />
                </label>
                {rows.length >= 2 && (
                  <Link
                    href={`/strategies/compare?ids=${rows.slice(0, 3).map((r) => encodeURIComponent(r.id)).join(",")}`}
                    className="xs-press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-chip px-4 text-[13px] font-medium text-ink hover:bg-[#28282d] sm:self-auto lg:h-9"
                    title="Compare the top three in this view"
                  >
                    <Icon name="layers" size={14} /> Compare
                  </Link>
                )}
              </div>
            </div>
          </div>
          <div className="scroll -mx-4 -my-1.5 flex items-center gap-3 overflow-x-auto px-4 py-1.5 lg:mx-0 lg:px-0">
            <Chips
              label="What it trades"
              nowrap
              value={kind ?? "all"}
              onChange={(v) => setParam({ kind: v === "all" ? undefined : v })}
              items={[
                { value: "all", label: "All markets" },
                ...KINDS.map((k) => ({
                  value: k.value,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      {k.value === "sol" ? (
                        <VenueLogo venue="solana" size={16} round />
                      ) : (
                        <img src={`/art/scenes/cat-${k.value === "xstock" ? "stocks" : "perps"}.png`} alt="" width={20} height={20} className="-my-1 h-5 w-5 object-contain" />
                      )}
                      {k.label}
                    </span>
                  ),
                })),
              ]}
            />
            <span aria-hidden className="h-5 w-px shrink-0 bg-line-strong" />
            <Chips
              label="Luck verdict"
              nowrap
              value={verdict ?? "any"}
              onChange={(v) => setParam({ verdict: v === "any" ? undefined : v })}
              items={[{ value: "any", label: "Any verdict" }, ...VERDICTS]}
            />
          </div>
        </div>

        {list.error && !list.data ? (
          <div className="mt-4 rounded-panel bg-panel">
            <Failure error={list.error} onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <div className="mt-4 rounded-panel bg-panel">
            {narrowed ? (
              <Empty
                art="search"
                title="Nothing matches"
                detail={q.trim() ? `No listing matches “${q.trim()}”${kind || verdict ? " with these filters" : ""}.` : "No listing has this mix of market and verdict yet."}
                action={{
                  label: "Clear filters",
                  onClick: () => {
                    setQ("");
                    router.replace(sort === DEFAULT_SORT ? "/strategies" : `/strategies?sort=${sort}`, { scroll: false });
                  },
                }}
              />
            ) : (
              <Empty
                art="strategy-market"
                title="No strategies listed yet"
                detail="Describe one in a sentence. It gets tested on real prices and scored for luck."
                action={{ label: "List a strategy", href: "/strategies/new" }}
              />
            )}
          </div>
        ) : (
          <>
            {podium.length === 3 && <Podium rows={podium} sort={sort} logos={logos} onSubscribe={setSubscribing} />}
            <Table rows={rows} sort={sort} logos={logos} onSubscribe={setSubscribing} podium={podium.length} />
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              {`${rows.length} of ${list.data.total} listed${narrowed ? " in this view" : ""} · Sorted by: ${sortMeta.hint.toLowerCase()}. Past results are no promise.`}
            </p>
          </>
        )}
      </section>

      {subscribing && (
        <SubscribeDialog
          strategy={subscribing}
          onClose={() => setSubscribing(null)}
          onSubscribed={() => {
            list.reload();
            all.reload();
          }}
        />
      )}
    </Page>
  );
}

function Hero({ all, failed }: { all?: ListedStrategy[]; failed: boolean }) {
  const r = all ? receipts(all) : null;
  const stat = (label: string, value: number | string | undefined) => (
    <div className="min-w-0">
      <dt className="text-[12px] text-mute">{label}</dt>
      <dd className="num mt-0.5 text-[20px] font-semibold leading-tight">
        {r && value !== undefined ? (
          typeof value === "number" ? <Ticker value={value} format={(n) => String(Math.round(n))} /> : value
        ) : failed ? (
          "—"
        ) : (
          <Skeleton className="mt-1 h-5 w-12" />
        )}
      </dd>
    </div>
  );
  return (
    <section className="relative overflow-hidden rounded-panel bg-panel">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-32 h-80 w-[520px] rounded-full bg-white/[0.04] blur-3xl" />
      <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-center">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink">Strategy market</p>
          <h1 className="mt-1.5 max-w-[620px] text-[26px] font-semibold leading-[1.15] tracking-tight sm:text-[32px]">Follow strategies with receipts</h1>
          <p className="mt-2.5 max-w-[560px] text-[15px] leading-relaxed text-ink-2">
            Every strategy shows its live record, its luck score and its proof. Your agent follows it inside the budget you set.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/strategies/new" className="xs-press inline-flex h-11 items-center gap-1.5 rounded-full bg-btn px-5 text-[14px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60 focus-visible:ring-offset-2 focus-visible:ring-offset-panel">
              <Icon name="plus" size={16} /> List a strategy
            </Link>
            <Link href="/strategies/me" className="xs-press inline-flex h-11 items-center gap-1.5 rounded-full bg-chip px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-[#28282d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60">
              My strategies and earnings
            </Link>
          </div>
          <dl className="mt-6 grid max-w-[620px] grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-4">
            {stat("Listed", r?.listed)}
            {stat("Subscribers", r?.subscribers)}
            {stat("Closed trades, live", r?.closedTrades)}
            {stat("Longest live record", r ? (r.longestLiveDays > 0 ? daysShort(r.longestLiveDays) : "—") : undefined)}
          </dl>
        </div>
        <div className="xs-pop mx-auto hidden lg:block">
          <img src="/art/scenes/strategy-market.png" alt="" width={240} height={240} className="xs-float h-[240px] w-[240px] object-contain" />
        </div>
      </div>
    </section>
  );
}

/** What a receipt is, in three parts: a plain line each, then the counts over the whole market. */
function Receipts({ all, failed }: { all?: ListedStrategy[]; failed: boolean }) {
  const r = all ? receipts(all) : null;
  const n = (v: number | undefined, word: string, plural = `${word}s`) =>
    r && v !== undefined ? (
      <span className="whitespace-nowrap">
        <b className="num font-semibold text-ink">{v}</b> {v === 1 ? word : plural}
      </span>
    ) : failed ? (
      <span className="whitespace-nowrap">— {plural}</span>
    ) : (
      <Skeleton className="inline-block h-4 w-16 align-middle" />
    );
  const tiles = [
    {
      key: "live",
      mark: (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-select text-ink">
          <Icon name="pulse" size={18} />
        </span>
      ),
      title: "Live record",
      line: "Every trade since listing. Never edited.",
      counts: (
        <>
          {n(r?.live, "strategy live", "strategies live")} · {n(r?.signals, "trade signal")} · {n(r?.closedTrades, "closed trade")}
        </>
      ),
    },
    {
      key: "luck",
      mark: (
        <span className="flex shrink-0 -space-x-3">
          {(["robust", "fragile", "likely luck"] as const).map((v) => (
            <VerdictMedal key={v} verdict={v} size={32} />
          ))}
        </span>
      ),
      title: "Luck score",
      line: "Skill or luck? Judged after counting every version tried.",
      counts: (
        <>
          {n(r?.verdicts.robust, "robust", "robust")} · {n(r?.verdicts.fragile, "fragile", "fragile")} · {n(r?.verdicts["likely luck"], "likely luck", "likely luck")}
        </>
      ),
    },
    {
      key: "proof",
      mark: <img src="/art/scenes/l-receipts.png" alt="" width={44} height={44} className="xs-pop -my-1 h-11 w-11 shrink-0 object-contain" />,
      title: "Proof",
      line: "Each trade is hashed and stamped on Solana.",
      counts: (
        <>
          {n(r?.committed, "sealed rule set")} · check any on its page
        </>
      ),
    },
  ];
  return (
    <section aria-label="What a receipt is" className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
      {tiles.map((t, i) => (
        <div key={t.key} className={cx("flex gap-3.5 rounded-panel bg-panel p-4", rise(i).className)} style={rise(i).style}>
          {t.mark}
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">{t.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{t.line}</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-mute">{t.counts}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

function SubscribeButton({ s, onSubscribe, className }: { s: ListedStrategy; onSubscribe: (s: ListedStrategy) => void; className?: string }) {
  if (s.author.isYou)
    return (
      <Link href="/strategies/me" className={cx("xs-press inline-flex h-8 items-center justify-center rounded-full bg-chip px-3 text-[12px] font-medium text-ink-2 hover:text-ink", className)}>
        Yours
      </Link>
    );
  return (
    <Button
      size="sm"
      className={cx("xs-press h-8 px-3.5", className)}
      onClick={(e) => {
        e.stopPropagation();
        onSubscribe(s);
      }}
      aria-label={`Subscribe to ${s.title}`}
    >
      Subscribe
    </Button>
  );
}

const PLACE_ORDER = [1, 0, 2];

function Podium({
  rows,
  sort,
  logos,
  onSubscribe,
}: {
  rows: ListedStrategy[];
  sort: MarketSort;
  logos: Record<string, string | null>;
  onSubscribe: (s: ListedStrategy) => void;
}) {
  const by = SORTS.find((s) => s.value === sort)!.label.toLowerCase();
  return (
    <section aria-label={`Top three by ${by}`} className="mt-4">
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3 md:items-end">
        {PLACE_ORDER.map((i) => {
          const s = rows[i]!;
          const place = i + 1;
          const fig = sortFigure(s, sort);
          const first = place === 1;
          return (
            <article
              key={s.id}
              className={cx(
                "xs-lift xs-rise group relative isolate flex flex-col overflow-hidden rounded-panel bg-panel p-4 hover:bg-[#141417]",
                first ? "md:order-2 md:pb-6 md:pt-6" : place === 2 ? "md:order-1" : "md:order-3",
                place === 1 ? "order-1" : place === 2 ? "order-2" : "order-3",
              )}
              style={{ ["--xs-i" as string]: place - 1 }}
            >
              {first && <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-48 w-72 -translate-x-1/2 rounded-full bg-white/[0.04] blur-3xl" />}
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={44} />
                  <div className="min-w-0">
                    <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline">
                      {s.title}
                    </Link>
                    <p className="mt-0.5 truncate text-[12px] text-mute">{`${s.instrument.label} · ${s.timeframe} · ${s.side} · ${s.author.isYou ? "by you" : `by ${s.author.wallet ?? "unknown"}`}`}</p>
                  </div>
                </div>
                <RankMark place={place} size={first ? 48 : 40} />
              </div>
              <div className="mt-5 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] text-mute">{fig.label}</p>
                  <p className={cx("num mt-0.5 text-[30px] font-semibold leading-none tracking-tight", fig.tone === "up" ? "text-up" : fig.tone === "down" ? "text-down" : "text-ink")}>{fig.n !== undefined && fig.fmt ? <Ticker value={fig.n} format={fig.fmt} /> : fig.value}</p>
                </div>
                {s.luck && (
                  <span className="flex items-center gap-2">
                    <VerdictBadge verdict={s.luck.verdict} />
                    <VerdictMedal verdict={s.luck.verdict} size={34} />
                  </span>
                )}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[12px]">
                {sort !== "forward_return" ? (
                  <div>
                    <dt className="text-mute">Live</dt>
                    <dd className={cx("num mt-0.5 font-medium", tone(s.forward.returnPct))}>{returnPct(s.forward.returnPct)}</dd>
                  </div>
                ) : (
                  <div>
                    <dt className="text-mute">Skill score</dt>
                    <dd className="num mt-0.5 font-medium">{s.luck ? ratio(s.luck.deflatedSharpe) : "—"}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-mute">Closed trades</dt>
                  <dd className="num mt-0.5 font-medium">{s.forward.closedTrades}</dd>
                </div>
                <div>
                  <dt className="text-mute">Live</dt>
                  <dd className="num mt-0.5 font-medium">{daysShort(s.forward.daysLive)}</dd>
                </div>
              </dl>
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-[13px] font-medium text-ink-2">{priceShort(s.price)}</span>
                <SubscribeButton s={s} onSubscribe={onSubscribe} className="relative z-10 h-9 px-4 text-[13px]" />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Table({
  rows,
  sort,
  logos,
  onSubscribe,
  podium,
}: {
  rows: ListedStrategy[];
  sort: MarketSort;
  logos: Record<string, string | null>;
  onSubscribe: (s: ListedStrategy) => void;
  /** How many rows the podium above already shows; the phone's cards start after them, the table ranks them all. */
  podium: number;
}) {
  const router = useRouter();
  const open = (s: ListedStrategy) => router.push(`/strategies/${encodeURIComponent(s.id)}`);
  const rest = rows.slice(podium);
  const th = "px-2.5 font-normal whitespace-nowrap";
  const active = (k: MarketSort | MarketSort[]) => ((Array.isArray(k) ? k : [k]).includes(sort) ? "text-ink" : "");
  return (
    <section aria-label="Every listing" className={cx("mt-2 overflow-hidden rounded-panel bg-panel", rest.length === 0 && "hidden md:block")}>
      {/* A table at desktop, Hyperliquid-dense. */}
      <div className="scroll hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1040px] text-[12px]">
          <thead className="text-left text-mute">
            <tr className="h-10 border-b border-line">
              <th className={cx(th, "w-12 pl-4")}>#</th>
              <th className={th}>Strategy</th>
              <th className={th}>Author</th>
              <th className={cx(th, active(["newest", "days_live"]))}>Live since</th>
              <th className={cx(th, "text-right", active("forward_return"))} title={PLAIN.forward}>
                Live return
              </th>
              <th className={cx(th, "text-right")}>Closed trades</th>
              <th className={cx(th, "text-right", active("deflated_sharpe"))} title={PLAIN.deflatedSharpe}>
                Skill score
              </th>
              <th className={cx(th, "text-right", active("drawdown"))} title={PLAIN.drawdown}>
                Max drawdown
              </th>
              <th className={cx(th, "text-right", active("subscribers"))}>Subscribers</th>
              <th className={cx(th, "text-right")}>Price</th>
              <th className={cx(th, "pr-4")}>
                <span className="sr-only">Subscribe</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr
                key={s.id}
                onClick={() => open(s)}
                className={cx("h-[62px] cursor-pointer border-b border-line transition-colors last:border-b-0 hover:bg-hover", rise(i + 3).className)}
                style={rise(i + 3).style}
              >
                <td className="pl-4">
                  <RankMark place={i + 1} size={26} />
                </td>
                <td className="max-w-[380px] px-2.5">
                  <div className="flex items-center gap-3">
                    <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={34} />
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <Link
                          href={`/strategies/${encodeURIComponent(s.id)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="truncate text-[13px] font-semibold hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                          {s.title}
                        </Link>
                        {s.luck && <VerdictMedal verdict={s.luck.verdict} size={20} />}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-mute">
                        <VerdictBadge verdict={s.luck?.verdict} />
                        <span className="truncate">{`${s.instrument.label} · ${s.timeframe} · ${sideText(s.side)} · ${s.sealed ? "sealed" : "open"} rules`}</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-2.5">
                  <span className="num text-ink-2">{s.author.isYou ? "You" : s.author.wallet ? shortAddress(s.author.wallet) : "—"}</span>
                  {s.author.agent && <span className="ml-1.5 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-mute">agent</span>}
                </td>
                <td className="whitespace-nowrap px-2.5">
                  <div className="num text-ink-2">{day(s.firstListedAt)}</div>
                  <div className="text-[11px] text-mute">{daysLive(s.forward.daysLive)}</div>
                </td>
                <td className="whitespace-nowrap px-2.5 text-right">
                  <div className={cx("num text-[13px] font-semibold", tone(s.forward.returnPct))}>{returnPct(s.forward.returnPct)}</div>
                  {s.forward.open && <div className="text-[11px] text-mute">open {s.forward.open.side}</div>}
                </td>
                <td className="num whitespace-nowrap px-2.5 text-right">
                  <div>{s.forward.closedTrades}</div>
                  {s.forward.hitRatePct !== null && <div className="text-[11px] text-mute">{`${plainPct(s.forward.hitRatePct, 0)} hit`}</div>}
                </td>
                <td className="num px-2.5 text-right">{s.luck ? ratio(s.luck.deflatedSharpe) : "—"}</td>
                <td className="num px-2.5 text-right">{plainPct(worstDrawdown(s))}</td>
                <td className="num px-2.5 text-right">{s.subscribers}</td>
                <td className="whitespace-nowrap px-2.5 text-right text-ink-2">{priceShort(s.price)}</td>
                <td className="pr-4 text-right">
                  <SubscribeButton s={s} onSubscribe={onSubscribe} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards on a phone, after the podium's three. */}
      {rest.length > 0 && (
        <>
          {podium > 0 && <h3 className="border-b border-line px-4 py-3 text-[13px] font-semibold md:hidden">More strategies</h3>}
          <ul className="md:hidden">
            {rest.map((s, i) => (
              <li key={s.id} className={cx("relative border-b border-line px-4 py-4 last:border-b-0", rise(i + 3).className)} style={rise(i + 3).style}>
                <div className="flex items-start gap-3">
                  <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={42} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug after:absolute after:inset-0 after:content-['']">
                      <span className="sr-only">{`Rank ${i + 1 + podium}: `}</span>
                      {s.title}
                    </Link>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-mute">
                      <VerdictBadge verdict={s.luck?.verdict} />
                      <span className="truncate">{`${s.instrument.label} · ${s.timeframe} · ${daysShort(s.forward.daysLive)} live`}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={cx("num text-[15px] font-semibold", tone(s.forward.returnPct))}>{returnPct(s.forward.returnPct)}</p>
                    <p className="text-[11px] text-mute">live</p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[11px]">
                  <div>
                    <dt className="text-mute">Skill score</dt>
                    <dd className="num mt-0.5 text-[13px] font-medium">{s.luck ? ratio(s.luck.deflatedSharpe) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-mute">Closed trades</dt>
                    <dd className="num mt-0.5 text-[13px] font-medium">{s.forward.closedTrades}</dd>
                  </div>
                  <div>
                    <dt className="text-mute">Max drawdown</dt>
                    <dd className="num mt-0.5 text-[13px] font-medium">{plainPct(worstDrawdown(s))}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-[13px] font-medium text-ink-2">{priceShort(s.price)}</span>
                  <SubscribeButton s={s} onSubscribe={onSubscribe} className="relative z-10 h-11 px-5 text-[13px]" />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Skeletons in the final layout: the podium's three cards, then table rows. */
function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading strategies">
      <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3 md:items-end">
        {[0, 1, 2].map((i) => (
          <div key={i} className={cx("rounded-panel bg-panel p-4", i === 1 && "md:pb-6 md:pt-6")}>
            <div className="flex items-center gap-3">
              <Skeleton className="h-11 w-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <Skeleton className="mt-6 h-7 w-24" />
            <Skeleton className="mt-5 h-9 w-full" />
          </div>
        ))}
      </div>
      <div className="mt-2 rounded-panel bg-panel p-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
            <Skeleton className="h-8 w-8 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="hidden h-4 w-16 md:block" />
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function StrategiesPage() {
  return (
    <Suspense>
      <Market />
    </Suspense>
  );
}
