"use client";
/**
 * A listing's record and its working (2026-11-20, moved out of the detail page so its tabs stay readable): the live
 * signals with the open position, the proof that `GET /market/strategies/:id/verify` recomputes (chain from genesis and
 * the Solana anchors read back), the luck score with its walk-forward, and what the backtest assumed.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, CopyButton, Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { usd } from "@/lib/format";
import {
  PLAIN,
  PROOF_LABEL,
  VERDICT_LABEL,
  VERDICT_MEANING,
  anchorStatus,
  day,
  dayTime,
  explorerTx,
  plainPct,
  proofState,
  ratio,
  returnPct,
  shortHash,
  signalLine,
  type BacktestReport,
  type Metrics,
  type StrategyDetail,
  type Verification,
} from "@/lib/strategies";
import { Fact, VerdictMedal } from "./parts";

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "text-ink" : n > 0 ? "text-up" : "text-down");
const toneOf = (n: number): "up" | "down" | "flat" => (n > 0 ? "up" : n < 0 ? "down" : "flat");

export function Trades({ s }: { s: StrategyDetail }) {
  const latest = useMemo(() => [...s.signals].reverse(), [s.signals]);
  const [all, setAll] = useState(false);
  const shown = all ? latest : latest.slice(0, 12);
  const fwd = s.forward;
  return (
    <div className="space-y-6">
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
          <p className="py-6 text-center text-[12px] text-mute">Nothing on the record yet</p>
        ) : (
          <ol className="divide-y divide-line">
            {shown.map((sig) => (
              <li key={sig.seq} className="flex min-h-[52px] items-center gap-3 py-2">
                <span className="num w-9 shrink-0 text-[12px] text-faint">#{sig.seq}</span>
                <span
                  className={cx(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                    sig.kind === "entry" ? (sig.body.side === "short" ? "bg-down/10 text-down" : "bg-up/10 text-up") : sig.kind === "exit" ? "bg-white/[0.06] text-ink-2" : "bg-select text-ink",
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
          <button type="button" onClick={() => setAll(!all)} className="mt-2 h-11 text-[12px] font-medium text-ink hover:underline">
            {all ? "Show the latest 12" : `Show all ${latest.length}`}
          </button>
        )}
      </div>
    </div>
  );
}

const wfCols: { label: string; get: (m: Metrics) => ReactNode; tone?: (m: Metrics) => string }[] = [
  { label: "Return", get: (m) => returnPct(m.totalReturnPct), tone: (m) => toneCls(m.totalReturnPct) },
  { label: "Return per risk", get: (m) => ratio(m.sharpe) },
  { label: "Max DD", get: (m) => plainPct(m.maxDrawdownPct) },
  { label: "Win rate", get: (m) => plainPct(m.winRatePct, 0) },
  { label: "Trades", get: (m) => m.trades },
];

export function LuckTab({ s }: { s: StrategyDetail }) {
  const luck = s.luck;
  const wf = s.backtest?.walkForward;
  if (!luck) return <Empty icon="target" title="Not scored for luck yet" />;
  const why = luck.why.replace("{n}", String(luck.variantsTried));
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <VerdictMedal verdict={luck.verdict} size={72} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1 text-[18px] font-semibold">
              {VERDICT_LABEL[luck.verdict]}
              <InfoTip label="Why this verdict" align="left">
                {VERDICT_MEANING[luck.verdict]} {why}
              </InfoTip>
            </h3>
            <span className="num inline-flex items-center gap-1 text-[12px] text-mute">
              Skill score {ratio(luck.deflatedSharpe)}
              <InfoTip label="What the skill score is">{PLAIN.deflatedSharpe}</InfoTip>
            </span>
          </div>
        </div>
      </div>

      {wf && (
        <div>
          <h3 className="flex items-center gap-1 text-[14px] font-semibold">
            Walk-forward
            <InfoTip label="What walk-forward is" align="left">{PLAIN.walkForward}</InfoTip>
          </h3>
          <p className="num mt-0.5 text-[12px] text-mute">
            Split {day(wf.splitAt)} · {wf.variantsSwept} versions tried · {wf.chosenIsAsWritten ? "best as written" : "best not as written"}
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
          <Fact label="Skill score" value={ratio(luck.deflatedSharpe, 3)} hint={PLAIN.deflatedSharpe} />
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

export function Costs({ bt }: { bt: BacktestReport | null }) {
  if (!bt) return <Empty icon="coins" title="No backtest yet" />;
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
              <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-mute" />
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

export function Proof({ v, error, loading, recheck }: { v?: Verification & { checkedAt: number }; error?: unknown; loading: boolean; recheck: () => void }) {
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
              {loading ? "Reading the stamps from Solana…" : v ? v.verdict : error ? "The checker did not answer." : ""}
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
              tone={v.chain.ok ? "ink" : "down"}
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
              <p className="rounded-xl bg-raise px-4 py-5 text-center text-[12px] text-mute">No stamp on Solana yet</p>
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
                            st.tone === "ok" ? "bg-select text-ink" : st.tone === "bad" ? "bg-down/10 text-down" : "bg-white/[0.06] text-mute",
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
                          className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-ink hover:bg-select"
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
              <button type="button" onClick={() => setAllAnchors(!allAnchors)} className="mt-1 inline-flex h-11 items-center text-[12px] font-medium text-ink hover:underline">
                {allAnchors ? "Show the newest 3" : `Show all ${v.anchors.length} anchors`}
              </button>
            )}
          </div>

          <div className="rounded-xl bg-raise p-4">
            <h3 className="flex items-center gap-1 text-[13px] font-semibold">
              Check it yourself
              <InfoTip label="How the proof works" align="left">
                {PLAIN.proof} Redo the math below and you get the same hashes. Edit or delete one trade and every hash after it breaks.
              </InfoTip>
            </h3>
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
          </div>
        </>
      )}
    </div>
  );
}

