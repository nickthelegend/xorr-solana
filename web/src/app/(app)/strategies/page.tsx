"use client";
/**
 * The Strategy Market on the web (2026-11-20, v10): strategies people and their agents sell, each with a forward record
 * anchored on Solana and an honest luck score. Laid out as the copy-trading leaders lay out their lead-trader lists
 * (Binance, Bitget): a compact header with the market's counts and Sell, a filter bar (market, verdict, sealed or open,
 * verified on Solana), then every listing in one dense table with its live return beside its backtest, that becomes
 * cards on a phone. Rows are `GET /market/strategies`; each row's Verified badge is its own `/verify` answer.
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
import { useApi, useApiKeys } from "@/lib/useApi";
import {
  KINDS,
  PLAIN,
  SORTS,
  VERDICTS,
  day,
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
  worstDrawdown,
  type InstrumentKind,
  type ListedStrategy,
  type MarketSort,
  type Verdict,
  type Verification,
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
  const rulesView = params.get("rules") === "sealed" || params.get("rules") === "open" ? (params.get("rules") as "sealed" | "open") : "any";
  const verifiedOnly = params.get("verified") === "1";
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
  const listed = useMemo(() => searchRows(orderRows(list.data?.strategies ?? [], sort), q).filter((r) => rulesView === "any" || (rulesView === "sealed") === r.sealed), [list.data, sort, q, rulesView]);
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
  const verifiedCount = (all.data?.strategies ?? []).filter((r) => isVerified(proofOf.get(r.id))).length;
  const logos = useLogos(useMemo(() => [...(all.data?.strategies ?? []), ...rows].map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)), [all.data, rows]));
  const narrowed = !!(kind || verdict || q.trim() || rulesView !== "any" || verifiedOnly);
  const sortMeta = SORTS.find((s) => s.value === sort)!;

  return (
    <Page>
      <Hero all={all.data?.strategies} failed={!!all.error && !all.data} verified={all.data ? verifiedCount : undefined} />

      <section aria-labelledby="market-title" className="mt-5">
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
            <Chips
              label="Rules"
              nowrap
              className="shrink-0"
              value={rulesView}
              onChange={(v) => setParam({ rules: v === "any" ? undefined : v })}
              items={[
                { value: "any", label: "Sealed or open" },
                { value: "sealed", label: (<span className="inline-flex items-center gap-1"><Icon name="lock" size={12} /> Sealed</span>) },
                { value: "open", label: "Open rules" },
              ]}
            />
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
                detail={q.trim() ? `No listing matches “${q.trim()}”` : undefined}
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
                action={{ label: "List a strategy", href: "/strategies/new" }}
              />
            )}
          </div>
        ) : (
          <>
            <Table rows={rows} sort={sort} logos={logos} onSubscribe={setSubscribing} proofOf={proofOf} />
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              {`${rows.length} of ${list.data.total} listed · Past results are no promise`}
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

/** A verification that the server recomputed and whose newest anchor matched on Solana. */
function isVerified(v: Verification | "failed" | undefined): boolean {
  return !!v && v !== "failed" && v.ok && v.anchorState === "verified";
}

/** The listing's proof as one small badge: verified on Solana, chained but not anchored yet, or a mismatch. */
function ProofBadge({ v }: { v: Verification | "failed" | undefined }) {
  if (!v) return <span className="skeleton inline-block h-[18px] w-16 rounded" />;
  if (v === "failed") return null;
  if (isVerified(v))
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-select px-1.5 text-[11px] font-medium text-ink" title={v.verdict}>
        <Icon name="check" size={10} strokeWidth={2.6} /> Verified
      </span>
    );
  if (!v.chain.ok || v.anchorState === "mismatch")
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-down/10 px-1.5 text-[11px] font-medium text-down" title={v.verdict}>
        <Icon name="alert" size={10} /> Mismatch
      </span>
    );
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded bg-white/[0.06] px-1.5 text-[11px] font-medium text-mute" title={v.verdict}>
      {v.anchorState === "none" ? "Not anchored yet" : "Anchor unreadable"}
    </span>
  );
}

function RulesBadge({ sealed }: { sealed: boolean }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-white/[0.06] px-1.5 text-[11px] font-medium text-ink-2" title={sealed ? PLAIN.sealed : "Anyone can read these rules"}>
      {sealed && <Icon name="lock" size={10} />}
      {sealed ? "Sealed" : "Open"}
    </span>
  );
}

/** The market's header: its name, its counts in one row, and the way to sell or see your own. */
function Hero({ all, failed, verified }: { all?: ListedStrategy[]; failed: boolean; verified?: number }) {
  const r = all ? receipts(all) : null;
  const stat = (label: string, value: number | string | undefined) => (
    <div className="min-w-0">
      <dt className="whitespace-nowrap text-[12px] text-mute">{label}</dt>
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
    <section className="flex flex-col gap-5 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <img src="/art/scenes/strategy-market.png" alt="" width={72} height={72} className="pop-in hidden h-[72px] w-[72px] shrink-0 object-contain sm:block" />
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight">Strategy market</h1>
          <p className="mt-0.5 text-[13px] text-mute">Copy strategies with real backtests and a live record on Solana</p>
        </div>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-8">
        <dl className="grid grid-cols-4 gap-x-6">
          {stat("Listed", r?.listed)}
          {stat("Copying", r?.subscribers)}
          {stat("Live trades", r?.closedTrades)}
          {stat("Verified", r && verified !== undefined ? `${verified}/${r.listed}` : undefined)}
        </dl>
        <div className="flex shrink-0 gap-2">
          <Link href="/strategies/new" className="xs-press inline-flex h-10 items-center gap-1.5 rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover">
            <Icon name="plus" size={15} /> Sell a strategy
          </Link>
          <Link href="/strategies/me" className="xs-press inline-flex h-10 items-center gap-1.5 rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-[#28282d]">
            My strategies
          </Link>
        </div>
      </div>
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
      aria-label={`Copy ${s.title}`}
    >
      Copy
    </Button>
  );
}

function Table({
  rows,
  sort,
  logos,
  onSubscribe,
  proofOf,
}: {
  rows: ListedStrategy[];
  sort: MarketSort;
  logos: Record<string, string | null>;
  onSubscribe: (s: ListedStrategy) => void;
  proofOf: Map<string, Verification | "failed">;
}) {
  const router = useRouter();
  const open = (s: ListedStrategy) => router.push(`/strategies/${encodeURIComponent(s.id)}`);
  const rest = rows;
  const th = "px-2.5 font-normal whitespace-nowrap";
  const active = (k: MarketSort | MarketSort[]) => ((Array.isArray(k) ? k : [k]).includes(sort) ? "text-ink" : "");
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
              <th className={cx(th, "text-right")} title={PLAIN.backtest}>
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
                  <div className={cx("num text-[13px]", s.backtest ? tone(s.backtest.metrics.totalReturnPct) : "text-mute")}>{s.backtest ? returnPct(s.backtest.metrics.totalReturnPct) : "—"}</div>
                  <div className="num text-[11px] text-mute">{s.backtest ? `${s.backtest.metrics.trades} trades · ${s.backtest.range.bars} bars` : "Not run"}</div>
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

/** Skeletons in the final layout: table rows. */
function Loading() {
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
