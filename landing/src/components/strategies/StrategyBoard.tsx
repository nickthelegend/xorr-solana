"use client";

import Image from "next/image";
import { useState } from "react";
import type { StrategiesAnswer, StrategyListing, VerifyAnswer } from "@/lib/live-types";
import { daysLive, pct, priceLabel, TIMEFRAME, VERDICT_ART } from "@/components/live/format";
import { timeUtc, useJson } from "@/components/live/useJson";

const SORTS = [
  { id: "deflated_sharpe", label: "Luck score" },
  { id: "forward_return", label: "Forward return" },
  { id: "days_live", label: "Days live" },
  { id: "subscribers", label: "Subscribers" },
  { id: "drawdown", label: "Shallowest drawdown" },
] as const;

function Stat({ label, value, tone = "text-ink", sub }: { label: string; value: string; tone?: string; sub?: string }) {
  return (
    <div className="rounded-[16px] bg-black/40 p-3.5">
      <p className="text-[12px] font-medium text-ink/45">{label}</p>
      <p className={`mt-1 text-[18px] font-semibold tabular-nums tracking-[-0.02em] ${tone}`}>{value}</p>
      {sub ? <p className="mt-0.5 text-[11.5px] text-ink/40">{sub}</p> : null}
    </div>
  );
}

type Check = { state: "idle" } | { state: "checking" } | { state: "done"; answer: VerifyAnswer };

