"use client";
/**
 * Subscribe to a listing (2026-11-19), as the phone's sheet does it (`src/strategyMarket/SubscribeSheet.tsx`): the price,
 * a budget, the limits every signal is checked against, and whether a signal asks first or runs on its own inside the
 * wallet's existing permission. It sends `POST /market/strategies/:id/subscribe` and says what the executor answered.
 *
 * Nothing is signed here and no money moves: a monthly fee accrues when the subscription starts and is settled later by a
 * USDC transfer the subscriber signs. Perps are signed in the subscriber's own wallet, so a perp signal always asks first.
 */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/ui";
import { ApiError, describe } from "@/lib/errors";
import { usd } from "@/lib/format";
import { load, useApi } from "@/lib/useApi";
import { dayTime, leverageOf, priceLabel, sideText, subscribeBody, type StrategyView, type Subscription } from "@/lib/strategies";
import { KEYS, market } from "./api";
import { AmountField, Chips, Fact, Modal } from "./parts";

const LEVERAGE_CAPS = ["any", "1", "2", "3", "5", "10"] as const;

export function SubscribeDialog({
  strategy,
  leverage: given,
  onClose,
  onSubscribed,
}: {
  strategy: Pick<StrategyView, "id" | "title" | "instrument" | "side" | "price">;
  /** The listing's leverage: in its rules for the author, in its public `listed` signal for everyone else. */
  leverage?: number;
  onClose: () => void;
  onSubscribed?: (s: Subscription) => void;
}) {
  const perp = strategy.instrument.kind === "perp";
  // Opened from the market's table, a perp's leverage is not in the row: its public `listed` signal on the detail says it.
  const detail = useApi(perp && given === undefined ? KEYS.detail(strategy.id) : null, () => market.get(strategy.id));
  const leverage = given ?? (detail.data ? leverageOf(detail.data) : undefined);
  const [budget, setBudget] = useState("");
  const [perTrade, setPerTrade] = useState("");
  const [lossStop, setLossStop] = useState("");
  const [cap, setCap] = useState<(typeof LEVERAGE_CAPS)[number]>("any");
  const [mode, setMode] = useState<"ask" | "auto">("ask");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Subscription | null>(null);

  const maxLeverage = cap === "any" ? undefined : Number(cap);
  const check = subscribeBody({ budget, perTrade, lossStop, mode, maxLeverage }, { kind: strategy.instrument.kind, leverage });
  const monthly = strategy.price?.kind === "monthly" && strategy.price.usdc > 0 ? strategy.price.usdc : null;

  async function commit() {
    if (!check.ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await market.subscribe(strategy.id, check.body);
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
        title="Subscribed"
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
          <img src="/art/scenes/filled.png" alt="" width={120} height={120} className="xs-pop mx-auto h-[120px] w-[120px] object-contain" />
          <div className="flex items-start gap-3 rounded-xl bg-peri-tint p-3.5 text-[13px] leading-relaxed text-ink">
            <Icon name="check" size={18} className="mt-0.5 shrink-0 text-peri" strokeWidth={2.2} />
            <p>
              {done.autoExecute
                ? "Spot trades run inside your limits. Anything outside them asks you first."
                : "Every trade comes to you in chat first. Nothing runs until you say yes."}
            </p>
          </div>
          <div>
            <Fact label="Budget" value={usd(done.budgetUsdc)} />
            <Fact label="Price" value={priceLabel(done.price)} text />
            <Fact label="Started" value={dayTime(done.startedAt)} last />
          </div>
        </div>
      </Modal>
    );

  const failure = error ? describe(error) : null;
  const code = error instanceof ApiError ? (error.body as { error?: string } | undefined)?.error : undefined;
  const overLimit = code === "leverage_over_limit" || code === "kind_not_allowed" || (!!maxLeverage && !!leverage && leverage > maxLeverage);
  return (
    <Modal
      title="Subscribe"
      subtitle={strategy.title}
      onClose={onClose}
      footer={
        <div className="space-y-2.5">
          {failure && (
            <p role="alert" className="flex items-start gap-2 text-[12px] leading-snug text-down">
              <Icon name="alert" size={14} className="mt-px shrink-0" />
              <span>
                <b className="font-semibold">{failure.title}.</b> <span className="text-ink-2">{failure.detail}</span>
              </span>
            </p>
          )}
          <Button size="lg" className="xs-press w-full" disabled={!check.ok || busy} onClick={() => void commit()}>
            {busy ? "Subscribing…" : check.ok ? `Follow with ${usd(check.body.budgetUsdc)}` : check.reason}
          </Button>
          <p className="text-center text-[11px] leading-snug text-faint">
            {monthly
              ? `${usd(monthly)} for this month goes on your tab. You pay it later, in USDC.`
              : strategy.price?.kind === "performance"
                ? `${strategy.price.pctOfProfit}% of new profit goes on your tab. Nothing is charged now.`
                : "Free. Nothing is signed and no money moves."}
          </p>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-4">
          <img
            src={overLimit ? "/art/scenes/limit-reached.png" : "/art/scenes/copy-trade.png"}
            alt=""
            width={76}
            height={76}
            key={overLimit ? "limit" : "copy"}
            className="xs-pop h-[76px] w-[76px] shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1">
            <Fact label="Price" value={priceLabel(strategy.price)} text />
            <Fact label="Trades" value={`${strategy.instrument.label} · ${sideText(strategy.side, leverage)}`} last text />
          </div>
        </div>
        <AmountField
          label="Budget"
          value={budget}
          onChange={setBudget}
          placeholder="500"
          autoFocus
          caption="Each trade is sized from this."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AmountField label="Max per trade" value={perTrade} onChange={setPerTrade} placeholder="No cap" />
          <AmountField label="Daily loss stop" value={lossStop} onChange={setLossStop} placeholder="None" />
        </div>
        <p className="-mt-2 text-[12px] leading-snug text-mute">Daily loss stop: lose this much in a day and it stops until tomorrow.</p>
        {perp && (
          <div className="space-y-2">
            <p className="text-[13px] text-ink-2">Max leverage</p>
            <Chips
              label="Max leverage"
              value={cap}
              onChange={setCap}
              items={LEVERAGE_CAPS.map((l) => ({ value: l, label: l === "any" ? "Any" : `${l}x` }))}
            />
            {maxLeverage && leverage && leverage > maxLeverage ? (
              <p className="text-[12px] text-warn">It trades at {leverage}x, over your cap, so it can’t be followed with this cap.</p>
            ) : null}
          </div>
        )}
        <div className="space-y-2">
          <p className="text-[13px] text-ink-2">When a signal arrives</p>
          <Chips
            label="When a signal arrives"
            value={perp ? "ask" : mode}
            onChange={(m) => (perp ? undefined : setMode(m))}
            items={[
              { value: "ask", label: "Ask me first" },
              { value: "auto", label: perp ? "Run in my limits (spot only)" : "Run in my limits" },
            ]}
          />
          <p className="text-[12px] leading-snug text-mute">
            {perp
              ? "Perps are signed in your own wallet, so they always ask first."
              : mode === "auto"
                ? "Spot trades run inside the limits you already set."
                : "You approve or skip each trade. No answer means skip."}
          </p>
        </div>
      </div>
    </Modal>
  );
}
