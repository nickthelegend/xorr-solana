"use client";
/**
 * The Strategy Market on the web (2026-11-22, v12): strategies people and their agents sell, each with a forward record
 * anchored on Solana and an honest luck score. The header counts the whole market from `GET /market/strategies/stats`
 * (backtests run, listed, each verdict, Solana anchors, subscribers). Under the market and verdict chips sits a KPI
 * filter bar (Sharpe, drawdown, trades, win rate, return, sealed or open, every server sort), then the listings as
 * cards, each with its backtest's equity sparkline and KPIs beside its luck verdict, skill score and live return; the
 * dense table of v10 is one switch away. Rows are `GET /market/strategies` with those filters; each Verified badge is
 * the listing's own `/verify` answer.
 *
 * Sort, filters, search and the view live in the URL, so a filtered view can be shared.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { VenueLogo } from "@/components/VenueLogo";
import { Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { shortAddress } from "@/lib/format";
import { useApi, useApiKeys } from "@/lib/useApi";
import {
  KINDS,
  PLAIN,
  VERDICTS,
  day,
  daysShort,
  instrumentSymbol,
  isKind,
  isVerdict,
  plainPct,
  priceShort,
  ratio,
  returnPct,
  searchRows,
  sideText,
  worstDrawdown,
  type InstrumentKind,
  type Verdict,
  type Verification,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { KpiBar, ProofBadge, RulesBadge, SparkArea, StrategyCard, SubscribeButton, isVerified, type RulesView } from "@/components/strategy/Browse";
import { Chips, InstrumentMark, Page, RankMark, VerdictBadge, VerdictMedal } from "@/components/strategy/parts";
import { DEFAULT_BROWSE_SORT, KPI_FIELDS, isBrowseSort, kpiCount, kpiFromParams, pfShort, type BrowseListed, type BrowseSort, type MarketStats } from "@/components/strategy/report";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { Ticker, rise } from "@/components/strategy/motion";

function tone(n: number) {
  return n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink-2";
}

/** Every filter a URL can carry; Clear drops these and keeps the sort and the view. */
const FILTER_PARAMS = ["kind", "verdict", "rules", "verified", "q", ...KPI_FIELDS.map((f) => f.key)] as const;