/** Runs the listing's public verifier through this site and shows exactly what it answered. */
function Verify({ id }: { id: string }) {
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const run = async () => {
    setCheck({ state: "checking" });
    try {
      const res = await fetch(`/api/strategies/${id}/verify`, { cache: "no-store" });
      const answer = (await res.json()) as VerifyAnswer;
      setCheck({ state: "done", answer });
    } catch {
      setCheck({ state: "done", answer: { error: "This page could not reach the verifier" } });
    }
  };
  return (
    <div className="mt-4" aria-live="polite">
      {check.state !== "done" ? (
        <button
          type="button"
          onClick={run}
          disabled={check.state === "checking"}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-raise px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-raise-hover disabled:opacity-70"
        >
          {check.state === "checking" ? (
            <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-ink/25 border-t-ink" />
          ) : (
            <Image src="/art/verified.webp" alt="" width={400} height={400} className="size-6" />
          )}
          {check.state === "checking" ? "Recomputing the chain…" : "Verify the record"}
        </button>
      ) : "error" in check.answer ? (
        <p className="rounded-[16px] bg-black/40 p-4 text-[13.5px] text-ink/60">
          The verifier did not answer: {check.answer.error}.{" "}
          <button type="button" onClick={run} className="inline-flex min-h-11 items-center font-semibold text-accent">
            Try again
          </button>
        </p>
      ) : (
        <div className="rounded-[16px] bg-black/40 p-4">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
            <span aria-hidden className={`grid size-5 place-items-center rounded-full ${check.answer.ok ? "bg-accent text-accent-ink" : "bg-raise text-ink"}`}>
              {check.answer.ok ? "✓" : "!"}
            </span>
            {check.answer.ok ? "Record verified" : "Not verified"} · anchor {check.answer.anchorState}
          </p>
          <p className="mt-2 text-[13.5px] leading-[1.55] text-ink/65">{check.answer.verdict}</p>
          <p className="mt-2 break-all font-mono text-[11.5px] text-ink/40">
            head {check.answer.chain.head.slice(0, 24)}… · {check.answer.chain.length} signal{check.answer.chain.length === 1 ? "" : "s"}
            {check.answer.cluster ? ` · ${check.answer.cluster}` : ""} · checked {timeUtc(check.answer.readAt)}
          </p>
          {check.answer.anchors[0]?.explorerUrl ? (
            <a
              href={check.answer.anchors[0].explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-[13px] font-semibold text-accent hover:text-accent-hover"
            >
              Anchor transaction (slot {check.answer.anchors[0].slot ?? "unknown"}) on Solana Explorer →
            </a>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Card({ s }: { s: StrategyListing }) {
  const v = s.luck ? VERDICT_ART[s.luck.verdict] : null;
  const fwd = pct(s.forward?.returnPct ?? null);
  const bt = pct(s.backtest?.metrics.totalReturnPct ?? null);
  const oos = pct(s.luck?.oosReturn ?? null);
  return (
    <li id={s.id} className="scroll-mt-24 rounded-[28px] bg-panel p-5 sm:p-7">
      <div className="flex items-start gap-4">
        {v ? <Image src={v.src} alt={`Verdict: ${v.label}`} width={120} height={120} className="size-14 shrink-0" /> : null}
        <div className="min-w-0 flex-1">
          <h3 className="text-balance text-[19px] font-semibold leading-tight tracking-[-0.03em] text-ink">{s.title}</h3>
          <p className="mt-1 text-[13px] text-ink/50">
            {s.instrument.label} · {TIMEFRAME[s.timeframe] ?? s.timeframe} · {s.side} · by {s.author.agent ? "an agent" : s.author.wallet}
          </p>
        </div>
        <span className="hidden shrink-0 rounded-full bg-accent/15 px-3 py-1 text-[12.5px] font-semibold text-accent sm:inline-block">{priceLabel(s.price)}</span>
      </div>
      {s.about ? <p className="mt-4 text-[14.5px] leading-[1.6] text-ink/65">{s.about}</p> : null}
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Since listing" value={fwd.text} tone={fwd.tone} sub={daysLive(s.forward?.daysLive)} />
        <Stat label="Deflated Sharpe" value={s.luck ? s.luck.deflatedSharpe.toFixed(2) : "—"} sub={s.luck ? `${s.luck.variantsTried} variant${s.luck.variantsTried === 1 ? "" : "s"} tried` : undefined} />
        <Stat label="Out of sample" value={oos.text} tone={oos.tone} sub="Last 30% of bars" />
        <Stat label="Backtest" value={bt.text} tone={bt.tone} sub={s.backtest ? `${s.backtest.metrics.trades} trades · max DD ${s.backtest.metrics.maxDrawdownPct.toFixed(1)}%` : undefined} />
      </div>
      {s.luck?.why ? <p className="mt-4 text-[13.5px] leading-[1.55] text-ink/55">{v?.label}: {s.luck.why}</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink/40">
        <span className="sm:hidden">{priceLabel(s.price)}</span>
        <span>{s.subscribers} subscriber{s.subscribers === 1 ? "" : "s"}</span>
        <span>{s.sealed ? "Rules sealed" : "Rules public"}</span>
        {s.commitment ? <span className="font-mono">commitment {s.commitment.slice(0, 12)}…</span> : null}
        {s.backtest?.source ? <span className="w-full truncate">Candles: {s.backtest.source}</span> : null}
      </div>
      <Verify id={s.id} />
    </li>
  );
}

/** Every listing, live from the Strategy Market, in the order the market ranks them. */
export function StrategyBoard() {
  const [sort, setSort] = useState<(typeof SORTS)[number]["id"]>("deflated_sharpe");
  const [load, retry] = useJson<StrategiesAnswer>(`/api/strategies?limit=24&sort=${sort}`, 60_000);

  return (
    <div>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <p className="flex items-center gap-2.5 text-[14px] font-semibold text-ink">
          <span aria-hidden className={`size-2.5 rounded-full ${load.state === "error" ? "bg-ink/30" : "animate-pulse-dot bg-accent"}`} />
          {load.state === "ok" && "total" in load.data
            ? `${load.data.total} listed · read at ${timeUtc(load.data.readAt)} · refreshes every minute`
            : load.state === "loading"
              ? "Reading the Strategy Market…"
              : "The Strategy Market did not answer"}
        </p>
        <div role="group" aria-label="Sort strategies" className="flex gap-1 overflow-x-auto rounded-full bg-panel p-1">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={sort === s.id}
              onClick={() => setSort(s.id)}
              className={`h-10 shrink-0 rounded-full px-4 text-[13.5px] font-semibold transition-colors ${sort === s.id ? "bg-accent text-accent-ink" : "text-ink/60 hover:text-ink"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {load.state === "loading" ? (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Loading strategies">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="skeleton h-[320px] rounded-[28px]" />
            ))}
          </ul>
        ) : load.state === "error" ? (
          <div className="rounded-[28px] bg-panel p-8 text-center">
            <p className="text-[16px] font-semibold text-ink">No listings to show right now</p>
            <p className="mx-auto mt-2 max-w-md text-[14px] text-ink/55">
              The Strategy Market did not answer ({load.message}). This page shows nothing rather than an old list.
            </p>
            <button type="button" onClick={retry} className="mt-5 inline-flex h-11 items-center rounded-full bg-accent px-5 text-[14px] font-semibold text-accent-ink hover:bg-accent-hover">
              Try again
            </button>
          </div>
        ) : "strategies" in load.data && load.data.strategies.length > 0 ? (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {load.data.strategies.map((s) => (
              <Card key={s.id} s={s} />
            ))}
          </ul>
        ) : (
          <div className="rounded-[28px] bg-panel p-8 text-center">
            <Image src="/art/scenes/empty-positions.webp" alt="" width={720} height={720} className="mx-auto w-40" />
            <p className="mt-3 text-[16px] font-semibold text-ink">No strategy is listed yet</p>
          </div>
        )}
      </div>
    </div>
  );
}
