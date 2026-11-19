"use client";
/**
 * The perps ticket. Size and leverage are quoted on every venue at once (`GET /perps/quote` with this wallet as owner),
 * ranked by entry price including fee; the person picks the venue. A venue this wallet is not set up on shows its
 * onboarding steps as the next things to do: build steps run here and are signed like an order, wallet steps say
 * what to hold, venue steps link to the venue. A 409 `needs: 'onboarding'` on prepare is shown the same way.
 */
import { useState } from "react";
import { ApiError, describe } from "@/lib/errors";
import { execute, type Outcome } from "@/lib/execute";
import { price, shortAddress } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { buildOrder, quickAmounts } from "@/lib/order";
import { onboardingFrom, rankVenues, type Onboarding, type OnboardingStep } from "@/lib/perps";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Icon } from "./Icon";
import { Button, InfoTip, Skeleton, cx } from "./ui";
import { VenueName } from "./VenueLogo";

function Steps({ o, onDone }: { o: Onboarding; onDone: () => void }) {
  const auth = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  async function run(s: OnboardingStep) {
    if (!s.build) return;
    setBusy(s.id);
    setNote(null);
    try {
      const prepared = await xorr.onboardingBuild(s.build.path, s.build.body);
      const out = await execute(prepared, auth);
      setNote({ id: s.id, ok: true, text: out.kind === "landed" ? `Landed ${shortAddress(out.signature, 6)}` : out.message });
      onDone();
    } catch (e) {
      setNote({ id: s.id, ok: false, text: describe(e).detail });
    } finally {
      setBusy(null);
    }
  }
  const nextId = o.steps.find((s) => !s.done)?.id;
  return (
    <div className="rounded-md border border-warn/25 bg-warn/[0.04] p-2.5">
      <p className="mb-2 text-[12px] font-semibold text-warn">Set up {o.venue} to trade here</p>
      <ol className="space-y-2">
        {o.steps.map((s, i) => (
          <li key={s.id} className="flex gap-2 text-[12px]">
            <span
              className={cx(
                "mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                s.done ? "bg-up/20 text-up" : s.id === nextId ? "bg-btn text-btn-ink" : "bg-white/10 text-mute",
              )}
            >
              {s.done ? <Icon name="check" size={10} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cx("font-medium", s.done && "text-mute line-through")}>{s.title}</p>
              <p className="text-[11px] leading-snug text-mute">{s.detail}</p>
              {!s.done && s.kind === "build" && s.build && (
                <Button size="sm" className="mt-1.5" disabled={!!busy || !!auth.cannotSign} onClick={() => void run(s)}>
                  {busy === s.id ? "Signing…" : "Do this step"}
                </Button>
              )}
              {!s.done && s.kind === "venue" && s.url && (
                <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink hover:underline">
                  Open {new URL(s.url).host} <Icon name="external" size={10} />
                </a>
              )}
              {!s.done && s.kind === "build" && auth.cannotSign && <p className="mt-1 text-[11px] text-faint">{auth.cannotSign}</p>}
              {note?.id === s.id && <p className={cx("mt-1 text-[11px]", note.ok ? "text-up" : "text-down")}>{note.text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function PerpTicket({ market, maxLeverage }: { market: string; maxLeverage?: number }) {
  const auth = useAuth();
  const [side, setSide] = useState<"long" | "short">("long");
  const [usd, setUsd] = useState("10");
  const [leverage, setLeverage] = useState(2);
  const [slippage, setSlippage] = useState(50);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState<"prepare" | "sign" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocker, setBlocker] = useState<Onboarding | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const venues = useApi("perps:venues", xorr.perpVenues, { staleMs: 600_000 });
  const label = (id: string) => venues.data?.venues.find((v) => v.id === id)?.label ?? id;

  const sized = /^\d+(\.\d+)?$/.test(usd) && Number(usd) > 0;
  const quoteKey = sized && auth.address ? `perps:quote:${market}:${side}:${usd}:${leverage}:${auth.address}` : null;
  const quote = useApi(quoteKey, () => xorr.perpQuote({ market, side, usd, leverage, owner: auth.address! }), {
    refreshMs: 30_000,
    staleMs: 15_000,
  });
  const ranked = quote.data ? rankVenues(quote.data, side) : [];
  const chosen = ranked.find((v) => v.venue === picked) ?? ranked.find((v) => v.bestReady) ?? ranked.find((v) => v.ok) ?? null;
  const onboarding = blocker?.venue === chosen?.venue ? blocker : chosen?.onboarding && !chosen.onboarding.canOpen ? chosen.onboarding : null;
  const built = buildOrder({ kind: "perps", market, side: side === "long" ? "buy" : "sell", amount: usd, slippageBps: slippage, venue: chosen?.venue, leverage });

  async function place() {
    if (!built.ok || busy || auth.cannotSign) return;
    setBusy("prepare");
    setProblem(null);
    setOutcome(null);
    setBlocker(null);
    try {
      const prepared = await xorr.prepare(built.order);
      setBusy("sign");
      setOutcome(await execute(prepared, auth));
      quote.reload();
    } catch (e) {
      const o = e instanceof ApiError ? onboardingFrom(e.body) : null;
      if (o) setBlocker(o);
      else setProblem(describe(e).detail);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="grid grid-cols-2 gap-1.5">
        {(["long", "short"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSide(s)}
            className={cx(
              "h-9 rounded-md text-[13px] font-semibold capitalize max-sm:h-11",
              side === s ? (s === "long" ? "bg-btn text-btn-ink" : "bg-down text-white") : "border border-line-strong text-ink-2 hover:text-ink",
            )}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-md border border-line-strong">
        <label className="flex h-10 items-center gap-2 bg-white/[0.03] px-3 max-sm:h-12">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-mute">Size</span>
          <input
            inputMode="decimal"
            value={usd}
            onChange={(e) => setUsd(e.target.value.replace(/[^0-9.]/g, ""))}
            className="num min-w-0 flex-1 self-stretch bg-transparent text-right text-[14px] outline-none max-sm:text-[16px]"
          />
          <span className="text-[12px] text-ink-2">USD</span>
        </label>
        <div className="grid grid-cols-4 border-t border-line-strong">
          {quickAmounts("perps", "buy").map((c) => (
            <button key={c} type="button" onClick={() => setUsd(c)} className={cx("num h-8 border-r border-line-strong text-[12px] last:border-r-0 hover:bg-white/5 max-sm:h-11 max-sm:text-[13px]", usd === c ? "text-ink" : "text-ink-2")}>
              {c}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="flex justify-between text-[12px] text-mute">
          <span>Leverage</span>
          <span className="num text-ink">{leverage}{"×"}</span>
        </span>
        <input type="range" min={1} max={Math.max(1, Math.min(maxLeverage ?? 10, 50))} value={leverage} onChange={(e) => setLeverage(Number(e.target.value))} className="w-full accent-white" />
      </label>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[12px] text-mute">
          <span className="flex items-center gap-1">
            Venues
            {chosen?.quote?.collateralNote && <InfoTip label="About this venue's collateral" align="left">{chosen.quote.collateralNote}</InfoTip>}
          </span>
          {quote.loading && quote.data && <span className="live-dot text-[11px]">Requoting</span>}
        </div>
        {!sized ? (
          <p className="text-[12px] text-faint">Enter a size to quote</p>
        ) : quote.error && !quote.data ? (
          <p className="text-[12px] text-down">{describe(quote.error).detail}</p>
        ) : !quote.data ? (
          <div className="space-y-1">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        ) : (
          <div className="scroll max-h-[260px] space-y-1 overflow-y-auto">
            {ranked.map((v) => (
              <button
                key={v.venue}
                type="button"
                disabled={!v.ok}
                onClick={() => {
                  setPicked(v.venue);
                  setBlocker(null);
                }}
                title={v.error ?? ""}
                className={cx(
                  "flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12px]",
                  chosen?.venue === v.venue ? "border-white/30 bg-select" : "border-line hover:bg-white/[0.04]",
                  !v.ok && "opacity-60",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <VenueName venue={v.venue} name={label(v.venue)} size={16} />
                    {v.best && <span className="rounded bg-white/10 px-1 text-[10px] text-ink">Best</span>}
                  </span>
                  <span className={cx("block truncate text-[11px]", !v.ok ? "text-down" : v.ready ? "text-up" : v.needsSetup ? "text-warn" : "text-mute")}>
                    {!v.ok
                      ? v.error ?? "No quote"
                      : v.ready
                        ? "Ready for your wallet"
                        : v.needsSetup
                          ? `Needs setup${v.onboarding?.state ? ` (${v.onboarding.state.replace(/_/g, " ")})` : ""}`
                          : `Quoted${v.transport ? ` · ${v.transport}` : ""}`}
                  </span>
                </span>
                <span className="num text-right">
                  <span className="block">{price(v.quote?.entryPrice)}</span>
                  {v.quote?.fee != null && <span className="block text-[10px] text-mute">fee ${v.quote.fee.toFixed(3)}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[12px] text-mute">
        <span>Slippage</span>
        <span className="flex gap-1">
          {[50, 100, 300].map((b) => (
            <button key={b} type="button" onClick={() => setSlippage(b)} className={cx("hit num rounded px-1.5 py-0.5 max-sm:px-2.5 max-sm:py-1.5", slippage === b ? "bg-select text-ink" : "hover:text-ink")}>
              {b / 100}%
            </button>
          ))}
        </span>
      </div>


      {onboarding ? (
        <Steps o={onboarding} onDone={() => quote.reload()} />
      ) : (
        <Button size="lg" kind={side === "long" ? "buy" : "danger"} className={cx("w-full", side === "short" && "border-0 bg-down text-white hover:brightness-110")} disabled={!built.ok || !!busy || !!auth.cannotSign || !chosen} onClick={() => void place()}>
          {busy === "prepare" ? "Preparing…" : busy === "sign" ? "Waiting for your signature…" : `${side === "long" ? "Long" : "Short"} ${market} ${leverage}×${chosen ? ` on ${label(chosen.venue)}` : ""}`}
        </Button>
      )}
      <p className="flex justify-center text-center text-[11px] text-faint">
        {auth.cannotSign ?? (built.ok ? <InfoTip label="How signing works">Your wallet shows the full transaction or order message before you sign.</InfoTip> : built.reason)}
      </p>
      {problem && <div className="pop-in rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</div>}
      {outcome && (
        <div className="pop-in rounded-md border border-up/30 bg-up/5 px-3 py-2 text-[12px]">
          {outcome.kind === "landed" ? (
            <>
              <img src="/art/scenes/filled.png" alt="" width={44} height={44} className="float-right h-11 w-11 object-contain" />
              <p className="font-semibold text-up">Confirmed{outcome.ms != null ? ` in ${outcome.ms.toLocaleString("en-US")} ms` : ""}</p>
              <a className="num text-ink-2 hover:underline" href={`https://solscan.io/tx/${outcome.signature}`} target="_blank" rel="noreferrer">
                {shortAddress(outcome.signature, 6)}
              </a>
            </>
          ) : (
            <p className={outcome.status === "rejected" ? "text-down" : "text-up"}>
              {outcome.status}: {outcome.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
