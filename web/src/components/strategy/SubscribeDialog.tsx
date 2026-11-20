"use client";
/**
 * Copy a listing (2026-11-20, v10): four screens, as Binance's and Bitget's copy-trading flows walk it. Amount (with what
 * that amount did in the published backtest), limits (per trade, daily loss stop, leverage cap, who follows it and
 * whether a signal asks first), a review that shows the creator's price and the marketplace's share of it, then the
 * receipt the executor returned. It sends `POST /market/strategies/:id/subscribe` and says what the executor answered.
 *
 * Nothing is signed here and no money moves: a monthly fee accrues when the subscription starts and is settled later by a
 * USDC transfer the subscriber signs. Perps are signed in the subscriber's own wallet, so a perp signal always asks first.
 */
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, CopyButton, InfoTip, cx } from "@/components/ui";
import { ApiError, describe } from "@/lib/errors";
import { shortAddress, usd } from "@/lib/format";
import { load, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import {
  day,
  dayTime,
  feeSplit,
  leverageOf,
  periodOf,
  priceLabel,
  returnPct,
  sideText,
  subscribeBody,
  typedPositive,
  type StrategyView,
  type Subscription,
} from "@/lib/strategies";
import { KEYS, market } from "./api";
import { AmountField, Chips, Modal } from "./parts";

const LEVERAGE_CAPS = ["any", "1", "2", "3", "5", "10"] as const;
const QUICK = ["100", "250", "500", "1000"] as const;
type Step = "amount" | "limits" | "review";
const STEPS: { value: Step; label: string }[] = [
  { value: "amount", label: "Amount" },
  { value: "limits", label: "Limits" },
  { value: "review", label: "Review" },
];

const toneCls = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink");

/** The three steps as one bar of segments, the current and done ones filled. */
function Stepper({ step }: { step: Step }) {
  const at = STEPS.findIndex((s) => s.value === step);
  return (
    <ol className="grid grid-cols-3 gap-1.5" aria-label="Steps">
      {STEPS.map((s, i) => (
        <li key={s.value} className="min-w-0" aria-current={i === at ? "step" : undefined}>
          <span className={cx("block h-1 rounded-full transition-colors duration-300", i <= at ? "bg-ink" : "bg-raise")} />
          <span className={cx("mt-1.5 block truncate text-[11px]", i === at ? "text-ink" : i < at ? "text-ink-2" : "text-faint")}>
            {i + 1}. {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Row({ label, children, tone, last }: { label: ReactNode; children: ReactNode; tone?: string; last?: boolean }) {
  return (
    <div className={cx("flex min-h-[40px] items-center justify-between gap-4 py-2 text-[13px]", !last && "border-b border-line")}>
      <span className="min-w-0 text-mute">{label}</span>
      <span className={cx("num shrink-0 text-right font-medium", tone ?? "text-ink")}>{children}</span>
    </div>
  );
}

export function SubscribeDialog({
  strategy,
  leverage: given,
  onClose,
  onSubscribed,
}: {
  strategy: Pick<StrategyView, "id" | "title" | "instrument" | "side" | "price"> & Partial<Pick<StrategyView, "marketFeePct">>;
  /** The listing's leverage: in its rules for the author, in its public `listed` signal for everyone else. */
  leverage?: number;
  onClose: () => void;
  onSubscribed?: (s: Subscription) => void;
}) {
  const perp = strategy.instrument.kind === "perp";
  // The detail carries the backtest curve (what an amount did), the leverage of a perp and the marketplace fee.
  const detail = useApi(KEYS.detail(strategy.id), () => market.get(strategy.id));
  const agents = useApi("agents", xorr.agents, { staleMs: 60_000 });
  const hired = useMemo(() => (agents.data ?? []).filter((a) => a.hired), [agents.data]);
  const leverage = given ?? (detail.data ? leverageOf(detail.data) : undefined);
  const feePct = strategy.marketFeePct ?? detail.data?.marketFeePct;
  const split = feeSplit(strategy.price, feePct);

  const [step, setStep] = useState<Step>("amount");
  const [budget, setBudget] = useState("");
  const [perTrade, setPerTrade] = useState("");
  const [lossStop, setLossStop] = useState("");
  const [cap, setCap] = useState<(typeof LEVERAGE_CAPS)[number]>("any");
  const [mode, setMode] = useState<"ask" | "auto">("ask");
  const [who, setWho] = useState<string>("you");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Subscription | null>(null);

  const maxLeverage = cap === "any" ? undefined : Number(cap);
  const check = subscribeBody({ budget, perTrade, lossStop, mode, maxLeverage }, { kind: strategy.instrument.kind, leverage });
  const amount = typedPositive(budget);
  const bt = detail.data?.backtest;
  const past = bt && amount ? periodOf(bt.equity, null, amount) : null;
  const monthly = strategy.price?.kind === "monthly" && strategy.price.usdc > 0 ? strategy.price.usdc : null;
  const agentName = who === "you" ? null : (hired.find((a) => a.id === who)?.name ?? "Your agent");

  async function commit() {
    if (!check.ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await market.subscribe(strategy.id, { ...check.body, ...(who !== "you" ? { agentId: who } : {}) });
      setDone(res.subscription);
      onSubscribed?.(res.subscription);
      void load(KEYS.subscriptions, () => market.subscriptions("active"));
      void load(KEYS.earnings, market.earnings);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <Modal
        title="You're copying it"
        subtitle={strategy.title}
        onClose={onClose}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link href="/strategies/me?tab=following" className="inline-flex h-11 items-center justify-center rounded-full px-4 text-[14px] text-ink-2 hover:bg-white/5 hover:text-ink">
              See it in My strategies
            </Link>
            <Button size="lg" onClick={onClose}>
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <img src="/art/scenes/filled.png" alt="" width={112} height={112} className="pop-in mx-auto h-[112px] w-[112px] object-contain" />
          <p className="text-center text-[13px] text-ink-2">{done.autoExecute ? "Signals run inside your limits" : "Every signal asks you first"}</p>
          <div>
            <Row label="Receipt">
              <span className="inline-flex items-center gap-1.5">
                {shortAddress(done.id, 6)} <CopyButton value={done.id} label="Copy the subscription id" />
              </span>
            </Row>
            <Row label="Started">{dayTime(done.startedAt)}</Row>
            <Row label="Follows it">{done.agentId ? (hired.find((a) => a.id === done.agentId)?.name ?? "Your agent") : "You"}</Row>
            <Row label="Budget">{usd(done.budgetUsdc)}</Row>
            {done.limits.maxUsdcPerTrade ? <Row label="Max per trade">{usd(done.limits.maxUsdcPerTrade)}</Row> : null}
            {done.limits.dailyLossStopUsdc ? <Row label="Daily loss stop">{usd(done.limits.dailyLossStopUsdc)}</Row> : null}
            <Row label="Creator's price">{priceLabel(done.price)}</Row>
            {split && <Row label={`Marketplace fee (${split.pct}%)`}>{split.marketplace}</Row>}
            <Row label="Paid now" last>
              Nothing
            </Row>
          </div>
          <p className="text-center text-[11px] text-faint">
            {monthly ? `${usd(monthly)} accrued for the first month; you settle it in USDC from My strategies.` : "Fees accrue as it trades; you settle them in USDC from My strategies."}
          </p>
        </div>
      </Modal>
    );

  const failure = error ? describe(error) : null;
  const code = error instanceof ApiError ? (error.body as { error?: string } | undefined)?.error : undefined;
  const overLimit = code === "leverage_over_limit" || code === "kind_not_allowed" || (!!maxLeverage && !!leverage && leverage > maxLeverage);
  const at = STEPS.findIndex((s) => s.value === step);
  const canNext = step === "amount" ? !!amount && amount <= 1_000_000 : check.ok;

  return (
    <Modal
      title={`Copy ${strategy.title}`}
      subtitle={`${strategy.instrument.label} · ${sideText(strategy.side, leverage)} · ${priceLabel(strategy.price)}`}
      onClose={onClose}
      wide
      footer={
        <div className="space-y-2.5">
          {failure && step === "review" && (
            <p role="alert" className="flex items-start gap-2 text-[12px] leading-snug text-down">
              <Icon name="alert" size={14} className="mt-px shrink-0" />
              <span>
                <b className="font-semibold">{failure.title}.</b> <span className="text-ink-2">{failure.detail}</span>
              </span>
            </p>
          )}
          <div className="flex items-center gap-2">
            {at > 0 && (
              <Button kind="grey" size="lg" className="px-5" onClick={() => setStep(STEPS[at - 1]!.value)} disabled={busy}>
                Back
              </Button>
            )}
            {step === "review" ? (
              <Button size="lg" className="flex-1" disabled={!check.ok || busy} onClick={() => void commit()}>
                {busy ? "Copying…" : check.ok ? `Confirm and copy with ${usd(check.body.budgetUsdc)}` : check.reason}
              </Button>
            ) : (
              <Button size="lg" className="flex-1" disabled={!canNext} onClick={() => setStep(STEPS[at + 1]!.value)}>
                {canNext ? "Continue" : step === "amount" ? "Set an amount" : check.ok ? "Continue" : check.reason}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <Stepper step={step} />

        {step === "amount" && (
          <div key="amount" className="fade-in space-y-5">
            <AmountField label="Amount to copy with" value={budget} onChange={setBudget} placeholder="500" autoFocus caption="The most it will ever trade with. It stays in your wallet." />
            <Chips
              label="Quick amounts"
              value={(QUICK as readonly string[]).includes(budget) ? budget : ""}
              onChange={setBudget}
              items={QUICK.map((q) => ({ value: q, label: "$" + Number(q).toLocaleString("en-US") }))}
            />
            <div className="rounded-xl bg-raise p-4">
              <p className="flex items-center gap-1 text-[12px] text-mute">
                In its backtest
                <InfoTip label="About this figure" align="left">
                  Read from the published backtest curve on real candles. Past results are no promise.
                </InfoTip>
              </p>
              {past && amount ? (
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="num text-[22px] font-semibold leading-tight">
                    {usd(amount)} <span className="text-mute">→</span> <span className={toneCls(past.returnPct)}>{usd(past.endValue ?? 0)}</span>
                  </p>
                  <p className="num text-[12px] text-mute">
                    {returnPct(past.returnPct)} · worst fall {past.maxDrawdownPct.toFixed(1)}% · {day(past.from)} to {day(past.to)}
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-[13px] text-ink-2">{detail.error ? "The backtest could not be read." : !bt && detail.data ? "Not backtested." : amount ? "Reading the backtest…" : "Enter an amount to see it."}</p>
              )}
            </div>
          </div>
        )}

        {step === "limits" && (
          <div key="limits" className="fade-in space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AmountField label="Max per trade" value={perTrade} onChange={setPerTrade} placeholder="No cap" autoFocus />
              <AmountField label="Daily loss stop" value={lossStop} onChange={setLossStop} placeholder="None" tip="Lose this much in a day and it stops until tomorrow." />
            </div>
            {perp && (
              <div className="space-y-2">
                <p className="text-[13px] text-ink-2">Max leverage</p>
                <Chips label="Max leverage" value={cap} onChange={setCap} items={LEVERAGE_CAPS.map((l) => ({ value: l, label: l === "any" ? "Any" : `${l}x` }))} />
                {maxLeverage && leverage && leverage > maxLeverage ? <p className="text-[12px] text-warn">It trades at {leverage}x, over your cap</p> : null}
              </div>
            )}
            <div className="space-y-2">
              <p className="flex items-center gap-1 text-[13px] text-ink-2">
                When a signal arrives
                <InfoTip label="About signals" align="left">
                  {perp
                    ? "Perps are signed in your own wallet, so they always ask first."
                    : "Ask me first: you approve or skip each trade, and no answer means skip. Run in my limits: spot trades run inside the limits you already set."}
                </InfoTip>
              </p>
              <Chips
                label="When a signal arrives"
                value={perp ? "ask" : mode}
                onChange={(m) => (perp ? undefined : setMode(m))}
                items={[
                  { value: "ask", label: "Ask me first" },
                  { value: "auto", label: perp ? "Run in my limits (spot only)" : "Run in my limits" },
                ]}
              />
            </div>
            <div className="space-y-2">
              <p className="text-[13px] text-ink-2">Who follows it</p>
              <Chips
                label="Who follows it"
                value={who}
                onChange={setWho}
                items={[{ value: "you", label: "You" }, ...hired.map((a) => ({ value: a.id, label: a.name }))]}
              />
              {agents.data && hired.length === 0 && <p className="text-[12px] text-faint">Hire an agent in Agents to let it follow strategies for you.</p>}
            </div>
            {overLimit && (
              <div className="flex items-center gap-3 rounded-xl bg-warn/[0.08] p-3">
                <img src="/art/scenes/limit-reached.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 object-contain" />
                <p className="text-[12px] text-ink-2">Your limits leave this strategy out.</p>
              </div>
            )}
          </div>
        )}

        {step === "review" && (
          <div key="review" className="fade-in space-y-5">
            <div>
              <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-faint">Your copy</p>
              <div className="mt-1">
                <Row label="Strategy">{strategy.instrument.label}</Row>
                <Row label="Follows it">{agentName ?? "You"}</Row>
                <Row label="Amount">{usd(amount ?? 0)}</Row>
                <Row label="Max per trade">{typedPositive(perTrade) ? usd(typedPositive(perTrade)!) : "No cap"}</Row>
                <Row label="Daily loss stop">{typedPositive(lossStop) ? usd(typedPositive(lossStop)!) : "None"}</Row>
                {perp && <Row label="Max leverage">{maxLeverage ? `${maxLeverage}x` : "Any"}</Row>}
                <Row label="Signals" last>
                  {!perp && mode === "auto" ? "Run in my limits" : "Ask me first"}
                </Row>
              </div>
            </div>
            <div>
              <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-faint">Fees</p>
              <div className="mt-1">
                <Row label="Creator's price">{priceLabel(strategy.price)}</Row>
                {split ? (
                  <>
                    <Row label={<span className="inline-flex items-center gap-1">Marketplace fee ({split.pct}%) <InfoTip label="About the marketplace fee" align="left">XORR keeps this share of the creator&apos;s price. It is included, not added on top.</InfoTip></span>}>
                      {split.marketplace}
                    </Row>
                    <Row label="Creator keeps">{split.creator}</Row>
                  </>
                ) : null}
                <Row label="Paid now" last>
                  Nothing
                </Row>
              </div>
              <p className="mt-2 text-[11px] leading-snug text-faint">
                {monthly ? `${usd(monthly)} accrues today for the first month.` : strategy.price?.kind === "performance" ? `${strategy.price.pctOfProfit}% of new profit accrues at each exit.` : "Free to copy."} You settle fees in USDC, signed by you.
              </p>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