function Market() {
  const params = useSearchParams();
  const router = useRouter();
  const sort: BrowseSort = isBrowseSort(params.get("sort")) ? (params.get("sort") as BrowseSort) : DEFAULT_BROWSE_SORT;
  const kind = isKind(params.get("kind")) ? (params.get("kind") as InstrumentKind) : undefined;
  const verdict = isVerdict(params.get("verdict")) ? (params.get("verdict") as Verdict) : undefined;
  const rulesView: RulesView = params.get("rules") === "sealed" || params.get("rules") === "open" ? (params.get("rules") as "sealed" | "open") : "any";
  const verifiedOnly = params.get("verified") === "1";
  const view: "cards" | "table" = params.get("view") === "table" ? "table" : "cards";
  const kpi = kpiFromParams(params);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [subscribing, setSubscribing] = useState<BrowseListed | null>(null);

  function setParam(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === "" || (k === "sort" && v === DEFAULT_BROWSE_SORT) || (k === "view" && v === "cards")) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `/strategies?${qs}` : "/strategies", { scroll: false });
  }
  function clearFilters() {
    setQ("");
    const next = new URLSearchParams(params.toString());
    for (const k of FILTER_PARAMS) next.delete(k);
    const qs = next.toString();
    router.replace(qs ? `/strategies?${qs}` : "/strategies", { scroll: false });
  }

  const query = { sort, kind, verdict, sealed: rulesView === "any" ? undefined : rulesView === "sealed", ...kpi };
  const list = useApi(KEYS.browse(query), () => market.browse(query), { refreshMs: 60_000 });
  // The whole market, unfiltered: what "M" in "N of M shown" counts, and whose proofs the badges read.
  const all = useApi(KEYS.list("deflated_sharpe"), () => market.list({ sort: "deflated_sharpe" }), { refreshMs: 60_000 });
  const stats = useApi(KEYS.stats, market.stats, { refreshMs: 60_000 });
  const listed = useMemo(() => searchRows(list.data?.strategies ?? [], q), [list.data, q]);
  // Each listing's proof, recomputed by the server (`/verify`): the chain from genesis and its Solana anchors read back.
  const proofs = useApiKeys(
    useMemo(() => (all.data?.strategies ?? []).map((r) => KEYS.verify(r.id)), [all.data]),
    (k) => market.verify(k.slice(KEYS.verify("").length)),
    { staleMs: 300_000 },
  );
  const proofOf = useMemo(() => {
    const m = new Map<string, Verification | "failed">();
    (all.data?.strategies ?? []).forEach((r, i) => {
      const x = proofs.snaps[i];
      if (x?.data) m.set(r.id, x.data as Verification);
      else if (x?.error) m.set(r.id, "failed");
    });
    return m;
  }, [all.data, proofs.snaps]);
  const rows = useMemo(() => (verifiedOnly ? listed.filter((r) => isVerified(proofOf.get(r.id))) : listed), [listed, verifiedOnly, proofOf]);
  const logos = useLogos(useMemo(() => [...(all.data?.strategies ?? []), ...rows].map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)), [all.data, rows]));
  const narrowed = !!(kind || verdict || q.trim() || rulesView !== "any" || verifiedOnly || kpiCount(kpi) > 0);
  const marketSize = all.data?.total ?? stats.data?.listed;

  return (
    <Page>
      <Hero stats={stats.data} failed={!!stats.error && !stats.data} />

      <section aria-labelledby="market-title" className="mt-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-baseline gap-3">
              <h2 id="market-title" className="text-[17px] font-semibold">
                Strategies
              </h2>
              {list.data && marketSize !== undefined && (
                <span className="num text-[12px] text-mute" aria-live="polite">
                  {`${rows.length} of ${marketSize} shown`}
                </span>
              )}
            </div>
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
                <div role="radiogroup" aria-label="Show as" className="flex h-11 shrink-0 items-center gap-0.5 rounded-full bg-chip p-1 lg:h-9">
                  {(
                    [
                      ["cards", "grid", "Cards"],
                      ["table", "list", "Table"],
                    ] as const
                  ).map(([v, icon, label]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={view === v}
                      aria-label={label}
                      title={label}
                      onClick={() => setParam({ view: v })}
                      className={cx(
                        "xs-press inline-flex h-full w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60 lg:w-8",
                        view === v ? "bg-select text-ink" : "text-mute hover:text-ink",
                      )}
                    >
                      <Icon name={icon} size={14} />
                    </button>
                  ))}
                </div>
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
              className="shrink-0"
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
              className="shrink-0"
              value={verdict ?? "any"}
              onChange={(v) => setParam({ verdict: v === "any" ? undefined : v })}
              items={[{ value: "any", label: "Any verdict" }, ...VERDICTS]}
            />
            <span aria-hidden className="h-5 w-px shrink-0 bg-line-strong" />
            <button
              type="button"
              aria-pressed={verifiedOnly}
              onClick={() => setParam({ verified: verifiedOnly ? undefined : "1" })}
              className={cx(
                "xs-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
                verifiedOnly ? "bg-select text-ink" : "bg-chip text-ink-2 hover:bg-[#28282d] hover:text-ink",
              )}
            >
              <Icon name="check" size={12} strokeWidth={2.4} /> Verified on Solana
            </button>
          </div>
          <KpiBar
            kpi={kpi}
            rules={rulesView}
            sort={sort}
            onKpi={(k, v) => setParam({ [k]: v === undefined ? undefined : String(v) })}
            onRules={(v) => setParam({ rules: v === "any" ? undefined : v })}
            onSort={(v) => setParam({ sort: v })}
            onClear={narrowed ? clearFilters : undefined}
          />
        </div>

        {list.error && !list.data ? (
          <div className="mt-4 rounded-panel bg-panel">
            <Failure error={list.error} onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <Loading view={view} />
        ) : rows.length === 0 ? (
          <div className="mt-4 rounded-panel bg-panel">
            {narrowed ? (
              <Empty
                art="search"
                title="Nothing matches"
                detail={q.trim() ? `No listing matches “${q.trim()}”` : `None of the ${marketSize ?? list.data.listed ?? ""} listed meets these filters`.replace("  ", " ")}
                action={{ label: "Clear filters", onClick: clearFilters }}
              />
            ) : (
              <Empty art="strategy-market" title="No strategies listed yet" action={{ label: "List a strategy", href: "/strategies/new" }} />
            )}
          </div>
        ) : (
          <>
            {view === "cards" ? (
              <ul aria-label="Every listing" className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {rows.map((s, i) => (
                  <li key={s.id} className="flex min-w-0">
                    <StrategyCard s={s} i={i + 3} logos={logos} proof={proofOf.get(s.id)} onSubscribe={setSubscribing} />
                  </li>
                ))}
              </ul>
            ) : (
              <Table rows={rows} sort={sort} logos={logos} onSubscribe={setSubscribing} proofOf={proofOf} />
            )}
            <p className="mt-3 text-[12px] leading-relaxed text-faint">Backtests replay the rules on real past prices with fees · Past results are no promise</p>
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
            stats.reload();
          }}
        />
      )}
    </Page>
  );
}

