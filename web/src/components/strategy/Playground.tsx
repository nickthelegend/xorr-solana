"use client";
/**
 * The Backtest tab's "play with it" (2026-11-20): pick a period and an amount and read what the published backtest did
 * over it, on the instrument's real candles (`GET /market/ohlc`). Every figure comes from the backtest's own equity curve,
 * nothing re-simulated, so a sealed strategy can be played with too. Where the rules are visible (open rules, or the
 * author's own), "Re-run" changes size, leverage and exits and sends them to `POST /strategies/backtest`, a real replay
 * on real candles that the server keeps as the caller's draft; an open listing can also be forked whole.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Candle } from "@/components/CandleChart";
import { Icon } from "@/components/Icon";
import { Button, Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { usd } from "@/lib/format";
import { load, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import {
  PERIODS,
  asReturnSeries,
  day,
  periodOf,
  plainPct,
  ratio,
  returnPct,
  typedPositive,
  variantRules,
  type BacktestResult,
  type Metrics,
  type Period,
  type StrategyDetail,
} from "@/lib/strategies";
import { KEYS, market } from "./api";
import { EquityChart } from "./EquityChart";
import { AmountField, Chips } from "./parts";

const CandleChart = dynamic(() => import("@/components/CandleChart").then((m) => m.CandleChart), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "text-ink" : n > 0 ? "text-up" : "text-down");
const AMOUNTS = ["100", "500", "1000", "5000"] as const;
/** "$1,000": a quick amount, without cents. */
export const wholeUsd = (a: string) => "$" + Number(a).toLocaleString("en-US");
const DAY_MS = 86_400_000;

/** The symbol `/market/ohlc` serves for what a strategy trades: the xStock itself, SOL, or a perp's spot reference. */
function candleSymbol(s: StrategyDetail): { symbol: string; label: string } {
  if (s.rules?.instrument.kind === "xstock") return { symbol: s.rules.instrument.symbol, label: `${s.rules.instrument.symbol} · Jupiter prices` };
  if (s.instrument.kind === "xstock") return { symbol: s.instrument.label, label: `${s.instrument.label} · Jupiter prices` };
  const base = s.instrument.label.replace(/-PERP$/i, "");
  return { symbol: base, label: s.instrument.kind === "perp" ? `${base} spot reference` : `${base} · spot` };
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[12px] text-mute">{label}</p>
      <p className={cx("num mt-0.5 truncate text-[20px] font-semibold leading-tight", tone ?? "text-ink")}>{value}</p>
      {sub && <p className="num mt-0.5 truncate text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

export function Playground({ s }: { s: StrategyDetail }) {
  const bt = s.backtest;
  const [period, setPeriod] = useState<Period>("All");
  const [amountText, setAmountText] = useState("1000");
  const amount = typedPositive(amountText) ?? 0;
  const days = PERIODS.find((p) => p.value === period)!.days;
  const view = useMemo(() => (bt ? periodOf(bt.equity, days, amount) : null), [bt, days, amount]);
  const sym = candleSymbol(s);
  const spanDays = bt ? Math.min(365, Math.max(7, Math.ceil((bt.range.to - bt.range.from) / DAY_MS) + 2)) : 0;
  const candles = useApi(
    bt ? `ohlc:${sym.symbol}:${spanDays}` : null,
    async (): Promise<Candle[]> => (await xorr.ohlc(sym.symbol, spanDays)).rows,
    { staleMs: 300_000, retryMs: 8_000 },
  );
  const shownCandles = useMemo(() => (candles.data && view ? candles.data.filter((c) => c[0] >= view.from - DAY_MS && c[0] <= view.to + DAY_MS) : []), [candles.data, view]);

  if (!bt) return <Empty icon="candles" title="Not backtested yet" />;
  const intraday = bt.timeframe !== "1d";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="space-y-2">
          <p className="text-[13px] text-ink-2">Period</p>
          <Chips label="Period" value={period} onChange={setPeriod} items={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
        </div>
        <div className="space-y-2">
          <p className="text-[13px] text-ink-2">Amount</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chips label="Amount" value={(AMOUNTS as readonly string[]).includes(amountText) ? amountText : ""} onChange={setAmountText} items={AMOUNTS.map((a) => ({ value: a, label: wholeUsd(a) }))} />
            <input
              aria-label="Your own amount in USDC"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.]/g, "").slice(0, 9))}
              className="num h-8 w-24 rounded-full bg-raise px-3 text-[12px] text-ink outline-none focus:ring-2 focus:ring-lavender/50"
            />
          </div>
        </div>
      </div>

      {view ? (
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Tile label={`${usd(amount)} became`} value={view.endValue != null ? usd(view.endValue) : "—"} tone={toneCls(view.returnPct)} sub={`${day(view.from)} to ${day(view.to)}`} />
          <Tile label="Return" value={returnPct(view.returnPct)} tone={toneCls(view.returnPct)} sub={`Over ${Math.max(1, Math.round((view.to - view.from) / DAY_MS))} days`} />
          <Tile label="Worst fall" value={plainPct(view.maxDrawdownPct)} sub="From a high, in the period" />
          <Tile label="Whole backtest" value={returnPct(bt.metrics.totalReturnPct)} tone={toneCls(bt.metrics.totalReturnPct)} sub={`${bt.metrics.trades} trade${bt.metrics.trades === 1 ? "" : "s"}`} />
        </div>
      ) : (
        <p className="text-[13px] text-mute">The backtest has too few bars in that period.</p>
      )}

      <div className="overflow-hidden rounded-xl bg-raise/40">
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[12px]">
          <span className="font-medium text-ink">Price</span>
          <span className="truncate text-faint">{sym.label}</span>
        </div>
        <div className="relative h-[260px]">
          {candles.error && !candles.data ? (
            <Failure error={candles.error} onRetry={candles.reload} retrying={candles.retryAt != null} className="h-full py-4" />
          ) : !candles.data ? (
            <div className="flex h-full items-center justify-center p-4">
              <Skeleton className="h-full w-full" />
            </div>
          ) : shownCandles.length < 2 ? (
            <Empty icon="candles" title="No candles for this period" className="h-full py-4" />
          ) : (
            <CandleChart key={`${period}:${shownCandles.length}`} rows={shownCandles} className="absolute inset-0" />
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl bg-raise/40">
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[12px]">
          <span className="font-medium text-ink">Strategy, from the start of the period</span>
          <span className="flex items-center gap-1 text-faint">
            Backtest
            <InfoTip label="About the backtest" align="right">
              Its own equity curve, replayed bar by bar on {bt.source}, with fees and slippage. Past results are no promise.
            </InfoTip>
          </span>
        </div>
        <div className="relative h-[220px]">
          {view && view.series.length > 1 ? (
            <EquityChart key={period} points={view.series} intraday={intraday} label="Backtest equity in the period" className="h-full w-full" />
          ) : (
            <Empty icon="pulse" title="Too few bars in this period" className="h-full py-4" />
          )}
        </div>
      </div>

      <Rerun s={s} />
    </div>
  );
}

