"use client";
/**
 * One agent's profile (2026-11-20, v10): who it is and Copy (run it on your wallet) or Let go; its record now
 * (`/agents/leaderboard`, from this wallet's real fills) and over time (`/agents/history/:agent`, kept every 15 minutes,
 * plus the USDC in its own wallet); its strategy (what it does, and the Strategy market listings its signal budget
 * hired, `/agents/:id/signal-budget`); its limits (as set on this wallet); and its record with receipts (its lines in
 * `/activity`, each trade linking its transaction). The series starts when the server first recorded the agent.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import dynamic from "next/dynamic";
import { AgentConversation } from "@/components/ChatHub";
import { Button, Change, Empty, Failure, InfoTip, Skeleton, Tabs, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { notFound } from "@/components/social/api";
import { describe } from "@/lib/errors";
import { age, duration, signedUsd, usd } from "@/lib/format";
import { prime, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { FACE_BG } from "@/lib/theme";

const ValueChart = dynamic(() => import("@/components/ValueChart").then((m) => m.ValueChart), { ssr: false, loading: () => <Skeleton className="absolute inset-4" /> });

type Range = "1D" | "1W" | "1M" | "ALL";

export default function AgentPage() {
  const { id: raw } = useParams<{ id: string }>();
  const id = decodeURIComponent(raw);
  const [range, setRange] = useState<Range>("1W");
  const [series, setSeries] = useState<"pnl" | "wallet">("pnl");
  const board = useApi("agents:leaderboard", xorr.leaderboard, { refreshMs: 60_000 });
  const roster = useApi("agents", xorr.agents);
  const hist = useApi(`agents:history:${id}:${range}`, () => xorr.agentHistory(id, range), { refreshMs: 300_000 });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const activity = useApi("activity", xorr.activity, { refreshMs: 60_000 });
  const row = board.data?.find((r) => r.id === id);
  const agent = roster.data?.find((a) => (a.personaId ?? a.id) === id);
  const name = agent?.name ?? row?.name ?? id;
  const points = useMemo(() => hist.data?.points ?? [], [hist.data]);
  const walletPoints = useMemo(() => points.filter((p) => p.walletUsdc != null), [points]);
  const chartPoints = useMemo(
    () =>
      series === "pnl"
        ? points.map((p) => ({ at: p.at, totalUsd: p.pnlUsd }))
        : walletPoints.map((p) => ({ at: p.at, totalUsd: p.walletUsdc! })),
    [points, walletPoints, series],
  );
  const first = points[0];
  const last = points.at(-1);
  const move = first && last ? last.pnlUsd - first.pnlUsd : null;

  async function toggleHire() {
    if (!agent) return;
    setBusy(true);
    setProblem(null);
    try {
      if (agent.hired) await xorr.fire(agent.id);
      else await xorr.hire(agent.personaId ?? agent.id);
      prime("agents", await xorr.agents());
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  const unknown = board.data && roster.data && !row && !agent;
  if (unknown)
    return (
      <Empty
        className="min-h-[60vh]"
        icon="robot"
        title={`No agent "${id}" on this wallet`}
        action={{ label: "Back to the arena", href: "/agents" }}
      />
    );

  return (
    <div className="mx-auto grid w-full max-w-[1480px] grid-cols-1 gap-3 px-3 py-4 lg:px-5 xl:grid-cols-[minmax(0,1fr)_400px]">
    <div className="min-w-0 space-y-2">
      <Link href="/agents" className="mb-1 inline-flex h-11 sm:h-8 items-center gap-1 text-[12px] text-mute hover:text-ink">
        <Icon name="chevronLeft" size={12} /> Arena
      </Link>
      <section className="flex flex-wrap items-center gap-4 rounded-panel bg-panel p-4">
        <span
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-[20px] font-semibold text-white"
          style={{ background: FACE_BG }}
          aria-hidden
        >
          {name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1 basis-[calc(100%-64px)] sm:basis-auto">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-bold tracking-[-0.02em]">{board.loading && !row && !agent ? <Skeleton className="h-6 w-44" /> : name}</h1>
            {agent && (agent.hired ? <span className="rounded bg-up/15 px-1.5 text-[11px] font-medium text-up">Hired</span> : <span className="rounded bg-white/[0.06] px-1.5 text-[11px] text-mute">Not hired</span>)}
            {agent?.custom && <span className="rounded bg-white/[0.08] px-1.5 text-[11px] text-ink">Yours</span>}
          </div>
          <p className="mt-0.5 text-[13px] text-mute">{agent?.role ?? row?.role ?? ""}</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <a href="#ask" className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-chip px-3 text-[13px] font-semibold text-ink hover:bg-[#28282d] sm:h-8 sm:flex-none xl:hidden">
            <Icon name="chat" size={14} /> Ask {name.split(" ")[0]}
          </a>
          {agent && (
            <Button kind={agent.hired ? "grey" : "primary"} icon={agent.hired ? undefined : "copy"} disabled={busy} onClick={() => void toggleHire()} className="max-sm:flex-1" title={agent.hired ? "Stop it trading on your wallet" : "Run this agent on your wallet, inside your limits"}>
              {busy ? "Saving…" : agent.hired ? "Let go" : "Copy"}
            </Button>
          )}
        </div>
        {problem && <Failure error={new Error(problem)} compact className="w-full" />}
        {agent && !agent.hired && (
          <div className="pop-in flex w-full items-center gap-3 rounded-xl bg-white/[0.03] p-3">
            <img src="/art/scenes/agent-paused.png" alt="" width={48} height={48} className="float h-12 w-12 shrink-0 object-contain" />
            <p className="text-[12px] text-mute">Not hired · chat only</p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: "30-day P&L", value: row ? <Change value={row.pnl30d}>{row.trades ? signedUsd(row.pnl30d) : "$0.00"}</Change> : "—", sub: row?.trades ? "this wallet" : "no trades yet" },
          { label: "Trades", value: row ? String(row.trades) : "—", sub: "last 30 days" },
          { label: "Win rate", value: row?.trades ? `${row.win}%` : "—", sub: row?.trades ? `${Math.round((row.win / 100) * row.trades)} of ${row.trades} in profit` : "no trades yet" },
          {
            label: "Agent wallet",
            value: last?.walletUsdc != null ? usd(last.walletUsdc) : "—",
            sub: last?.walletUsdc != null ? `USDC, ${age(last.at)} ago` : agent?.hired ? "not funded" : "not hired",
          },
        ].map((s) => (
          <div key={s.label} className="overflow-hidden rounded-panel bg-panel p-3.5">
            <p className="text-[11px] text-mute">{s.label}</p>
            <p className="num mt-1 text-[20px] font-semibold">{s.value}</p>
            <p className="mt-0.5 truncate text-[11px] text-faint">{s.sub}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-panel bg-panel">
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Icon name="chart" size={14} className="text-mute" />
          <h2 className="text-[13px] font-semibold">History</h2>
          <Tabs
            kind="pill"
            className="ml-2"
            value={series}
            onChange={setSeries}
            items={[
              { value: "pnl", label: "30-day P&L" },
              { value: "wallet", label: "Wallet USDC" },
            ]}
          />
          {move != null && points.length > 1 && series === "pnl" && (
            <span className="text-[12px] text-mute">
              <Change value={move}>{signedUsd(move)}</Change> over {duration(last!.at - first!.at)}
            </span>
          )}
          <Tabs kind="pill" className="ml-auto" value={range} onChange={setRange} items={["1D", "1W", "1M", "ALL"] as const} />
        </header>
        <div className="relative h-[340px]">
          {hist.error && !hist.data ? (
            <Failure error={hist.error} onRetry={hist.reload} className="h-full" />
          ) : !hist.data ? (
            <div className="flex h-full items-center justify-center">
              <Skeleton className="h-[80%] w-[94%]" />
            </div>
          ) : chartPoints.length < 2 ? (
            <Empty
              className="h-full"
              icon="chart"
              title={series === "wallet" ? "No wallet balance recorded" : points.length === 1 ? "One point recorded so far" : "No history recorded yet"}
              detail={series === "wallet" ? undefined : `Recorded every ${duration(hist.data.everyMs)}`}
              action={range !== "ALL" && points.length < 2 ? { label: "Show all time", onClick: () => setRange("ALL") } : undefined}
            />
          ) : (
            <ValueChart points={chartPoints} className="absolute inset-0" />
          )}
        </div>
        <p className="flex items-center gap-1 border-t border-line px-3 py-2 text-[11px] text-faint">
          {points.length} recorded point{points.length === 1 ? "" : "s"}
          {first ? ` · first ${age(first.at)} ago` : ""}
          <InfoTip label="About these points" align="left">
            Each is the 30-day record the leaderboard computes from this wallet&apos;s fills at that moment; nothing is back-filled.
          </InfoTip>
        </p>
      </section>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <Strategy agentId={agent?.hired ? agent.id : null} role={agent?.role ?? row?.role ?? ""} />
        <Limits limits={agent?.hired ? (agent as { riskLimits?: Record<string, unknown> }).riskLimits : undefined} hired={!!agent?.hired} />
      </div>
      <Receipts events={activity.data} error={activity.error} reload={activity.reload} name={name} id={id} />
    </div>
    {/* The agent is chat-driven: its conversation sits beside its record, with every step it takes shown. */}
    <section id="ask" className="flex h-[560px] min-h-0 flex-col overflow-hidden rounded-panel bg-panel xl:sticky xl:top-[68px] xl:h-[calc(100dvh-52px-34px-32px)]">
      <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5">
        <Icon name="sparkle" size={15} className="text-ink" />
        <h2 className="text-[13px] font-semibold">Ask {name}</h2>
      </header>
      <AgentConversation key={id} agent={id} className="min-h-0 flex-1" />
    </section>
    </div>
  );
}