/**
 * The market's header: its name and the way to sell or see your own, then its counts from `/market/strategies/stats`,
 * led by every backtest run on real bars.
 */
function Hero({ stats, failed }: { stats?: MarketStats; failed: boolean }) {
  const stat = (label: ReactNode, value: number | undefined, key: string) => (
    <div key={key} className="min-w-0">
      <dt className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-mute">{label}</dt>
      <dd className="num mt-0.5 text-[20px] font-semibold leading-tight">
        {stats && value !== undefined ? <Ticker value={value} format={(n) => Math.round(n).toLocaleString("en-US")} /> : failed ? "—" : <Skeleton className="mt-1 h-5 w-12" />}
      </dd>
    </div>
  );
  const verdict = (v: Verdict, label: string) => (
    <>
      <VerdictMedal verdict={v} size={16} />
      {label}
    </>
  );
  return (
    <section className="border-b border-line pb-5">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <img src="/art/scenes/strategy-market.png" alt="" width={72} height={72} className="pop-in hidden h-[72px] w-[72px] shrink-0 object-contain sm:block" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold leading-tight tracking-tight">Strategy market</h1>
            <p className="mt-0.5 text-[13px] text-mute">Copy strategies with real backtests and a live record on Solana</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link href="/strategies/new" className="xs-press inline-flex h-10 items-center gap-1.5 rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover">
            <Icon name="plus" size={15} /> Sell a strategy
          </Link>
          <Link href="/strategies/me" className="xs-press inline-flex h-10 items-center gap-1.5 rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-[#28282d]">
            My strategies
          </Link>
        </div>
      </div>
      <dl className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="min-w-0">
          <dt className="flex items-center gap-1 whitespace-nowrap text-[12px] text-mute">
            Backtests run
            <InfoTip label="What counts as a backtest" align="left">
              Every rule set backtested on real bars, plus the walk-forward variants swept around each one.
            </InfoTip>
          </dt>
          <dd className="num mt-0.5 text-[34px] font-semibold leading-none tracking-tight">
            {stats ? <Ticker value={stats.backtests} format={(n) => Math.round(n).toLocaleString("en-US")} ms={900} /> : failed ? "—" : <Skeleton className="mt-1 h-8 w-24" />}
          </dd>
        </div>
        <span aria-hidden className="hidden h-10 w-px bg-line-strong sm:block" />
        {stat("Listed", stats?.listed, "listed")}
        {stat(verdict("robust", "Robust"), stats?.verdicts.robust, "robust")}
        {stat(verdict("fragile", "Fragile"), stats?.verdicts.fragile, "fragile")}
        {stat(verdict("likely luck", "Likely luck"), stats?.verdicts.likelyLuck, "luck")}
        {stat("Solana anchors", stats?.anchors, "anchors")}
        {stat("Subscribers", stats?.subscribers, "subscribers")}
      </dl>
    </section>
  );
}


