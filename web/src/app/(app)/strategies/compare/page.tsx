"use client";
/**
 * Compare strategies on the web (2026-11-19), as eToro and Composer compare: up to three listings side by side, their
 * backtests on one chart, and every figure in one table with the best in each row marked. Picks live in the URL
 * (`?ids=a,b,c`), so a comparison can be shared. Every figure is the server's (`GET /market/strategies/:id`).
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { shortAddress } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import {
  PLAIN,
  asReturnSeries,
  bestOf,
  compareIds,
  day,
  daysLive,
  instrumentSymbol,
  leverageOf,
  plainPct,
  priceShort,
  ratio,
  returnPct,
  sideText,
  type StrategyDetail,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { COMPARE_INKS, CompareChart } from "@/components/strategy/CompareChart";
import { Crumbs, InstrumentMark, Page, VerdictBadge, VerdictMedal } from "@/components/strategy/parts";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { rise } from "@/components/strategy/motion";

type Row = {
  label: string;
  hint?: string;
  get: (s: StrategyDetail) => ReactNode;
  num?: (s: StrategyDetail) => number | null | undefined;
  better?: "high" | "low";
  tone?: (s: StrategyDetail) => number | null | undefined;
};

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "" : n > 0 ? "text-up" : "text-down");

const ROWS: { group: string; rows: Row[] }[] = [
  {
    group: "Luck",
    rows: [
      { label: "Verdict", get: (s) => (s.luck ? <VerdictBadge verdict={s.luck.verdict} /> : "Unscored") },
      { label: "Skill score", hint: PLAIN.deflatedSharpe, get: (s) => (s.luck ? ratio(s.luck.deflatedSharpe) : "—"), num: (s) => s.luck?.deflatedSharpe, better: "high" },
      { label: "Versions tried", get: (s) => (s.luck ? s.luck.variantsTried : "—"), num: (s) => s.luck?.variantsTried, better: "low" },
    ],
  },
  {
    group: "Live",
    rows: [
      { label: "Live return", hint: PLAIN.forward, get: (s) => returnPct(s.forward.returnPct), num: (s) => s.forward.returnPct, better: "high", tone: (s) => s.forward.returnPct },
      { label: "Closed trades", get: (s) => s.forward.closedTrades, num: (s) => s.forward.closedTrades, better: "high" },
      { label: "Live for", get: (s) => daysLive(s.forward.daysLive) },
      { label: "Listed", get: (s) => day(s.firstListedAt) },
    ],
  },
  {
    group: "Backtest",
    rows: [
      { label: "Return", hint: PLAIN.backtest, get: (s) => (s.backtest ? returnPct(s.backtest.metrics.totalReturnPct) : "—"), num: (s) => s.backtest?.metrics.totalReturnPct, better: "high", tone: (s) => s.backtest?.metrics.totalReturnPct },
      { label: "Return per unit of risk", get: (s) => (s.backtest ? ratio(s.backtest.metrics.sharpe) : "—"), num: (s) => s.backtest?.metrics.sharpe, better: "high" },
      { label: "Max drawdown", hint: PLAIN.drawdown, get: (s) => (s.backtest ? plainPct(s.backtest.metrics.maxDrawdownPct) : "—"), num: (s) => s.backtest?.metrics.maxDrawdownPct, better: "low" },
      { label: "Win rate", get: (s) => (s.backtest ? plainPct(s.backtest.metrics.winRatePct, 0) : "—"), num: (s) => s.backtest?.metrics.winRatePct, better: "high" },
      { label: "Trades", get: (s) => (s.backtest ? s.backtest.metrics.trades : "—"), num: (s) => s.backtest?.metrics.trades, better: "high" },
      { label: "On unseen data", hint: PLAIN.walkForward, get: (s) => (s.backtest ? returnPct(s.backtest.walkForward.outOfSample.totalReturnPct) : "—"), num: (s) => s.backtest?.walkForward.outOfSample.totalReturnPct, better: "high", tone: (s) => s.backtest?.walkForward.outOfSample.totalReturnPct },
    ],
  },
  {
    group: "Following",
    rows: [
      { label: "Trades", get: (s) => `${s.instrument.label} · ${s.timeframe} · ${sideText(s.side, leverageOf(s))}` },
      { label: "Price", get: (s) => priceShort(s.price) },
      { label: "Subscribers", get: (s) => s.subscribers, num: (s) => s.subscribers, better: "high" },
      { label: "Rules", get: (s) => (s.sealed ? "Sealed" : "Open") },
      { label: "Author", get: (s) => (s.author.isYou ? "You" : s.author.wallet ? shortAddress(s.author.wallet) : "—") },
    ],
  },
];

function Compare() {
  const params = useSearchParams();
  const router = useRouter();
  const ids = useMemo(() => compareIds(params.get("ids")), [params]);
  const list = useApi(KEYS.list("deflated_sharpe"), () => market.list({ sort: "deflated_sharpe" }), { refreshMs: 60_000 });
  const picked = useApi(ids.length ? `strategies:compare:${ids.join(",")}` : null, () => Promise.all(ids.map((id) => market.get(id))));
  const [subscribing, setSubscribing] = useState<StrategyDetail | null>(null);
  const cols = useMemo(() => picked.data ?? [], [picked.data]);
  const logos = useLogos(useMemo(() => [...cols, ...(list.data?.strategies ?? [])].map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)), [cols, list.data]));
  const series = useMemo(() => cols.filter((s) => s.backtest && s.backtest.equity.length > 1).map((s) => ({ id: s.id, points: asReturnSeries(s.backtest!.equity) })), [cols]);
  const setIds = (next: string[]) => router.replace(next.length ? `/strategies/compare?ids=${next.map(encodeURIComponent).join(",")}` : "/strategies/compare", { scroll: false });
  const options = list.data?.strategies ?? [];

  return (
    <Page>
      <Crumbs items={[{ label: "Strategy market", href: "/strategies" }, { label: "Compare" }]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]">Compare strategies</h1>
          <p className="mt-1 text-[13px] text-mute">Up to three, side by side</p>
        </div>
      </div>

      {/* The picks: one slot per column, a select of every listing. */}
      <section aria-label="Pick strategies" className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3">
        {[0, 1, 2].map((slot) => {
          const id = ids[slot];
          const s = cols.find((c) => c.id === id);
          return (
            <div key={slot} className={cx("flex min-w-0 items-center gap-3 rounded-panel bg-panel p-3.5", rise(slot).className)} style={rise(slot).style}>
              <span aria-hidden className="h-8 w-1 shrink-0 rounded-full" style={{ background: id ? COMPARE_INKS[slot] : "rgb(247 247 248 / 0.08)" }} />
              {s ? <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={34} /> : <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-raise text-mute"><Icon name="plus" size={14} /></span>}
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">{`Strategy ${slot + 1}`}</span>
                <select
                  value={id ?? ""}
                  onChange={(e) => {
                    const next = [...ids];
                    if (e.target.value) next[slot] = e.target.value;
                    else next.splice(slot, 1);
                    setIds(compareIds(next.filter(Boolean).join(",")));
                  }}
                  disabled={!list.data}
                  className="h-11 w-full cursor-pointer appearance-none truncate rounded-full bg-chip pl-4 pr-9 text-[13px] font-medium text-ink outline-none focus:ring-2 focus:ring-lavender/50 disabled:opacity-50"
                >
                  <option value="">{id ? "Remove from compare" : "Add a strategy"}</option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id} disabled={ids.includes(o.id) && o.id !== id}>
                      {o.title}
                    </option>
                  ))}
                </select>
                <Icon name="chevronDown" size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-mute" />
              </label>
            </div>
          );
        })}
      </section>

      {list.error && !list.data ? (
        <div className="mt-2 rounded-panel bg-panel">
          <Failure error={list.error} onRetry={list.reload} />
        </div>
      ) : ids.length < 2 ? (
        <div className="mt-2 rounded-panel bg-panel">
          <Empty
            art="leaderboard"
            title={ids.length ? "Add one more to compare" : "Pick two or three strategies"}
            action={
              options.length >= 2
                ? { label: "Compare the top three", onClick: () => setIds(options.slice(0, 3).map((o) => o.id)) }
                : { label: "Back to the market", href: "/strategies" }
            }
          />
        </div>
      ) : picked.error && !picked.data ? (
        <div className="mt-2 rounded-panel bg-panel">
          <Failure error={picked.error} onRetry={picked.reload} />
        </div>
      ) : !picked.data ? (
        <div className="mt-2 space-y-2" aria-busy="true">
          <Skeleton className="h-[340px] rounded-panel" />
          <Skeleton className="h-[480px] rounded-panel" />
        </div>
      ) : (
        <>
          <section aria-label="Backtests on one chart" className="mt-2 overflow-hidden rounded-panel bg-panel">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 pb-1 pt-4">
              <h2 className="mr-auto text-[14px] font-semibold">Backtests</h2>
              {cols.map((s, i) => (
                <span key={s.id} className="inline-flex min-w-0 items-center gap-2 text-[12px] text-ink-2">
                  <span aria-hidden className="h-[3px] w-4 shrink-0 rounded-full" style={{ background: COMPARE_INKS[i] }} />
                  <span className="max-w-[200px] truncate">{s.title}</span>
                </span>
              ))}
            </div>
            <div className="h-[300px] sm:h-[340px]">
              {series.length ? (
                <CompareChart series={series} label="Backtest equity of each strategy" className="xs-draw h-full w-full" />
              ) : (
                <p className="flex h-full items-center justify-center text-[12px] text-mute">No backtest curves</p>
              )}
            </div>
            <p className="flex items-center gap-1 border-t border-line px-4 py-2 text-[11px] text-faint">
              Move from each start · Past results are no promise
              <InfoTip label="About the backtest" align="left">{PLAIN.backtest}</InfoTip>
            </p>
          </section>

          <section aria-label="Side by side" className="mt-2 overflow-hidden rounded-panel bg-panel">
            <div className="scroll overflow-x-auto">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead>
                  <tr className="border-b border-line align-top">
                    <th className="sticky left-0 z-10 w-[170px] bg-panel px-4 py-4 text-left text-[12px] font-normal text-mute">Strategy</th>
                    {cols.map((s, i) => (
                      <th key={s.id} className={cx("min-w-[200px] px-4 py-4 text-left font-normal", rise(i).className)} style={rise(i).style}>
                        <div className="flex items-start gap-3">
                          <span aria-hidden className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ background: COMPARE_INKS[i] }} />
                          <div className="min-w-0">
                            <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink hover:underline">
                              {s.title}
                            </Link>
                            <div className="mt-2 flex items-center gap-2">
                              {s.luck && <VerdictMedal verdict={s.luck.verdict} size={26} />}
                              {s.author.isYou ? (
                                <span className="text-[12px] text-mute">Yours</span>
                              ) : s.status === "listed" ? (
                                <Button size="sm" className="xs-press h-9 px-3.5 text-[12px]" onClick={() => setSubscribing(s)}>
                                  Subscribe
                                </Button>
                              ) : (
                                <span className="text-[12px] text-mute">Not listed</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                {ROWS.map((g) => (
                  <tbody key={g.group}>
                    <tr>
                      <th colSpan={cols.length + 1} className="sticky left-0 bg-panel px-4 pb-1.5 pt-5 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-faint">
                        {g.group}
                      </th>
                    </tr>
                    {g.rows.map((r) => {
                      const best = r.num && r.better ? bestOf(cols.map(r.num), r.better) : [];
                      return (
                        <tr key={`${g.group}:${r.label}`} className="border-b border-line last:border-b-0">
                          <th scope="row" className="sticky left-0 z-10 bg-panel px-4 py-3 text-left text-[12px] font-normal text-mute" title={r.hint}>
                            <span className={cx(r.hint && "underline decoration-dotted decoration-white/25 underline-offset-4")}>{r.label}</span>
                          </th>
                          {cols.map((s, i) => (
                            <td key={s.id} className={cx("px-4 py-3", r.num && "num", r.tone ? toneCls(r.tone(s)) : "text-ink")}>
                              <span className="inline-flex items-center gap-1.5">
                                {r.get(s)}
                                {best.includes(i) && (
                                  <span className="inline-flex h-[18px] items-center rounded bg-select px-1.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-ink">Best</span>
                                )}
                              </span>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </section>
          <p className="mt-3 flex items-center gap-1 text-[12px] text-faint">
            Best in each row is marked
            <InfoTip label="About “best”" align="left">“Best” compares only these columns. A short live record says little yet.</InfoTip>
          </p>
        </>
      )}

      {subscribing && <SubscribeDialog strategy={subscribing} leverage={leverageOf(subscribing)} onClose={() => setSubscribing(null)} onSubscribed={() => picked.reload()} />}
    </Page>
  );
}

export default function ComparePage() {
  return (
    <Suspense>
      <Compare />
    </Suspense>
  );
}