type Budget = {
  enabled: boolean;
  monthlyUsdc: number;
  perStrategyUsdc: number;
  maxSubscriptions: number;
  autoExecute: boolean;
  criteria: { minDeflatedSharpe?: number; maxDrawdown?: number } & Record<string, unknown>;
  subscriptions: { id: string; strategyId: string; strategyTitle: string | null; budgetUsdc: number; instrument: { label: string } | null }[];
};

/** What it does, and the Strategy market listings its signal budget hired (none until a budget is set). */
function Strategy({ agentId, role }: { agentId: string | null; role: string }) {
  const b = useApi<Budget | null>(agentId ? `agents:budget:${agentId}` : null, async () => {
    try {
      return await api.get<Budget>(`/agents/${encodeURIComponent(agentId!)}/signal-budget`);
    } catch (e) {
      if (notFound(e)) return null;
      throw e;
    }
  }, { staleMs: 60_000 });
  return (
    <section aria-label="Strategy" className="rounded-panel bg-panel p-4">
      <h2 className="text-[14px] font-semibold">Strategy</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{role || "—"}</p>
      <div className="mt-3 border-t border-line pt-3">
        <p className="text-[12px] text-mute">Strategies it copies</p>
        {!agentId ? (
          <p className="mt-1 text-[13px] text-mute">Copy it to give it a signal budget</p>
        ) : b.error && !b.data ? (
          <Failure error={b.error} onRetry={b.reload} compact className="mt-2" />
        ) : b.loading && b.data === undefined ? (
          <Skeleton className="mt-2 h-10" />
        ) : !b.data ? (
          <p className="mt-1 text-[13px] text-mute">No signal budget set</p>
        ) : (
          <>
            <p className="num mt-1 text-[13px] text-ink-2">
              {b.data.enabled ? "On" : "Paused"} · ${b.data.monthlyUsdc.toFixed(2)} a month · ${b.data.perStrategyUsdc.toFixed(2)} each · up to {b.data.maxSubscriptions}
            </p>
            {b.data.subscriptions.length === 0 ? (
              <p className="mt-2 text-[13px] text-mute">Nothing hired yet</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {b.data.subscriptions.map((x) => (
                  <li key={x.id}>
                    <Link href={`/strategies/${encodeURIComponent(x.strategyId)}`} className="flex min-h-[44px] items-center justify-between gap-3 text-[13px] hover:underline">
                      <span className="truncate font-medium">{x.strategyTitle ?? x.strategyId}</span>
                      <span className="num shrink-0 text-mute">{usd(x.budgetUsdc)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const LIMIT_LABEL: Record<string, string> = {
  maxUsdPerTrade: "Max per trade",
  maxUsdcPerTrade: "Max per trade",
  maxPerTradeUsd: "Max per trade",
  dailyCapUsd: "Daily cap",
  dailyUsd: "Daily cap",
  maxDailyUsd: "Daily cap",
  maxLeverage: "Max leverage",
  dailyLossStopUsdc: "Daily loss stop",
  maxDrawdownPct: "Max drawdown",
};

/** The limits this agent trades inside on this wallet, as the server holds them; nothing shown for someone else's. */
function Limits({ limits, hired }: { limits?: Record<string, unknown>; hired: boolean }) {
  const rows = Object.entries(limits ?? {}).filter(([, v]) => typeof v === "number" || typeof v === "boolean" || typeof v === "string");
  return (
    <section aria-label="Limits" className="rounded-panel bg-panel p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold">Limits</h2>
        <Link href="/safety" className="text-[12px] font-medium text-ink hover:underline">
          Safety
        </Link>
      </div>
      {!hired ? (
        <p className="mt-2 text-[13px] text-mute">Set once you copy it</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-mute">Your wallet&apos;s limits apply</p>
      ) : (
        <dl className="mt-1 divide-y divide-line">
          {rows.map(([k, v]) => (
            <div key={k} className="flex min-h-[40px] items-center justify-between gap-3 text-[13px]">
              <dt className="text-mute">{LIMIT_LABEL[k] ?? k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</dt>
              <dd className="num font-medium">{typeof v === "number" ? (/usd/i.test(k) ? usd(v) : /pct/i.test(k) ? `${v}%` : /leverage/i.test(k) ? `${v}×` : String(v)) : String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Its lines in this wallet's activity log, newest first, each trade linking the transaction that proves it. */
function Receipts({ events, error, reload, name, id }: { events?: import("@/lib/types").ActivityEvent[]; error?: unknown; reload: () => void; name: string; id: string }) {
  const mine = (events ?? []).filter((e) => {
    const a = e.agent.toLowerCase();
    return a === name.toLowerCase() || a === id.toLowerCase();
  });
  return (
    <section aria-label="Record" className="overflow-hidden rounded-panel bg-panel">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[14px] font-semibold">Record</h2>
        <span className="num text-[12px] text-faint">{events ? mine.length : ""}</span>
      </header>
      {error && !events ? (
        <Failure error={error} onRetry={reload} compact className="m-3" />
      ) : !events ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : mine.length === 0 ? (
        <Empty art="agent-thinking" title="Nothing on its record yet" />
      ) : (
        <ul className="divide-y divide-line">
          {mine.slice(0, 30).map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-3">
              <span className={cx("h-2 w-2 shrink-0 rounded-full", e.kind === "trade" ? "bg-up" : e.kind === "block" ? "bg-down" : "bg-mute")} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{e.action}</span>
                <span className="block truncate text-[12px] text-mute">
                  {e.t}
                  {e.detail ? ` · ${e.detail}` : ""}
                </span>
              </span>
              {e.amount && <span className="num shrink-0 text-[13px]">{e.amount}</span>}
              {e.signature ? (
                <a href={`https://solscan.io/tx/${e.signature}`} target="_blank" rel="noreferrer" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-chip px-3 text-[12px] font-medium text-ink hover:bg-[#28282d]">
                  Receipt <Icon name="external" size={11} />
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
