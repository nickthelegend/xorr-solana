"use client";
/**
 * One Strategy Market listing (2026-11-20, v10), laid out as a lead-trader page (Binance, Bitget copy trading): who made
 * it and what it trades, the live return as the one big figure, then four tabs. Overview: the live record beside the
 * backtest, four stat tiles, the rules (or their sealed hash), the luck score and the costs. Backtest: pick a period
 * and an amount on real candles, and re-run open rules your way. Live record: every signal and the proof, which
 * `GET /market/strategies/:id/verify` recomputes on Verify. Subscribers: how many copy it, what it costs and the
 * marketplace's share. The right rail holds Copy, the luck verdict and the proof.
 *
 * Every figure is the executor's (`GET /market/strategies/:id` and `/verify`); a part it did not send is said missing.
 */
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, CopyButton, Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { ApiError } from "@/lib/errors";
import { shortAddress, usd } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import {
  PLAIN,
  PROOF_LABEL,
  VERDICT_LABEL,
  asReturnSeries,
  creatorNet,
  day,
  dayTime,
  daysLive,
  feeSplit,
  instrumentSymbol,
  leverageOf,
  plainPct,
  priceLabel,
  proofState,
  ratio,
  returnPct,
  shortHash,
  sideText,
  type BacktestReport,
  type StrategyDetail,
  type Verification,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { EquityChart } from "@/components/strategy/EquityChart";
import { Crumbs, Fact, InstrumentMark, Page, RuleChips, VerdictBadge, VerdictMedal } from "@/components/strategy/parts";
import { Playground } from "@/components/strategy/Playground";
import { Costs, LuckTab, Proof, Trades } from "@/components/strategy/Record";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { SlidingTabs, Ticker } from "@/components/strategy/motion";

type Tab = "overview" | "backtest" | "live" | "subscribers";
const TAB_VALUES: readonly Tab[] = ["overview", "backtest", "live", "subscribers"];

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "text-ink" : n > 0 ? "text-up" : "text-down");

export default function StrategyPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Strategy />
    </Suspense>
  );
}

function Strategy() {
  const { id: raw } = useParams<{ id: string }>();
  const id = decodeURIComponent(raw);
  const detail = useApi(KEYS.detail(id), () => market.get(id), { refreshMs: 60_000 });
  const s = detail.data;

  if (detail.error && !s) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <Page>
        <Crumbs items={[{ label: "Strategy market", href: "/strategies" }, { label: missing ? "Not found" : "Strategy" }]} />
        <div className="rounded-panel bg-panel">
          {missing ? (
            <Empty art="search" title="No such strategy" action={{ label: "Back to the market", href: "/strategies" }} />
          ) : (
            <Failure error={detail.error} onRetry={detail.reload} />
          )}
        </div>
      </Page>
    );
  }
  if (!s) return <Loading />;
  return <Body s={s} reload={detail.reload} />;
}

