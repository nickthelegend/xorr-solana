"use client";
/**
 * One Strategy Market listing on the web (2026-11-19), laid out as a lead-trader page (Binance, eToro) crossed with a
 * Composer strategy page: who made it and what it trades, the forward return as the one big figure, the forward record
 * beside the backtest, four stat tiles, then Trades / Luck / Costs / Proof. The right rail holds the subscribe action,
 * the luck verdict with its medallion, and the proof, which `GET /market/strategies/:id/verify` recomputes on demand.
 *
 * Every figure is the executor's (`GET /market/strategies/:id` and `/verify`); a part it did not send is said missing.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, CopyButton, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { ApiError } from "@/lib/errors";
import { shortAddress, usd } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import {
  PLAIN,
  PROOF_LABEL,
  VERDICT_LABEL,
  VERDICT_MEANING,
  anchorStatus,
  asReturnSeries,
  day,
  dayTime,
  daysLive,
  explorerTx,
  instrumentSymbol,
  leverageOf,
  plainPct,
  priceLabel,
  proofState,
  ratio,
  returnPct,
  shortHash,
  sideText,
  signalLine,
  type BacktestReport,
  type Metrics,
  type StrategyDetail,
  type Verification,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { EquityChart } from "@/components/strategy/EquityChart";
import { Crumbs, Fact, InstrumentMark, Page, RuleChips, StatTile, VerdictBadge, VerdictMedal } from "@/components/strategy/parts";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { SlidingTabs, Ticker } from "@/components/strategy/motion";

type Tab = "trades" | "luck" | "costs" | "proof";
const TABS: { value: Tab; label: string }[] = [
  { value: "trades", label: "Trades" },
  { value: "luck", label: "Luck" },
  { value: "costs", label: "Costs" },
  { value: "proof", label: "Proof" },
];

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "text-ink" : n > 0 ? "text-up" : "text-down");
const toneOf = (n: number): "up" | "down" | "flat" => (n > 0 ? "up" : n < 0 ? "down" : "flat");

export default function StrategyPage() {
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
            <Empty art="search" title="No such strategy" detail="It may be a draft only its author can see, or the link is mistyped." action={{ label: "Back to the market", href: "/strategies" }} />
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
  const logos = useLogos(useMemo(() => [instrumentSymbol(s.instrument.label, s.instrument.kind)], [s.instrument.label, s.instrument.kind]));
  // Stamped with when it answered, so the Proof tab can say when the record was last checked.
  const verify = useApi(KEYS.verify(s.id), async () => ({ ...(await market.verify(s.id)), checkedAt: Date.now() }), { staleMs: 60_000 });
  const subs = useApi(KEYS.subscriptions, () => market.subscriptions("active"));
  const following = subs.data?.subscriptions.find((x) => x.strategyId === s.id && x.status === "active");
  const [tab, setTab] = useState<Tab>("trades");
  const [subscribing, setSubscribing] = useState(false);
  const leverage = leverageOf(s);
  const fwd = s.forward;
  const traded = fwd.closedTrades > 0 || !!fwd.open;
  const bt = s.backtest;

  function openTab(t: Tab) {
    setTab(t);
    requestAnimationFrame(() => document.getElementById("strategy-tabs")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  }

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
          <Curves s={s} />
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            <StatTile
              label="Deflated Sharpe"
              tag="luck"
              className="xs-rise"
              value={s.luck ? <Ticker value={s.luck.deflatedSharpe} format={(n) => ratio(n)} /> : "—"}
              sub={
                s.luck ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <VerdictBadge verdict={s.luck.verdict} />
                    {`${s.luck.variantsTried} variant${s.luck.variantsTried === 1 ? "" : "s"} tried`}
                  </span>
                ) : (
                  "Not scored yet"
                )
              }
            />
            <StatTile
              label="Closed trades"
              tag="live"
              className="xs-rise [--xs-i:1]"
              value={String(fwd.closedTrades)}
              sub={fwd.hitRatePct !== null ? `${plainPct(fwd.hitRatePct, 0)} hit · backtest ${bt?.metrics.trades ?? "—"}` : `None since listing · backtest ${bt?.metrics.trades ?? "—"}`}
            />
            <StatTile
              label="Max drawdown"
              className="xs-rise [--xs-i:2]"
              tag={traded ? "live" : "backtest"}
              value={traded ? plainPct(fwd.maxDrawdownPct) : bt ? plainPct(bt.metrics.maxDrawdownPct) : "—"}
              sub={traded ? `Backtest ${bt ? plainPct(bt.metrics.maxDrawdownPct) : "—"}` : "Worst fall from a high"}
            />
            <StatTile
              label="Win rate"
              className="xs-rise [--xs-i:3]"
              tag={fwd.hitRatePct !== null ? "live" : "backtest"}
              value={fwd.hitRatePct !== null ? plainPct(fwd.hitRatePct, 0) : bt ? plainPct(bt.metrics.winRatePct, 0) : "—"}
              sub={fwd.hitRatePct !== null ? `${fwd.wins} of ${fwd.closedTrades} won · backtest ${bt ? plainPct(bt.metrics.winRatePct, 0) : "—"}` : bt ? `Of ${bt.metrics.trades} backtest trades` : "No backtest"}
            />
          </div>

          <section id="strategy-tabs" className="scroll-mt-20 overflow-hidden rounded-panel bg-panel">
            <SlidingTabs label="Strategy details" idPrefix="strategy" items={TABS} value={tab} onChange={setTab} panelClassName="p-4 sm:p-5">
              {tab === "trades" && <Trades s={s} />}
              {tab === "luck" && <LuckTab s={s} />}
              {tab === "costs" && <Costs bt={bt} />}
              {tab === "proof" && <Proof v={verify.data} error={verify.error} loading={verify.loading} recheck={verify.reload} />}
            </SlidingTabs>
          </section>
          {bt && <BacktestCard bt={bt} />}
          <MoreCard s={s} />
        </div>

        <aside className="min-w-0 space-y-2 lg:sticky lg:top-[64px] lg:self-start">
          <div className="xs-rise">
            <SubscribeCard s={s} leverage={leverage} following={following ? { budget: following.budgetUsdc, auto: following.autoExecute, since: following.startedAt } : null} onSubscribe={() => setSubscribing(true)} />
          </div>
          <div className="xs-rise [--xs-i:1]">
            <LuckCard s={s} onOpen={() => openTab("luck")} />
          </div>
          <div className="xs-rise [--xs-i:2]">
            <ProofCard v={verify.data} failed={!!verify.error && !verify.data} loading={verify.loading} onOpen={() => openTab("proof")} />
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
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-40 -z-10 h-80 w-[560px] rounded-full bg-peri/[0.10] blur-3xl" />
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
                <button type="button" onClick={() => setMore(!more)} className="mt-1 text-[12px] text-peri hover:underline">
                  {more ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:items-end lg:text-right">
          <div>
            <p className="text-[12px] text-mute" title={PLAIN.forward}>
              Forward return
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
              <Link href="/strategies/me" className="inline-flex h-11 items-center rounded-full bg-chip px-5 text-[14px] font-semibold text-ink hover:bg-[#26232f]">
                My strategies and earnings
              </Link>
            ) : following ? (
              <Link href="/strategies/me?tab=following" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-peri-tint px-5 text-[14px] font-semibold text-peri hover:bg-peri/25">
                <Icon name="check" size={16} strokeWidth={2.2} /> Following
              </Link>
            ) : s.status === "listed" ? (
              <Button size="lg" className="xs-press px-6" onClick={onSubscribe}>
                Subscribe<span className="hidden sm:inline"> · {priceLabel(s.price)}</span>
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
              className="xs-press inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-chip text-[13px] font-medium text-ink-2 hover:bg-[#26232f] hover:text-ink sm:w-auto sm:px-4"
            >
              <Icon name={copied ? "check" : "link"} size={15} /> <span className="hidden sm:inline">{copied ? "Copied" : "Copy link"}</span>
            </button>
            <Link
              href={`/strategies/compare?ids=${encodeURIComponent(s.id)}`}
              aria-label="Compare with others"
              className="xs-press inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-chip text-[13px] font-medium text-ink-2 hover:bg-[#26232f] hover:text-ink sm:w-auto sm:px-4"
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
        "min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-peri/60",
        curve === k ? "bg-peri-tint" : "hover:bg-white/[0.04]",
      )}
    >
      <span className={cx("block text-[12px] font-medium", curve === k ? "text-peri" : "text-mute")}>{label}</span>
      <span className={cx("num mt-0.5 block text-[20px] font-semibold leading-tight", tone)}>{value}</span>
      <span className="mt-0.5 block truncate text-[11px] text-mute">{sub}</span>
    </button>
  );

  return (
    <section aria-label="Forward record and backtest" className="overflow-hidden rounded-panel bg-panel">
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
          bt ? `${bt.metrics.trades} trades · ${bt.range.bars} bars · ${day(bt.range.from)} to ${day(bt.range.to)}` : "Not backtested",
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
            <p className="text-[13px] font-medium text-ink-2">{curve === "forward" ? "No closed trade yet" : "No backtest of these rules"}</p>
            <p className="max-w-sm text-[12px] leading-relaxed text-mute">
              {curve === "forward"
                ? "The live curve starts at its first closed trade."
                : "The author has not run a backtest of these exact rules."}
            </p>
            {curve === "forward" && backtestPts.length > 1 && (
              <Button kind="grey" className="mt-1 h-11 px-4 sm:h-8" onClick={() => setCurve("backtest")}>
                See the backtest
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-faint">
        {curve === "forward"
          ? "Live: the move since listing, marked at each closed trade."
          : bt
            ? `${PLAIN.backtest} Past results are no promise.`
            : "No backtest."}
      </p>
    </section>
  );
}

function Trades({ s }: { s: StrategyDetail }) {
  const latest = useMemo(() => [...s.signals].reverse(), [s.signals]);
  const [all, setAll] = useState(false);
  const shown = all ? latest : latest.slice(0, 12);
  const fwd = s.forward;
  return (
    <div className="space-y-6">
      {s.rules ? (
        <div className="space-y-3">
          <h3 className="text-[14px] font-semibold">{s.author.isYou && s.sealed ? "Rules (only you see these)" : "Rules"}</h3>
          <RuleChips rules={s.rules} />
          {s.summary && <p className="text-[12px] leading-relaxed text-mute">{s.summary}</p>}
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-xl bg-raise p-4">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-peri" />
          <div className="min-w-0 text-[12px] leading-relaxed text-mute">
            <p className="text-[13px] font-semibold text-ink">Sealed rules</p>
            <p className="mt-1">{PLAIN.sealed}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-mute">Rules hash</span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="num text-ink-2" title={s.commitment ?? undefined}>{shortHash(s.commitment, 8, 6)}</span>
                {s.commitment && <CopyButton value={s.commitment} label="Copy the rules hash" />}
              </span>
            </p>
          </div>
        </div>
      )}

      {fwd.open && (
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-raise p-4 text-[12px] sm:grid-cols-4">
          <div>
            <p className="text-mute">Open position</p>
            <p className="mt-0.5 font-semibold capitalize">{fwd.open.side}</p>
          </div>
          <div>
            <p className="text-mute">Entry</p>
            <p className="num mt-0.5 font-semibold">{usd(fwd.open.entryPrice)}</p>
          </div>
          <div>
            <p className="text-mute">Mark</p>
            <p className="num mt-0.5 font-semibold">{fwd.open.markPrice !== null ? usd(fwd.open.markPrice) : "No live mark"}</p>
          </div>
          <div>
            <p className="text-mute">Unrealised</p>
            <p className={cx("num mt-0.5 font-semibold", toneCls(fwd.open.unrealisedPct))}>{fwd.open.unrealisedPct !== null ? `${returnPct(fwd.open.unrealisedPct)} on margin` : "—"}</p>
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-end justify-between gap-3">
          <h3 className="text-[14px] font-semibold">The record</h3>
          <span className="text-[12px] text-mute">
            {s.signals.length} signal{s.signals.length === 1 ? "" : "s"} · latest first
          </span>
        </div>
        {latest.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-mute">Nothing on the record yet.</p>
        ) : (
          <ol className="divide-y divide-line">
            {shown.map((sig) => (
              <li key={sig.seq} className="flex min-h-[52px] items-center gap-3 py-2">
                <span className="num w-9 shrink-0 text-[12px] text-faint">#{sig.seq}</span>
                <span
                  className={cx(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                    sig.kind === "entry" ? (sig.body.side === "short" ? "bg-down/10 text-down" : "bg-up/10 text-up") : sig.kind === "exit" ? "bg-white/[0.06] text-ink-2" : "bg-peri-tint text-peri",
                  )}
                >
                  <Icon name={sig.kind === "entry" ? "arrowUpRight" : sig.kind === "exit" ? "close" : sig.kind === "listed" ? "check" : "dot"} size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="num truncate text-[13px] font-medium">{signalLine(sig.kind, sig.body)}</p>
                  <p className="num truncate text-[11px] text-mute">
                    {dayTime(sig.at)} · <span title={sig.hash}>{shortHash(sig.hash, 8, 6)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {latest.length > 12 && (
          <button type="button" onClick={() => setAll(!all)} className="mt-2 h-11 text-[12px] font-medium text-peri hover:underline">
            {all ? "Show the latest 12" : `Show all ${latest.length}`}
          </button>
        )}
      </div>
    </div>
  );
}

const wfCols: { label: string; get: (m: Metrics) => ReactNode; tone?: (m: Metrics) => string }[] = [
  { label: "Return", get: (m) => returnPct(m.totalReturnPct), tone: (m) => toneCls(m.totalReturnPct) },
  { label: "Sharpe", get: (m) => ratio(m.sharpe) },
  { label: "Max DD", get: (m) => plainPct(m.maxDrawdownPct) },
  { label: "Win rate", get: (m) => plainPct(m.winRatePct, 0) },
  { label: "Trades", get: (m) => m.trades },
];

function LuckTab({ s }: { s: StrategyDetail }) {
  const luck = s.luck;
  const wf = s.backtest?.walkForward;
  if (!luck) return <Empty icon="target" title="Not scored for luck yet" detail="A luck score comes with a backtest." />;
  const why = luck.why.replace("{n}", String(luck.variantsTried));
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <VerdictMedal verdict={luck.verdict} size={72} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[18px] font-semibold">{VERDICT_LABEL[luck.verdict]}</h3>
            <span className="num text-[12px] text-mute" title={PLAIN.deflatedSharpe}>
              Deflated Sharpe {ratio(luck.deflatedSharpe)}
            </span>
          </div>
          <p className="mt-1.5 max-w-[640px] text-[14px] leading-relaxed text-ink">{VERDICT_MEANING[luck.verdict]}</p>
          <p className="mt-1.5 max-w-[640px] text-[13px] leading-relaxed text-mute">{why}</p>
          <p className="mt-2 max-w-[640px] text-[12px] leading-relaxed text-faint">
            <span className="text-ink-2">Deflated Sharpe:</span> {PLAIN.deflatedSharpe.toLowerCase()}
          </p>
        </div>
      </div>

      {wf && (
        <div>
          <h3 className="text-[14px] font-semibold">Walk-forward</h3>
          <p className="mt-0.5 text-[12px] text-mute">
            {PLAIN.walkForward} The split is {day(wf.splitAt)}. {wf.variantsSwept} versions tried{wf.chosenIsAsWritten ? "; the best is the rules as written." : "; the best isn’t the rules as written."}
          </p>
          <div className="scroll mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-9 border-b border-line">
                  <th className="pr-3 font-normal">Slice</th>
                  {wfCols.map((c) => (
                    <th key={c.label} className="px-3 text-right font-normal">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Tuned on the first 70%", wf.inSample],
                    ["Run on the last 30% (unseen)", wf.outOfSample],
                    ["As written, on the last 30%", wf.outOfSampleAsWritten],
                  ] as const
                ).map(([label, m]) => (
                  <tr key={label} className="h-11 border-b border-line last:border-b-0">
                    <td className="pr-3 text-ink-2">{label}</td>
                    {wfCols.map((c) => (
                      <td key={c.label} className={cx("num px-3 text-right", c.tone?.(m))}>
                        {c.get(m)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid gap-x-8 sm:grid-cols-2">
        <div>
          <Fact label="Deflated Sharpe" value={ratio(luck.deflatedSharpe, 3)} hint="The probability-weighted Sharpe after counting every version tried" />
          <Fact label="Sharpe luck alone could reach" value={ratio(luck.luckBenchmarkSharpe, 3)} last />
        </div>
        <div>
          <Fact label="Versions its author tried" value={luck.variantsTried} />
          <Fact label="Return on unseen history" value={returnPct(luck.oosReturn)} tone={toneOf(luck.oosReturn)} last />
        </div>
      </div>
    </div>
  );
}

function Costs({ bt }: { bt: BacktestReport | null }) {
  if (!bt) return <Empty icon="coins" title="No backtest yet" detail="Costs come with a backtest." />;
  const c = bt.costs;
  return (
    <div className="space-y-6">
      <div className="grid gap-x-8 sm:grid-cols-2">
        <div>
          <Fact label="Fee, each side" value={plainPct(c.feePct, 3)} hint={c.feeSource} />
          <Fact label="Slippage, each side" value={plainPct(c.slippagePct, 2)} last />
        </div>
        <div>
          <Fact label="Funding" value={c.fundingSource ? "Venue’s hourly rate" : "None (spot)"} text />
          <Fact label="Fills" value={bt.closeOnly ? "Closes only" : "Open, high, low, close"} last text />
        </div>
      </div>
      <div>
        <h3 className="text-[14px] font-semibold">What the backtest assumes</h3>
        <ul className="mt-2 space-y-2">
          {c.assumptions.map((a) => (
            <li key={a} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-2">
              <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-peri" />
              {a}
            </li>
          ))}
          {c.liquidation && (
            <li className="flex gap-2.5 text-[13px] leading-relaxed text-ink-2">
              <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-warn" />
              {c.liquidation}
            </li>
          )}
        </ul>
      </div>
      <div className="rounded-xl bg-raise p-4 text-[12px] leading-relaxed text-mute">
        <p>
          <span className="text-ink-2">Prices:</span> {bt.source}
        </p>
        {bt.fundingSource && (
          <p className="mt-1">
            <span className="text-ink-2">Funding:</span> {bt.fundingSource}
          </p>
        )}
        <p className="mt-1">
          <span className="text-ink-2">Range:</span> {bt.range.bars} real {bt.timeframe} bars, {day(bt.range.from)} to {day(bt.range.to)}, after {bt.range.warmupBars} warm-up bars
        </p>
      </div>
    </div>
  );
}

function Proof({ v, error, loading, recheck }: { v?: Verification & { checkedAt: number }; error?: unknown; loading: boolean; recheck: () => void }) {
  const checkedAt = v?.checkedAt;
  const state = proofState(v, !!error);
  const bad = state === "broken" || state === "mismatch";
  const [allAnchors, setAllAnchors] = useState(false);
  const anchors = v ? (allAnchors ? v.anchors : v.anchors.slice(0, 3)) : [];
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {loading ? (
            <img key="thinking" src="/art/scenes/agent-thinking.png" alt="" width={64} height={64} className="xs-pop h-16 w-16 shrink-0 object-contain" />
          ) : bad ? (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-down/10 text-down">
              <Icon name="alert" size={18} />
            </span>
          ) : (
            <img key="receipt" src="/art/scenes/l-receipts.png" alt="" width={64} height={64} className="xs-pop h-16 w-16 shrink-0 object-contain" />
          )}
          <div className="min-w-0">
            <p className={cx("text-[16px] font-semibold", bad && !loading && "text-down")}>{loading ? PROOF_LABEL.checking : PROOF_LABEL[state]}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
              {loading ? "Re-hashing every trade and reading the stamps back from Solana…" : v ? v.verdict : error ? "The checker did not answer." : ""}
            </p>
            {checkedAt && !loading && <p className="num mt-1 text-[11px] text-faint">Checked {dayTime(checkedAt)}</p>}
          </div>
        </div>
        <Button kind="primary" size="lg" icon="refresh" disabled={loading} onClick={recheck} className="shrink-0">
          {loading ? "Verifying…" : "Verify"}
        </Button>
      </div>

      {error && !v ? (
        <Failure error={error} onRetry={recheck} compact />
      ) : !v ? (
        <div className="space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <>
          <div>
            <Fact
              label="Chain from genesis"
              value={v.chain.ok ? `${v.chain.length} signal${v.chain.length === 1 ? "" : "s"}, all hash correctly` : `Broken at ${v.chain.brokenAt ?? "?"}`}
              tone={v.chain.ok ? "peri" : "down"}
              text
            />
            <Fact
              label="Head"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <span title={v.chain.head}>{shortHash(v.chain.head, 10, 8)}</span>
                  {v.chain.head && <CopyButton value={v.chain.head} label="Copy the chain head" />}
                </span>
              }
            />
            <Fact
              label="Rules hash"
              value={
                v.rulesCommitment ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span title={v.rulesCommitment}>{shortHash(v.rulesCommitment, 10, 8)}</span>
                    <CopyButton value={v.rulesCommitment} label="Copy the rules hash" />
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <Fact label="Read from" value={v.cluster ? `${v.cluster.key.replace("solana-", "Solana ")} · ${v.cluster.rpcHost}` : "—"} last text />
          </div>

          <div>
            <div className="mb-2 flex items-end justify-between gap-3">
              <h3 className="text-[14px] font-semibold">Anchors on Solana</h3>
              <span className="text-[12px] text-mute">
                {v.anchors.filter((a) => a.ok).length} of {v.anchors.length} read back
              </span>
            </div>
            {v.anchors.length === 0 ? (
              <p className="rounded-xl bg-raise px-4 py-5 text-center text-[12px] text-mute">No stamp on Solana yet. One is written soon after each new trade.</p>
            ) : (
              <ul className="divide-y divide-line">
                {anchors.map((a) => {
                  const st = anchorStatus(a);
                  return (
                    <li key={a.signature} className="py-3">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span
                          className={cx(
                            "inline-flex h-[20px] items-center gap-1 rounded px-1.5 text-[11px] font-medium",
                            st.tone === "ok" ? "bg-peri-tint text-peri" : st.tone === "bad" ? "bg-down/10 text-down" : "bg-white/[0.06] text-mute",
                          )}
                        >
                          <Icon name={st.tone === "ok" ? "check" : st.tone === "bad" ? "alert" : "history"} size={11} strokeWidth={2.2} />
                          {st.label}
                        </span>
                        <span className="num text-[13px] font-medium">Signal {a.seq}</span>
                        {a.slot !== null && <span className="num text-[12px] text-mute">slot {a.slot.toLocaleString("en-US")}</span>}
                        <a
                          href={explorerTx(a)}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-peri hover:bg-peri-tint"
                          aria-label={`Open the anchor for signal ${a.seq} on Solana Explorer`}
                        >
                          Explorer <Icon name="external" size={12} />
                        </a>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-mute">{a.detail}</p>
                      <p className="num mt-0.5 text-[11px] text-faint">
                        {shortHash(a.signature, 10, 8)} · {a.cluster.replace("solana-", "")} · recorded {dayTime(a.recordedAt)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            {v.anchors.length > 3 && (
              <button type="button" onClick={() => setAllAnchors(!allAnchors)} className="mt-1 inline-flex h-11 items-center text-[12px] font-medium text-peri hover:underline">
                {allAnchors ? "Show the newest 3" : `Show all ${v.anchors.length} anchors`}
              </button>
            )}
          </div>

          <div className="rounded-xl bg-raise p-4">
            <h3 className="text-[13px] font-semibold">Check it yourself</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{PLAIN.proof} Redo the math below and you get the same hashes.</p>
            <dl className="mt-3 space-y-2 text-[12px] leading-relaxed">
              <div>
                <dt className="text-mute">Genesis</dt>
                <dd className="num break-words text-ink-2">{v.method.genesis}</dd>
              </div>
              <div>
                <dt className="text-mute">Each signal</dt>
                <dd className="num break-words text-ink-2">{v.method.hash}</dd>
              </div>
              <div>
                <dt className="text-mute">Anchor</dt>
                <dd className="num break-words text-ink-2">{v.method.anchor}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-faint">Edit or delete one trade and every hash after it breaks.</p>
          </div>
        </>
      )}
    </div>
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
  return (
    <section aria-label="Subscribe" className="rounded-panel bg-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] text-mute">Price</p>
          <p className="mt-0.5 text-[24px] font-semibold leading-tight">{priceLabel(s.price)}</p>
        </div>
        <img src="/art/scenes/copy-trade.png" alt="" width={64} height={64} className="xs-pop -my-2 h-16 w-16 shrink-0 object-contain" />
      </div>
      <div className="mt-3">
        <Fact label="Trades" value={`${s.instrument.label} · ${sideText(s.side, leverage)}`} text />
        <Fact label="Subscribers" value={s.subscribers} />
        <Fact label="Signals" value={s.instrument.kind === "perp" ? "Ask first, signed by you" : "Ask first, or run in your limits"} last text />
      </div>
      <div className="mt-4">
        {s.author.isYou ? (
          <p className="rounded-xl bg-raise px-4 py-3 text-[12px] leading-relaxed text-mute">
            {s.status === "draft" ? "A draft only you can see. List it to start its live record." : "Yours. See its followers and earnings in My strategies."}
          </p>
        ) : following ? (
          <div className="space-y-2">
            <p className="flex items-start gap-2 rounded-xl bg-peri-tint px-4 py-3 text-[12px] leading-relaxed text-ink">
              <Icon name="check" size={14} className="mt-0.5 shrink-0 text-peri" strokeWidth={2.2} />
              <span>
                You follow it with a {usd(following.budget)} budget since {day(following.since)}. {following.auto ? "Spot signals run in your limits." : "Every signal asks first."}
              </span>
            </p>
            <Link href="/strategies/me?tab=following" className="inline-flex h-11 w-full items-center justify-center rounded-full bg-chip text-[14px] font-semibold text-ink hover:bg-[#26232f]">
              Manage or unsubscribe
            </Link>
          </div>
        ) : s.status === "listed" ? (
          <Button size="lg" className="w-full" onClick={onSubscribe}>
            Subscribe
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
        <p className="mt-1 text-[12px] text-mute">Not scored yet. It comes with a backtest.</p>
      </section>
    );
  return (
    <section aria-label="Luck score" className="rounded-panel bg-panel p-5">
      <div className="flex items-start gap-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-mute">Luck score</p>
          <p className="mt-0.5 text-[20px] font-semibold leading-tight">{VERDICT_LABEL[s.luck.verdict]}</p>
          <p className="num mt-0.5 text-[12px] text-mute">
            Deflated Sharpe {ratio(s.luck.deflatedSharpe)} · {s.luck.variantsTried} tried
          </p>
        </div>
        <VerdictMedal verdict={s.luck.verdict} size={60} />
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{VERDICT_MEANING[s.luck.verdict]}</p>
      <button type="button" onClick={onOpen} className="mt-2 inline-flex h-11 items-center gap-1 text-[12px] font-medium text-peri hover:underline">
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
          <p className="text-[12px] text-mute">The checker did not answer. Open Proof to try again.</p>
        ) : (
          <div className="space-y-2">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        )}
      </div>
      <button type="button" onClick={onOpen} className="mt-2 inline-flex h-11 items-center gap-1 text-[12px] font-medium text-peri hover:underline">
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
    { k: "Sharpe", v: ratio(m.sharpe) },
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
        <Link href="/strategies" className="inline-flex h-11 items-center text-[12px] font-medium text-peri hover:underline sm:h-auto">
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
                  <span className="block text-[11px] text-mute">forward</span>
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