const cmp: { label: string; get: (m: Metrics) => string; tone?: boolean }[] = [
  { label: "Return", get: (m) => returnPct(m.totalReturnPct), tone: true },
  { label: "Worst fall", get: (m) => plainPct(m.maxDrawdownPct) },
  { label: "Win rate", get: (m) => plainPct(m.winRatePct, 0) },
  { label: "Trades", get: (m) => String(m.trades) },
  { label: "Return per risk", get: (m) => ratio(m.sharpe) },
];

/** Change size, leverage and exits and replay them for real, where the rules can be read; otherwise say why not. */
function Rerun({ s }: { s: StrategyDetail }) {
  const router = useRouter();
  const r = s.rules;
  const perp = s.instrument.kind === "perp";
  const [size, setSize] = useState(r ? String(r.sizePct) : "");
  const [lev, setLev] = useState(r ? String(r.leverage) : "");
  const [stop, setStop] = useState(r?.exits.stopPct != null ? String(r.exits.stopPct) : "");
  const [tp, setTp] = useState(r?.exits.takeProfitPct != null ? String(r.exits.takeProfitPct) : "");
  const [busy, setBusy] = useState<"rerun" | "fork" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [ranWith, setRanWith] = useState<unknown>(null);

  if (!r)
    return (
      <div className="flex items-start gap-3 border-t border-line pt-5">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-mute" />
        <p className="text-[13px] leading-relaxed text-ink-2">
          Sealed rules: only the author can re-run it with other settings. <span className="text-mute">Any period of its curve is above.</span>
        </p>
      </div>
    );

  const edit = {
    sizePct: typedPositive(size),
    leverage: perp ? typedPositive(lev) : undefined,
    stopPct: stop.trim() ? (typedPositive(stop) ?? null) : null,
    takeProfitPct: tp.trim() ? (typedPositive(tp) ?? null) : null,
  };
  const next = variantRules(r, edit);
  // Nothing to replay when the settings are the listing's own, or the ones just replayed.
  const same = JSON.stringify(next) === JSON.stringify(r) || (!!result && JSON.stringify(next) === JSON.stringify(ranWith));

  async function rerun() {
    if (busy) return;
    setBusy("rerun");
    setError(null);
    try {
      const res = await market.rerun(next, `${s.title}`.slice(0, 48) + " (variant)");
      setResult(res);
      setRanWith(next);
      void load(KEYS.mine, market.mine);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  async function fork() {
    if (busy) return;
    setBusy("fork");
    setError(null);
    try {
      const res = await market.fork(s.id);
      void load(KEYS.mine, market.mine);
      router.push(`/strategies/new?draft=${encodeURIComponent(res.strategy.id)}`);
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  }

  const base = s.backtest?.metrics;
  const mine = result?.backtest.metrics;
  return (
    <div className="space-y-4 border-t border-line pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold">Re-run it your way</h3>
          <p className="mt-0.5 text-[12px] text-mute">A real replay on real candles, saved as your draft</p>
        </div>
        {!s.author.isYou && !s.sealed && (
          <Button kind="grey" icon="layers" disabled={!!busy} onClick={() => void fork()}>
            {busy === "fork" ? "Forking…" : "Fork the whole strategy"}
          </Button>
        )}
      </div>
      <div className={cx("grid gap-4", perp ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-1 sm:grid-cols-3")}>
        <AmountField label="Size per entry" unit="% of budget" value={size} onChange={setSize} placeholder={String(r.sizePct)} />
        {perp && <AmountField label="Leverage" unit="x" value={lev} onChange={setLev} placeholder={String(r.leverage)} />}
        <AmountField label="Stop" unit="%" value={stop} onChange={setStop} placeholder="None" />
        <AmountField label="Take profit" unit="%" value={tp} onChange={setTp} placeholder="None" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" icon="candles" disabled={same || !!busy || !edit.sizePct} onClick={() => void rerun()}>
          {busy === "rerun" ? "Replaying on real candles…" : same ? (result ? "Replayed · change a setting" : "Change a setting to re-run") : "Re-run on real candles"}
        </Button>
        {result && (
          <Link href={`/strategies/${encodeURIComponent(result.strategy.id)}`} className="inline-flex h-11 items-center gap-1 text-[13px] font-medium text-ink hover:underline">
            Open your draft <Icon name="chevronRight" size={12} />
          </Link>
        )}
      </div>
      {error ? <Failure error={error} compact /> : null}
      {busy === "rerun" && (
        <div className="space-y-2" aria-busy>
          <Skeleton className="h-10" />
          <Skeleton className="h-[180px]" />
        </div>
      )}
      {result && base && mine && (
        <div className="pop-in space-y-4">
          <div className="scroll overflow-x-auto">
            <table className="w-full min-w-[480px] text-[13px]">
              <thead className="text-left text-[12px] text-mute">
                <tr className="h-9 border-b border-line">
                  <th className="pr-3 font-normal" />
                  {cmp.map((c) => (
                    <th key={c.label} className="px-3 text-right font-normal">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["As listed", base],
                    ["Your variant", mine],
                  ] as const
                ).map(([label, m]) => (
                  <tr key={label} className="h-11 border-b border-line last:border-b-0">
                    <td className="pr-3 text-ink-2">{label}</td>
                    {cmp.map((c) => (
                      <td key={c.label} className={cx("num px-3 text-right", c.tone ? toneCls(m.totalReturnPct) : "text-ink")}>
                        {c.get(m)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.backtest.equity.length > 1 && (
            <div className="h-[200px] overflow-hidden rounded-xl">
              <EquityChart points={asReturnSeries(result.backtest.equity)} intraday={result.backtest.timeframe !== "1d"} label="Your variant's backtest equity" className="h-full w-full" />
            </div>
          )}
          <p className="text-[11px] text-faint">
            {result.backtest.range.bars} real {result.backtest.timeframe} bars · {day(result.backtest.range.from)} to {day(result.backtest.range.to)} · luck: {result.luck.verdict}
          </p>
        </div>
      )}
    </div>
  );
}