function Body({ s, reload }: { s: StrategyDetail; reload: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const param = search.get("tab");
  const tab: Tab = (TAB_VALUES as readonly string[]).includes(param ?? "") ? (param as Tab) : "overview";
  const logos = useLogos(useMemo(() => [instrumentSymbol(s.instrument.label, s.instrument.kind)], [s.instrument.label, s.instrument.kind]));
  // Stamped with when it answered, so the record can say when it was last checked.
  const verify = useApi(KEYS.verify(s.id), async () => ({ ...(await market.verify(s.id)), checkedAt: Date.now() }), { staleMs: 60_000 });
  const subs = useApi(KEYS.subscriptions, () => market.subscriptions("active"));
  const following = subs.data?.subscriptions.find((x) => x.strategyId === s.id && x.status === "active");
  const [subscribing, setSubscribing] = useState(false);
  const leverage = leverageOf(s);
  const fwd = s.forward;
  const traded = fwd.closedTrades > 0 || !!fwd.open;
  const bt = s.backtest;

  function setTab(t: Tab) {
    const q = new URLSearchParams(search.toString());
    if (t === "overview") q.delete("tab");
    else q.set("tab", t);
    router.replace(`${pathname}${q.size ? `?${q.toString()}` : ""}`, { scroll: false });
  }
  function openTab(t: Tab) {
    setTab(t);
    requestAnimationFrame(() => document.getElementById("strategy-tabs")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  }

  const tabs = [
    { value: "overview" as const, label: "Overview" },
    { value: "backtest" as const, label: "Backtest" },
    {
      value: "live" as const,
      label: (
        <>
          Live record <span className="num text-[11px] text-faint">{s.signals.length}</span>
        </>
      ),
    },
    {
      value: "subscribers" as const,
      label: (
        <>
          Subscribers <span className="num text-[11px] text-faint">{s.subscribers}</span>
        </>
      ),
    },
  ];

  return (
    <Page>
      <Crumbs items={[{ label: "Strategy market", href: "/strategies" }, { label: s.title }]} />

      <Hero s={s} logos={logos} leverage={leverage} following={!!following} onSubscribe={() => setSubscribing(true)} />

      {s.runner?.lastError && (
        <div role="status" className="mt-2 flex items-start gap-2 rounded-panel bg-panel px-4 py-3 text-[12px]">
          <Icon name="alert" size={14} className="mt-px shrink-0 text-warn" />
          <span className="text-ink-2">
            <b className="font-semibold text-warn">The live price did not answer.</b> {s.runner.lastError}
            {s.runner.lastPriceAt ? ` Last price ${dayTime(s.runner.lastPriceAt)}.` : ""}
          </span>
        </div>
      )}

      <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-2">
          <section id="strategy-tabs" className="scroll-mt-16 overflow-hidden rounded-panel bg-panel">
            <SlidingTabs label="Strategy" idPrefix="strategy" items={tabs} value={tab} onChange={setTab} panelClassName="p-4 sm:p-5">
              {tab === "overview" && (
                <div className="space-y-6">
                  <Curves s={s} />
                  <div className="grid grid-cols-2 gap-x-6 gap-y-5 xl:grid-cols-4">
                    <Figure
                      label="Skill score"
                      tag="luck"
                      value={s.luck ? ratio(s.luck.deflatedSharpe) : "—"}
                      sub={s.luck ? `${VERDICT_LABEL[s.luck.verdict]} · ${s.luck.variantsTried} tried` : "Not scored yet"}
                    />
                    <Figure label="Closed trades" tag="live" value={String(fwd.closedTrades)} sub={`Backtest ${bt?.metrics.trades ?? "—"}`} />
                    <Figure
                      label="Max drawdown"
                      tag={traded ? "live" : "backtest"}
                      value={traded ? plainPct(fwd.maxDrawdownPct) : bt ? plainPct(bt.metrics.maxDrawdownPct) : "—"}
                      sub={traded ? `Backtest ${bt ? plainPct(bt.metrics.maxDrawdownPct) : "—"}` : "Worst fall from a high"}
                    />
                    <Figure
                      label="Win rate"
                      tag={fwd.hitRatePct !== null ? "live" : "backtest"}
                      value={fwd.hitRatePct !== null ? plainPct(fwd.hitRatePct, 0) : bt ? plainPct(bt.metrics.winRatePct, 0) : "—"}
                      sub={fwd.hitRatePct !== null ? `${fwd.wins} of ${fwd.closedTrades} won` : bt ? `Of ${bt.metrics.trades} backtest trades` : "No backtest"}
                    />
                  </div>
                  <RulesBlock s={s} />
                  <Divider title="Is it luck?" />
                  <LuckTab s={s} />
                  <Divider title="Costs and assumptions" />
                  <Costs bt={bt} />
                </div>
              )}
              {tab === "backtest" && <Playground s={s} />}
              {tab === "live" && (
                <div className="space-y-8">
                  <Proof v={verify.data} error={verify.error} loading={verify.loading} recheck={verify.reload} />
                  <div className="border-t border-line pt-6">
                    <Trades s={s} />
                  </div>
                </div>
              )}
              {tab === "subscribers" && <Subscribers s={s} following={following ?? null} />}
            </SlidingTabs>
          </section>
          {bt && tab === "overview" && <BacktestCard bt={bt} />}
          <MoreCard s={s} />
        </div>

        <aside className="min-w-0 space-y-2 lg:sticky lg:top-[64px] lg:self-start">
          <div className="rise-in">
            <SubscribeCard s={s} leverage={leverage} following={following ? { budget: following.budgetUsdc, auto: following.autoExecute, since: following.startedAt } : null} onSubscribe={() => setSubscribing(true)} />
          </div>
          <div className="rise-in [--i:1]">
            <LuckCard s={s} onOpen={() => openTab("overview")} />
          </div>
          <div className="rise-in [--i:2]">
            <ProofCard v={verify.data} failed={!!verify.error && !verify.data} loading={verify.loading} onOpen={() => openTab("live")} />
          </div>
        </aside>
      </div>

      {subscribing && (
        <SubscribeDialog
          strategy={s}
          leverage={leverage}
          onClose={() => setSubscribing(false)}
          onSubscribed={() => {
            reload();
            subs.reload();
          }}
        />
      )}
    </Page>
  );
}

/** One figure in the overview: a label with where it comes from, the number, one line under it. */
function Figure({ label, tag, value, sub }: { label: string; tag: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[12px] text-mute">
        {label}
        <span className="rounded bg-white/[0.06] px-1 py-px text-[9px] font-medium uppercase tracking-[0.05em]">{tag}</span>
      </p>
      <p className="num mt-1 truncate text-[22px] font-semibold leading-tight">{value}</p>
      <p className="mt-0.5 truncate text-[12px] text-mute">{sub}</p>
    </div>
  );
}

function Divider({ title }: { title: string }) {
  return <h3 className="border-t border-line pt-6 text-[14px] font-semibold">{title}</h3>;
}

/** The rules where they can be read; for a sealed listing, the hash that proves they never change. */
function RulesBlock({ s }: { s: StrategyDetail }) {
  if (s.rules)
    return (
      <div className="space-y-3 border-t border-line pt-6">
        <h3 className="flex items-center gap-2 text-[14px] font-semibold">
          {s.author.isYou && s.sealed ? "Rules (only you see these)" : "Rules"}
          {!s.sealed && <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-ink-2">Open</span>}
        </h3>
        <RuleChips rules={s.rules} />
        {s.summary && <p className="text-[12px] leading-relaxed text-mute">{s.summary}</p>}
      </div>
    );
  return (
    <div className="flex items-start gap-3 border-t border-line pt-6">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raise text-ink">
        <Icon name="lock" size={16} />
      </span>
      <div className="min-w-0 text-[12px] leading-relaxed text-mute">
        <p className="flex items-center gap-1 text-[14px] font-semibold text-ink">
          Sealed rules
          <InfoTip label="About sealed rules" align="left">
            {PLAIN.sealed}
          </InfoTip>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span>Rules hash</span>
          <span className="num text-ink-2" title={s.commitment ?? undefined}>
            {shortHash(s.commitment, 8, 6)}
          </span>
          {s.commitment && <CopyButton value={s.commitment} label="Copy the rules hash" />}
        </p>
      </div>
    </div>
  );
}

/** Who copies it: the count, what it costs and how the fee splits, the viewer's own copy and, for its author, earnings. */
function Subscribers({ s, following }: { s: StrategyDetail; following: { budgetUsdc: number; autoExecute: boolean; startedAt: string; paperPnlUsdc: number; fees: { owedUsdc: number; settledUsdc: number } } | null }) {
  const split = feeSplit(s.price, s.marketFeePct);
  const earnings = useApi(s.author.isYou ? KEYS.earnings : null, market.earnings);
  const mine = (earnings.data?.asCreator.byStrategy ?? []).filter((r) => r.strategyId === s.id);
  const accrued = mine.reduce((a, r) => a + r.accruedUsdc, 0);
  const settled = mine.reduce((a, r) => a + r.settledUsdc, 0);
  const net = mine.every((r) => r.net != null) && mine.length ? mine.reduce((a, r) => a + (r.net ?? 0), 0) : null;
  const pct = earnings.data?.marketFeePct ?? s.marketFeePct;
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-[12px] text-mute">Copying it now</p>
          <p className="num mt-1 text-[40px] font-semibold leading-none tracking-tight">{s.subscribers}</p>
          <p className="mt-1.5 text-[12px] text-mute">{s.status === "listed" ? (s.firstListedAt ? `Listed ${day(s.firstListedAt)}` : "Listed") : "Not taking subscribers"}</p>
        </div>
        <img src="/art/scenes/follow.png" alt="" width={96} height={96} className="float pop-in h-24 w-24 object-contain" />
      </div>

      <div>
        <h3 className="text-[14px] font-semibold">What it costs</h3>
        <div className="mt-2">
          <Fact label="Creator's price" value={priceLabel(s.price)} text />
          {split && (
            <>
              <Fact label={`Marketplace fee (${split.pct}%)`} value={split.marketplace} text />
              <Fact label="Creator keeps" value={split.creator} text />
            </>
          )}
          <Fact label="Paid" value="Later, in USDC you sign" text last />
        </div>
      </div>

      {following && (
        <div>
          <h3 className="text-[14px] font-semibold">Your copy</h3>
          <div className="mt-2">
            <Fact label="Budget" value={usd(following.budgetUsdc)} />
            <Fact label="Signals" value={following.autoExecute ? "Run in your limits" : "Ask you first"} text />
            <Fact label="Since" value={day(following.startedAt)} text />
            <Fact label="Paper P&L" value={usd(following.paperPnlUsdc)} tone={following.paperPnlUsdc > 0 ? "up" : following.paperPnlUsdc < 0 ? "down" : undefined} />
            <Fact label="Fees owed" value={usd(following.fees.owedUsdc)} last />
          </div>
          <Link href="/strategies/me?tab=following" className="mt-3 inline-flex h-11 items-center rounded-full bg-chip px-5 text-[14px] font-semibold text-ink hover:bg-[#28282d]">
            Manage your copy
          </Link>
        </div>
      )}

      {s.author.isYou && (
        <div>
          <h3 className="text-[14px] font-semibold">Your earnings from it</h3>
          {earnings.error ? (
            <Failure error={earnings.error} onRetry={earnings.reload} compact className="mt-2" />
          ) : !earnings.data ? (
            <Skeleton className="mt-2 h-24" />
          ) : (
            <div className="mt-2">
              <Fact label="Accrued, not yet paid" value={usd(accrued)} />
              <Fact label="Settled to you" value={usd(settled)} />
              {pct != null && <Fact label={`Yours after the ${pct}% marketplace fee`} value={usd(net ?? creatorNet(accrued + settled, pct))} last />}
              {pct == null && <Fact label="Subscribers paying" value={mine.reduce((a, r) => Math.max(a, r.subscribers), 0)} last />}
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-faint">Who copies a strategy stays private; only the count is public.</p>
    </div>
  );
}

function Hero({
  s,
  logos,
  leverage,
  following,
  onSubscribe,
}: {
  s: StrategyDetail;
  logos: Record<string, string | null>;
  leverage?: number;
  following: boolean;
  onSubscribe: () => void;
}) {
  const fwd = s.forward;
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const live = fwd.daysLive > 0;
  return (
    <section className="relative isolate overflow-hidden rounded-panel bg-panel p-5 sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-40 -z-10 h-80 w-[560px] rounded-full bg-white/[0.04] blur-3xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <div className="flex items-start gap-4">
            <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={56} />
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight sm:text-[26px]">{s.title}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-mute">
                <VerdictBadge verdict={s.luck?.verdict} />
                <span>{`${s.instrument.label} · ${s.timeframe} bars · ${sideText(s.side, leverage)}`}</span>
                <span aria-hidden>·</span>
                <span>
                  {s.author.isYou ? "by you" : <>by <span className="num text-ink-2">{s.author.wallet ? shortAddress(s.author.wallet) : "unknown"}</span></>}
                  {s.author.agent ? " (agent)" : ""}
                </span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <Icon name="lock" size={12} /> {s.sealed ? "Sealed rules" : "Open rules"}
                </span>
                {s.status !== "listed" && <span className="rounded bg-white/[0.06] px-1.5 text-[11px] capitalize text-ink-2">{s.status}</span>}
              </div>
            </div>
          </div>
          {s.about && (
            <div className="mt-4 max-w-[680px]">
              <p className={cx("text-[14px] leading-relaxed text-ink-2", !more && "line-clamp-2")}>{s.about}</p>
              {s.about.length > 180 && (
                <button type="button" onClick={() => setMore(!more)} className="mt-1 text-[12px] text-ink hover:underline">
                  {more ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:items-end lg:text-right">
          <div>
            <p className="text-[12px] text-mute" title={PLAIN.forward}>
              Live return
            </p>
            <p className={cx("num mt-0.5 text-[40px] font-semibold leading-none tracking-tight", live ? toneCls(fwd.returnPct) : "text-ink")}>
              <Ticker value={fwd.returnPct} format={(n) => returnPct(n)} />
            </p>
            <p className="num mt-1.5 text-[12px] text-mute">
              {s.firstListedAt ? `Live since ${day(s.firstListedAt)} · ${daysLive(fwd.daysLive).toLowerCase()}` : daysLive(fwd.daysLive)}
              {fwd.open ? ` · open ${fwd.open.side}${fwd.open.unrealisedPct !== null ? ` ${returnPct(fwd.open.unrealisedPct)} on margin` : ""}` : ""}
            </p>
          </div>
          <div className="flex gap-2 lg:justify-end [&>*:first-child]:min-w-0 [&>*:first-child]:flex-1 sm:[&>*:first-child]:flex-none">
            {s.author.isYou && s.status === "draft" ? (
              <Link href={`/strategies/new?draft=${encodeURIComponent(s.id)}`} className="inline-flex h-11 items-center rounded-full bg-btn px-6 text-[14px] font-semibold text-btn-ink hover:bg-btn-hover">
                Finish and list it
              </Link>
            ) : s.author.isYou ? (
              <Link href="/strategies/me" className="inline-flex h-11 items-center rounded-full bg-chip px-5 text-[14px] font-semibold text-ink hover:bg-[#28282d]">
                My strategies and earnings
              </Link>
            ) : following ? (
              <Link href="/strategies/me?tab=following" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-select px-5 text-[14px] font-semibold text-ink hover:bg-white/[0.14]">
                <Icon name="check" size={16} strokeWidth={2.2} /> Copying
              </Link>
            ) : s.status === "listed" ? (
              <Button size="lg" className="xs-press px-6" onClick={onSubscribe} icon="copy">
                Copy<span className="hidden sm:inline"> · {priceLabel(s.price)}</span>
              </Button>
            ) : (
              <Button size="lg" kind="grey" disabled>
                Unlisted · not taking subscribers
              </Button>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.href).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                });
              }}
              aria-label={copied ? "Link copied" : "Copy link"}
              className="xs-press inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-chip text-[13px] font-medium text-ink-2 hover:bg-[#28282d] hover:text-ink sm:w-auto sm:px-4"
            >
              <Icon name={copied ? "check" : "link"} size={15} /> <span className="hidden sm:inline">{copied ? "Copied" : "Copy link"}</span>
            </button>
            <Link
              href={`/strategies/compare?ids=${encodeURIComponent(s.id)}`}
              aria-label="Compare with others"
              className="xs-press inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-chip text-[13px] font-medium text-ink-2 hover:bg-[#28282d] hover:text-ink sm:w-auto sm:px-4"
            >
              <Icon name="layers" size={15} /> <span className="hidden sm:inline">Compare</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The forward record beside the backtest: two figures to compare, and the curve of whichever is chosen. */
function Curves({ s }: { s: StrategyDetail }) {
  const fwd = s.forward;
  const bt = s.backtest;
  const forwardPts = useMemo(() => asReturnSeries(fwd.equity), [fwd.equity]);
  const backtestPts = useMemo(() => (bt ? asReturnSeries(bt.equity) : []), [bt]);
  const [curve, setCurve] = useState<"forward" | "backtest">(forwardPts.length > 1 || !bt ? "forward" : "backtest");
  const shown = curve === "forward" ? forwardPts : backtestPts;
  const intraday = s.timeframe !== "1d";

  const option = (k: "forward" | "backtest", label: string, value: string, tone: string, sub: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={curve === k}
      onClick={() => setCurve(k)}
      className={cx(
        "min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60",
        curve === k ? "bg-select" : "hover:bg-white/[0.04]",
      )}
    >
      <span className={cx("block text-[12px] font-medium", curve === k ? "text-ink" : "text-mute")}>{label}</span>
      <span className={cx("num mt-0.5 block text-[20px] font-semibold leading-tight", tone)}>{value}</span>
      <span className="mt-0.5 block truncate text-[11px] text-mute">{sub}</span>
    </button>
  );

  return (
    <section aria-label="Live record and backtest" className="overflow-hidden rounded-panel bg-panel">
      <div role="radiogroup" aria-label="Which curve" className="flex gap-1 p-2">
        {option(
          "forward",
          "Live record",
          returnPct(fwd.returnPct),
          fwd.daysLive > 0 ? toneCls(fwd.returnPct) : "text-ink",
          `${fwd.closedTrades} closed · ${daysLive(fwd.daysLive).toLowerCase()}`,
        )}
        {option(
          "backtest",
          "Backtest",
          bt ? returnPct(bt.metrics.totalReturnPct) : "—",
          bt ? toneCls(bt.metrics.totalReturnPct) : "text-mute",
          bt ? `${bt.metrics.trades} trade${bt.metrics.trades === 1 ? "" : "s"} · ${bt.range.bars} bars · ${day(bt.range.from)} to ${day(bt.range.to)}` : "Not backtested",
        )}
      </div>
      <div className="relative h-[280px] border-t border-line sm:h-[320px]">
        {shown.length > 1 ? (
          <EquityChart key={curve} points={shown} intraday={intraday} label={curve === "forward" ? "Live equity since listing" : "Backtest equity"} className="xs-draw h-full w-full" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-raise text-mute">
              <Icon name="pulse" size={20} />
            </span>
            <p className="text-[14px] font-semibold text-ink">{curve === "forward" ? "No closed trade yet" : "No backtest of these rules"}</p>
            {curve === "forward" && backtestPts.length > 1 && (
              <Button kind="grey" className="mt-1 h-11 px-4 sm:h-8" onClick={() => setCurve("backtest")}>
                See the backtest
              </Button>
            )}
          </div>
        )}
      </div>
      {curve === "backtest" && bt && (
        <p className="flex items-center gap-1 border-t border-line px-4 py-2 text-[11px] text-faint">
          Past results are no promise
          <InfoTip label="About the backtest" align="left">{PLAIN.backtest}</InfoTip>
        </p>
      )}
    </section>
  );
}

function SubscribeCard({
  s,
  leverage,
  following,
  onSubscribe,
}: {
  s: StrategyDetail;
  leverage?: number;
  following: { budget: number; auto: boolean; since: string } | null;
  onSubscribe: () => void;
}) {
  const split = feeSplit(s.price, s.marketFeePct);
  return (
    <section aria-label="Copy" className="rounded-panel bg-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] text-mute">Price</p>
          <p className="mt-0.5 text-[24px] font-semibold leading-tight">{priceLabel(s.price)}</p>
        </div>
        <img src="/art/scenes/copy-trade.png" alt="" width={64} height={64} className="xs-pop -my-2 h-16 w-16 shrink-0 object-contain" />
      </div>
      <div className="mt-3">
        <Fact label="Trades" value={`${s.instrument.label} · ${sideText(s.side, leverage)}`} text />
        <Fact label="Copying it" value={s.subscribers} />
        {split && <Fact label={`Marketplace fee (${split.pct}%)`} value={split.marketplace} text />}
        <Fact label="Signals" value={s.instrument.kind === "perp" ? "Ask first, signed by you" : "Ask first, or run in your limits"} last text />
      </div>
      <div className="mt-4">
        {s.author.isYou ? (
          <p className="rounded-xl bg-raise px-4 py-3 text-[13px] text-ink-2">{s.status === "draft" ? "Draft · only you see it" : "Your strategy"}</p>
        ) : following ? (
          <div className="space-y-2">
            <p className="flex items-start gap-2 rounded-xl bg-select px-4 py-3 text-[12px] leading-relaxed text-ink">
              <Icon name="check" size={14} className="mt-0.5 shrink-0 text-ink" strokeWidth={2.2} />
              <span className="num">
                Copying · {usd(following.budget)} budget · since {day(following.since)} · {following.auto ? "runs in your limits" : "asks first"}
              </span>
            </p>
            <Link href="/strategies/me?tab=following" className="inline-flex h-11 w-full items-center justify-center rounded-full bg-chip text-[14px] font-semibold text-ink hover:bg-[#28282d]">
              Manage or stop copying
            </Link>
          </div>
        ) : s.status === "listed" ? (
          <Button size="lg" className="w-full" onClick={onSubscribe} icon="copy">
            Copy strategy
          </Button>
        ) : (
          <Button size="lg" kind="grey" className="w-full" disabled>
            Unlisted · not taking subscribers
          </Button>
        )}
      </div>
    </section>
  );
}

function LuckCard({ s, onOpen }: { s: StrategyDetail; onOpen: () => void }) {
  if (!s.luck)
    return (
      <section className="rounded-panel bg-panel p-5">
        <p className="text-[14px] font-semibold">Luck score</p>
        <p className="mt-1 text-[12px] text-mute">Not scored yet</p>
      </section>
    );
  return (
    <section aria-label="Luck score" className="rounded-panel bg-panel p-5">
      <div className="flex items-start gap-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-mute">Luck score</p>
          <p className="mt-0.5 text-[20px] font-semibold leading-tight">{VERDICT_LABEL[s.luck.verdict]}</p>
          <p className="num mt-0.5 text-[12px] text-mute">
            Skill score {ratio(s.luck.deflatedSharpe)} · {s.luck.variantsTried} tried
          </p>
        </div>
        <VerdictMedal verdict={s.luck.verdict} size={60} />
      </div>
      <button type="button" onClick={onOpen} className="mt-2 inline-flex h-11 items-center gap-1 text-[12px] font-medium text-ink hover:underline">
        How it’s scored <Icon name="chevronRight" size={12} />
      </button>
    </section>
  );
}

function ProofCard({ v, failed, loading, onOpen }: { v?: Verification; failed: boolean; loading: boolean; onOpen: () => void }) {
  const state = proofState(v, failed);
  const bad = state === "broken" || state === "mismatch";
  return (
    <section aria-label="Proof" className="rounded-panel bg-panel p-5">
      <div className="flex items-start gap-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-mute">Proof</p>
          <p className={cx("mt-0.5 text-[16px] font-semibold leading-tight", bad && "text-down")}>{loading && !v ? PROOF_LABEL.checking : PROOF_LABEL[state]}</p>
        </div>
        {bad ? (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-down/10 text-down">
            <Icon name="alert" size={18} />
          </span>
        ) : (
          <img
            key={loading && !v ? "thinking" : "receipt"}
            src={loading && !v ? "/art/scenes/agent-thinking.png" : "/art/scenes/l-receipts.png"}
            alt=""
            width={56}
            height={56}
            className="xs-pop -my-1 h-14 w-14 shrink-0 object-contain"
          />
        )}
      </div>
      <div className="mt-3">
        {v ? (
          <>
            <Fact label="Signals on the chain" value={v.chain.length} tone={v.chain.ok ? undefined : "down"} />
            <Fact label="Head" value={shortHash(v.chain.head, 6, 6)} />
            <Fact label="Anchors read back" value={`${v.anchors.filter((a) => a.ok).length} of ${v.anchors.length}`} last />
          </>
        ) : failed ? (
          <p className="text-[12px] text-mute">Checker unavailable</p>
        ) : (
          <div className="space-y-2">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        )}
      </div>
      <button type="button" onClick={onOpen} className="mt-2 inline-flex h-11 items-center gap-1 text-[12px] font-medium text-ink hover:underline">
        Check it yourself <Icon name="chevronRight" size={12} />
      </button>
    </section>
  );
}

function BacktestCard({ bt }: { bt: BacktestReport }) {
  const m = bt.metrics;
  const cells: { k: string; v: string; tone?: string }[] = [
    { k: "Total return", v: returnPct(m.totalReturnPct), tone: toneCls(m.totalReturnPct) },
    { k: "CAGR", v: returnPct(m.cagrPct), tone: toneCls(m.cagrPct) },
    { k: "Return per unit of risk", v: ratio(m.sharpe) },
    { k: "Sortino", v: ratio(m.sortino) },
    { k: "Max drawdown", v: plainPct(m.maxDrawdownPct) },
    { k: "Win rate", v: `${plainPct(m.winRatePct, 0)} of ${m.trades}` },
    { k: "Time in market", v: plainPct(m.exposurePct, 0) },
  ];
  return (
    <section aria-label="Backtest figures" className="rounded-panel bg-panel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[14px] font-semibold">Backtest figures</h2>
        <p className="text-[12px] text-mute">
          {bt.range.bars} real {bt.timeframe} bars · {day(bt.range.from)} to {day(bt.range.to)}
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 xl:grid-cols-7">
        {cells.map((c) => (
          <div key={c.k} className="min-w-0">
            <dt className="truncate text-[12px] text-mute">{c.k}</dt>
            <dd className={cx("num mt-0.5 text-[17px] font-semibold", c.tone)}>{c.v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Other listings: the same author's first, then the same market's, from the market list the other pages share. */
function MoreCard({ s }: { s: StrategyDetail }) {
  const list = useApi(KEYS.list("deflated_sharpe"), () => market.list({ sort: "deflated_sharpe" }), { refreshMs: 60_000 });
  const others = useMemo(() => {
    const rows = (list.data?.strategies ?? []).filter((r) => r.id !== s.id);
    const same = (r: (typeof rows)[number]) => (r.author.wallet && r.author.wallet === s.author.wallet ? 0 : r.instrument.kind === s.instrument.kind ? 1 : 2);
    return [...rows].sort((a, b) => same(a) - same(b)).slice(0, 4);
  }, [list.data, s.id, s.author.wallet, s.instrument.kind]);
  const logos = useLogos(useMemo(() => others.map((r) => instrumentSymbol(r.instrument.label, r.instrument.kind)), [others]));
  if (list.error || (list.data && others.length === 0)) return null;
  return (
    <section aria-label="More strategies" className="rounded-panel bg-panel p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">More strategies</h2>
        <Link href="/strategies" className="inline-flex h-11 items-center text-[12px] font-medium text-ink hover:underline sm:h-auto">
          See the market
        </Link>
      </div>
      {!list.data ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Skeleton className="h-[60px]" />
          <Skeleton className="h-[60px]" />
        </div>
      ) : (
        <ul className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {others.map((r) => (
            <li key={r.id} className="min-w-0 border-b border-line last:border-b-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
              <Link href={`/strategies/${encodeURIComponent(r.id)}`} className="group flex min-h-[60px] items-center gap-3 py-2.5">
                <InstrumentMark label={r.instrument.label} kind={r.instrument.kind} logos={logos} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium group-hover:underline">{r.title}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-mute">
                    <VerdictBadge verdict={r.luck?.verdict} />
                    <span className="truncate">{r.author.wallet && r.author.wallet === s.author.wallet ? "Same author" : `${r.instrument.label} · ${r.timeframe}`}</span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={cx("num block text-[13px] font-semibold", toneCls(r.forward.returnPct))}>{returnPct(r.forward.returnPct)}</span>
                  <span className="block text-[11px] text-mute">live</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Skeletons in the page's own layout: the hero, the curve, four tiles, the rail. */
function Loading() {
  return (
    <Page>
      <Skeleton className="mb-3 h-4 w-56" />
      <div className="rounded-panel bg-panel p-6" aria-busy="true" aria-label="Loading the strategy">
        <div className="flex items-start gap-4">
          <Skeleton className="h-14 w-14 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-2/3 max-w-[420px]" />
            <Skeleton className="h-3.5 w-1/2 max-w-[360px]" />
          </div>
          <Skeleton className="hidden h-10 w-32 sm:block" />
        </div>
        <Skeleton className="mt-5 h-4 w-3/4 max-w-[560px]" />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-2">
          <Skeleton className="h-[400px] rounded-panel" />
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[104px] rounded-panel" />
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Skeleton className="h-[250px] rounded-panel" />
          <Skeleton className="h-[200px] rounded-panel" />
        </div>
      </div>
    </Page>
  );
}
