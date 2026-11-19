"use client";
/**
 * The buy/sell ticket. Prepare on the executor (`POST /trade/prepare`), the person signs in their Privy Solana wallet,
 * then send (`POST /trade/send`), as the Expo app's `src/trade/OrderSheet.tsx` does. A session that cannot sign (a
 * developer sign-in, or a wallet still being made) gets a disabled ticket that says why. Every refusal is shown in the
 * executor's own words.
 */
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { shortAddress } from "@/lib/format";
import { execute } from "@/lib/execute";
import { amountUnit, buildOrder, quickAmounts, type Side, type TicketKind } from "@/lib/order";
import type { Prepared, Receipt } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Icon } from "./Icon";
import { Button, InfoTip, Tabs, cx } from "./ui";
import { VenueLogo, VenueName } from "./VenueLogo";

const SLIPPAGE: Record<TicketKind, number> = { memes: 300, stocks: 50, perps: 50 };

export function OrderTicket({
  kind,
  market,
  symbol,
  venues,
  maxLeverage,
  initialAmount,
}: {
  kind: TicketKind;
  market: string;
  symbol: string;
  venues?: string[];
  maxLeverage?: number;
  initialAmount?: string | null;
}) {
  const auth = useAuth();
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<"market" | "limit">("market");
  const [amount, setAmount] = useState(initialAmount ?? "");
  const [percent, setPercent] = useState<25 | 50 | 100>(100);
  const [leverage, setLeverage] = useState(2);
  const [slippage, setSlippage] = useState(SLIPPAGE[kind]);
  const venueList = useApi(kind === "perps" ? "perps:venues" : null, xorr.perpVenues, { staleMs: 600_000 });
  const usable = useMemo(
    () => (venueList.data?.venues ?? []).filter((v) => venues?.includes(v.id)),
    [venueList.data, venues],
  );
  const [venue, setVenue] = useState<string | null>(null);
  const chosenVenue = venue ?? usable.find((v) => !v.gated)?.id ?? usable[0]?.id ?? null;
  const [stage, setStage] = useState<"idle" | "preparing" | "review" | "signing" | "sending" | "done">("idle");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [preparedKey, setPreparedKey] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const unit = amountUnit(kind, side, symbol);
  const built = buildOrder({
    kind,
    market,
    side,
    amount,
    slippageBps: slippage,
    percent: kind === "memes" && side === "sell" ? percent : undefined,
    venue: chosenVenue ?? undefined,
    leverage: kind === "perps" ? leverage : undefined,
  });
  // A review belongs to the exact order it was prepared for; changing the ticket voids it.
  const orderKey = built.ok ? JSON.stringify(built.order) : "";
  const reviewed = prepared && preparedKey === orderKey ? prepared : null;
  const busy = stage === "preparing" || stage === "signing" || stage === "sending";
  const blocked = auth.cannotSign;
  const buyWord = kind === "perps" ? (side === "buy" ? "Long" : "Short") : side === "buy" ? "Buy" : "Sell";

  async function review() {
    if (!built.ok || busy || blocked) return;
    setProblem(null);
    setReceipt(null);
    setStage("preparing");
    try {
      const p = await xorr.prepare(built.order);
      if (p.signWith !== auth.address) throw new Error("The executor prepared this for a different wallet. Reload and try again.");
      setPrepared(p);
      setPreparedKey(JSON.stringify(built.order));
      setStage("review");
    } catch (e) {
      setProblem(describe(e).detail);
      setStage("idle");
    }
  }

  async function confirm() {
    if (!reviewed || busy) return;
    setProblem(null);
    setStage("signing");
    try {
      const out = await execute(reviewed, auth);
      if (out.kind === "landed") setReceipt({ signature: out.signature, timeToLandedMs: out.ms ?? 0, fee: reviewed.fee, transport: "" });
      else setProblem(`${out.status}: ${out.message}`);
      setPrepared(null);
      setStage("done");
    } catch (e) {
      setProblem(describe(e).detail);
      setStage("review");
    }
  }

  const chips = quickAmounts(kind, side);

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setSide("buy")}
          className={cx(
            "h-9 rounded-md text-[13px] font-semibold transition-colors max-sm:h-11",
            side === "buy" ? "bg-btn text-btn-ink" : "border border-line-strong text-ink-2 hover:text-ink",
          )}
        >
          {kind === "perps" ? "Long" : "Buy"}
        </button>
        <button
          type="button"
          onClick={() => setSide("sell")}
          className={cx(
            "h-9 rounded-md text-[13px] font-semibold transition-colors max-sm:h-11",
            side === "sell" ? "bg-down text-white" : "border border-line-strong text-ink-2 hover:text-ink",
          )}
        >
          {kind === "perps" ? "Short" : "Sell"}
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-line">
        <Tabs kind="underline" value={type} onChange={setType} items={[{ value: "market", label: "Market" }, { value: "limit", label: "Limit" }]} />
        <span className="flex items-center gap-1 text-[11px] text-mute" title={auth.address ?? ""}>
          <Icon name="wallet" size={11} /> {shortAddress(auth.address)}
        </span>
      </div>

      {type === "limit" ? (
        <div className="rounded-md border border-line bg-white/[0.02] p-3 text-[12px] leading-relaxed text-mute">
          Limit orders are not offered on XORR&apos;s Solana markets yet. Market orders fill at the quoted price, within
          your slippage.
        </div>
      ) : (
        <>
          {kind === "perps" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px] text-mute">
                <span>Venue</span>
                {venueList.error ? <span className="text-down">Venues unavailable</span> : null}
              </div>
              <div className="flex flex-wrap gap-1">
                {usable.length === 0 ? (
                  <span className="text-[12px] text-faint">{venueList.loading ? "Loading venues…" : "No venue lists this market."}</span>
                ) : (
                  usable.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVenue(v.id)}
                      className={cx(
                        "inline-flex h-7 items-center gap-1.5 rounded-full px-2 text-[12px]",
                        chosenVenue === v.id ? "bg-select text-ink" : "bg-white/[0.05] text-ink-2 hover:bg-white/10",
                      )}
                      title={v.gated ? "This venue needs onboarding first" : v.label}
                    >
                      <VenueLogo venue={v.id} size={14} round />
                      {v.label}
                      {v.gated && <Icon name="lock" size={10} className="ml-1 inline" />}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {kind === "memes" && side === "sell" ? (
            <div className="space-y-1.5">
              <span className="text-[12px] text-mute">Sell of your holding</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([25, 50, 100] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPercent(p)}
                    className={cx(
                      "num h-9 rounded-md text-[13px] font-medium max-sm:h-11",
                      percent === p ? "bg-select text-ink" : "bg-white/[0.05] text-ink-2 hover:bg-white/10",
                    )}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-md border border-line-strong">
              <label className="flex h-10 items-center gap-2 bg-white/[0.03] px-3 max-sm:h-12">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-mute">Amount</span>
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0.0"
                  className="num min-w-0 flex-1 self-stretch bg-transparent text-right text-[14px] outline-none placeholder:text-faint max-sm:text-[16px]"
                />
                <span className="text-[12px] text-ink-2">{unit}</span>
              </label>
              <div className="grid grid-cols-4 border-t border-line-strong">
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAmount(c)}
                    className={cx(
                      "num h-8 border-r border-line-strong text-[12px] last:border-r-0 hover:bg-white/5 max-sm:h-11 max-sm:text-[13px]",
                      amount === c ? "text-ink" : "text-ink-2",
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {kind === "perps" && (
            <label className="block space-y-1">
              <span className="flex justify-between text-[12px] text-mute">
                <span>Leverage</span>
                <span className="num text-ink">{leverage}×</span>
              </span>
              <input
                type="range"
                min={1}
                max={Math.max(1, Math.min(maxLeverage ?? 10, 50))}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
          )}

          <div className="flex items-center justify-between text-[12px] text-mute">
            <span>Slippage</span>
            <span className="flex items-center gap-1">
              {[50, 100, 300].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSlippage(b)}
                  className={cx("hit num rounded px-1.5 py-0.5 max-sm:px-2.5 max-sm:py-1.5", slippage === b ? "bg-select text-ink" : "hover:text-ink")}
                >
                  {b / 100}%
                </button>
              ))}
            </span>
          </div>

          {stage === "review" && reviewed ? (
            <div className="space-y-2">
              <dl className="space-y-1 rounded-md border border-line bg-white/[0.02] p-2.5 text-[12px]">
                <div className="flex justify-between">
                  <dt className="text-mute">Venue</dt>
                  <dd>
                    <VenueName venue={reviewed.venue} name={reviewed.venue} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-mute">XORR fee</dt>
                  <dd className="num">{reviewed.fee.display}</dd>
                </div>
                {reviewed.quote?.venueFees && (
                  <div className="flex justify-between">
                    <dt className="text-mute">Venue fees</dt>
                    <dd className="num">{reviewed.quote.venueFees}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-mute">Priority fee</dt>
                  <dd className="num">{(reviewed.priorityFeeLamports / 1e9).toFixed(6)} SOL</dd>
                </div>
              </dl>
              <Button kind="buy" size="lg" className="w-full" onClick={() => void confirm()} disabled={busy}>
                Confirm and sign
              </Button>
              <button type="button" onClick={() => { setPrepared(null); setStage("idle"); }} className="w-full text-center text-[12px] text-mute hover:text-ink">
                Cancel
              </button>
            </div>
          ) : (
            <Button
              kind={side === "buy" ? "buy" : "danger"}
              size="lg"
              className={cx("w-full", side === "sell" && "border-0 bg-down font-semibold text-white hover:brightness-110")}
              disabled={!built.ok || busy || !!blocked}
              onClick={() => void review()}
            >
              {stage === "preparing"
                ? "Preparing…"
                : stage === "signing"
                  ? "Waiting for your signature…"
                  : stage === "sending"
                    ? "Sending…"
                    : `${buyWord} ${symbol}${kind === "memes" && side === "sell" ? ` ${percent}%` : amount ? ` ${amount} ${unit}` : ""}`}
            </Button>
          )}
          <p className="flex justify-center text-center text-[11px] text-faint">
            {blocked ? blocked : !built.ok ? built.reason : <InfoTip label="How signing works">You review the venue and fees, then sign in your wallet.</InfoTip>}
          </p>
        </>
      )}

      {problem && (
        <div className="pop-in rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</div>
      )}
      {receipt && (
        <div className="pop-in flex items-center gap-3 rounded-md border border-up/30 bg-up/5 px-3 py-2 text-[12px]">
          <img src="/art/scenes/filled.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 object-contain" />
          <div className="min-w-0">
            <p className="font-semibold text-up">Confirmed in {receipt.timeToLandedMs.toLocaleString("en-US")} ms</p>
            <a className="num text-ink-2 underline-offset-2 hover:underline" href={`https://solscan.io/tx/${receipt.signature}`} target="_blank" rel="noreferrer">
              {shortAddress(receipt.signature, 6)}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