function Table({
  rows,
  sort,
  logos,
  onSubscribe,
  proofOf,
}: {
  rows: BrowseListed[];
  sort: BrowseSort;
  logos: Record<string, string | null>;
  onSubscribe: (s: BrowseListed) => void;
  proofOf: Map<string, Verification | "failed">;
}) {
  const router = useRouter();
  const open = (s: BrowseListed) => router.push(`/strategies/${encodeURIComponent(s.id)}`);
  const rest = rows;
  const th = "px-2.5 font-normal whitespace-nowrap";
  const active = (k: BrowseSort | BrowseSort[]) => ((Array.isArray(k) ? k : [k]).includes(sort) ? "text-ink" : "");
  return (
    <section aria-label="Every listing" className="mt-3 overflow-hidden rounded-panel bg-panel">
      {/* A table at desktop, Hyperliquid-dense. */}
      <div className="scroll relative hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] text-[12px]">
          <thead className="text-left text-mute">
            <tr className="h-10 border-b border-line">
              <th className={cx(th, "w-12 pl-4")}>#</th>
              <th className={th}>Strategy</th>
              <th className={cx(th, "hidden xl:table-cell")}>Author</th>
              <th className={cx(th, "text-right", active("forward_return"))} title={PLAIN.forward}>
                Live return
              </th>
              <th className={cx(th, "text-right", active(["backtest_return", "sharpe", "win_rate", "profit_factor", "trades"]))} title={PLAIN.backtest}>
                Backtest
              </th>
              <th className={cx(th, "hidden text-right xl:table-cell", active(["newest", "days_live"]))}>Live for</th>
              <th className={cx(th, "text-right", active("deflated_sharpe"))} title={PLAIN.deflatedSharpe}>
                Skill score
              </th>
              <th className={cx(th, "hidden text-right xl:table-cell", active("drawdown"))} title={PLAIN.drawdown}>
                Max drawdown
              </th>
              <th className={cx(th, "text-right", active("subscribers"))}>Copying</th>
              <th className={cx(th, "text-right")}>Price</th>
              <th className={cx(th, "pr-4")}>
                <span className="sr-only">Copy</span>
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
                <td className="max-w-[340px] px-2.5">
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
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-mute">
                        <ProofBadge v={proofOf.get(s.id)} />
                        <RulesBadge sealed={s.sealed} />
                        <VerdictBadge verdict={s.luck?.verdict} />
                        <span className="truncate">{`${s.instrument.label} · ${s.timeframe} · ${sideText(s.side)}`}</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="hidden whitespace-nowrap px-2.5 xl:table-cell">
                  <span className="num text-ink-2">{s.author.isYou ? "You" : s.author.wallet ? shortAddress(s.author.wallet) : "—"}</span>
                  {s.author.agent && <span className="ml-1.5 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-mute">agent</span>}
                </td>
                <td className="whitespace-nowrap px-2.5 text-right">
                  <div className={cx("num text-[13px] font-semibold", tone(s.forward.returnPct))}>{returnPct(s.forward.returnPct)}</div>
                  <div className="num text-[11px] text-mute">
                    {s.forward.closedTrades} closed{s.forward.open ? ` · open ${s.forward.open.side}` : ""}
                  </div>
                </td>
                <td className="whitespace-nowrap px-2.5 text-right">
                  <div className="flex items-center justify-end gap-3">
                    {s.backtest?.spark && <SparkArea spark={s.backtest.spark} className="hidden h-7 w-16 lg:block" label={`Backtest equity, ${returnPct(s.backtest.metrics.totalReturnPct)}`} />}
                    <div>
                      <div className={cx("num text-[13px]", s.backtest ? tone(s.backtest.metrics.totalReturnPct) : "text-mute")}>{s.backtest ? returnPct(s.backtest.metrics.totalReturnPct) : "—"}</div>
                      <div className="num text-[11px] text-mute">{s.backtest ? `${s.backtest.metrics.trades} trades · PF ${pfShort(s.backtest.profitFactor, s.backtest.metrics.trades)}` : "Not run"}</div>
                    </div>
                  </div>
                </td>
                <td className="hidden whitespace-nowrap px-2.5 text-right xl:table-cell">
                  <div className="num text-ink-2">{daysShort(s.forward.daysLive)}</div>
                  <div className="text-[11px] text-mute">since {day(s.firstListedAt)}</div>
                </td>
                <td className="num px-2.5 text-right">{s.luck ? ratio(s.luck.deflatedSharpe) : "—"}</td>
                <td className="num hidden px-2.5 text-right xl:table-cell">{plainPct(worstDrawdown(s))}</td>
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
          <ul className="md:hidden">
            {rest.map((s, i) => (
              <li key={s.id} className={cx("relative border-b border-line px-4 py-4 last:border-b-0", rise(i + 3).className)} style={rise(i + 3).style}>
                <div className="flex items-start gap-3">
                  <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={42} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug after:absolute after:inset-0 after:content-['']">
                      <span className="sr-only">{`Rank ${i + 1}: `}</span>
                      {s.title}
                    </Link>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-[12px] text-mute">
                      <ProofBadge v={proofOf.get(s.id)} />
                      <RulesBadge sealed={s.sealed} />
                      <VerdictBadge verdict={s.luck?.verdict} />
                      <span className="truncate">{`${s.instrument.label} · ${daysShort(s.forward.daysLive)} live`}</span>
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
                    <dt className="text-mute">Backtest</dt>
                    <dd className={cx("num mt-0.5 text-[13px] font-medium", s.backtest ? tone(s.backtest.metrics.totalReturnPct) : "")}>{s.backtest ? returnPct(s.backtest.metrics.totalReturnPct) : "—"}</dd>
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

/** Skeletons in the final layout: cards, or table rows. */
function Loading({ view }: { view: "cards" | "table" }) {
  if (view === "cards")
    return (
      <div aria-busy="true" aria-label="Loading strategies" className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-panel bg-panel p-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <Skeleton className="mt-4 h-16" />
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((j) => (
                <Skeleton key={j} className="h-8" />
              ))}
            </div>
            <Skeleton className="mt-4 h-8" />
          </div>
        ))}
      </div>
    );
  return (
    <div aria-busy="true" aria-label="Loading strategies">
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
