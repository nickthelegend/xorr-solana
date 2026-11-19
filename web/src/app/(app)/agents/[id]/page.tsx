"use client";
/**
 * One agent: its record now (`/agents/leaderboard`, computed from this wallet's real fills) and over time
 * (`/agents/history/:agent`, the record the server keeps every 15 minutes, plus the USDC in the agent's own wallet when
 * it has one). The series starts when the server first recorded the agent; nothing before that is drawn.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import dynamic from "next/dynamic";
import { AgentConversation } from "@/components/ChatHub";
import { Button, Change, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { age, duration, signedUsd, usd } from "@/lib/format";
import { prime, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { THEME } from "@/lib/theme";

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
        detail="It may have been let go, or the link is mistyped."
        action={{ label: "Back to the arena", href: "/agents" }}
      />
    );

  const c1 = agent?.c1 ?? row?.c1 ?? THEME.accent;
  const c2 = agent?.c2 ?? row?.c2 ?? "#1b44ce";

  return (
    <div className="mx-auto grid w-full max-w-[1480px] grid-cols-1 gap-3 px-3 py-4 lg:px-5 xl:grid-cols-[minmax(0,1fr)_400px]">
    <div className="min-w-0 space-y-2">
      <Link href="/agents" className="mb-1 inline-flex h-8 items-center gap-1 text-[12px] text-mute hover:text-ink">
        <Icon name="chevronLeft" size={12} /> Arena
      </Link>
      <section className="flex flex-wrap items-center gap-4 rounded-panel bg-panel p-4">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[16px] font-semibold text-white"
          style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
          aria-hidden
        >
          {name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[18px] font-semibold">{board.loading && !row && !agent ? <Skeleton className="h-5 w-40" /> : name}</h1>
            {agent && (agent.hired ? <span className="rounded bg-up/15 px-1.5 text-[11px] font-medium text-up">Hired</span> : <span className="rounded bg-white/[0.06] px-1.5 text-[11px] text-mute">Not hired</span>)}
            {agent?.custom && <span className="rounded bg-lavender/15 px-1.5 text-[11px] text-lavender">Yours</span>}
          </div>
          <p className="mt-0.5 text-[12px] text-mute">{agent?.role ?? row?.role ?? ""}</p>
        </div>
        <div className="flex gap-2">
          <a href="#ask" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-chip px-3 text-[13px] font-semibold text-ink hover:bg-[#26272a] xl:hidden">
            <Icon name="chat" size={14} /> Ask {name.split(" ")[0]}
          </a>
          {agent && (
            <Button kind={agent.hired ? "outline" : "primary"} disabled={busy} onClick={() => void toggleHire()}>
              {busy ? "Saving…" : agent.hired ? "Let go" : "Hire"}
            </Button>
          )}
        </div>
        {problem && <Failure error={new Error(problem)} compact className="w-full" />}
        {agent && !agent.hired && (
          <div className="pop-in flex w-full items-center gap-3 rounded-xl bg-white/[0.03] p-3">
            <img src="/art/scenes/agent-paused.png" alt="" width={48} height={48} className="float h-12 w-12 shrink-0 object-contain" />
            <p className="text-[12px] text-mute">Not hired. It can talk, but it cannot trade.</p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: "30-day P&L", value: row ? <Change value={row.pnl30d}>{row.trades ? signedUsd(row.pnl30d) : "$0.00"}</Change> : "—", sub: row?.trades ? "from this wallet's fills" : "no trades yet" },
          { label: "Trades", value: row ? String(row.trades) : "—", sub: "last 30 days" },
          { label: "Win rate", value: row?.trades ? `${row.win}%` : "—", sub: row?.trades ? `${Math.round((row.win / 100) * row.trades)} of ${row.trades} in profit` : "no trades yet" },
          {
            label: "Agent wallet",
            value: last?.walletUsdc != null ? usd(last.walletUsdc) : "—",
            sub: last?.walletUsdc != null ? `USDC, read ${age(last.at)} ago` : agent?.hired ? "not funded, or not readable" : "hire to give it a wallet",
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
              detail={
                series === "wallet"
                  ? "Shows once the agent is hired and has a wallet."
                  : `Recorded every ${duration(hist.data.everyMs)}. The chart starts at two points.`
              }
              action={range !== "ALL" && points.length < 2 ? { label: "Show all time", onClick: () => setRange("ALL") } : undefined}
            />
          ) : (
            <ValueChart points={chartPoints} className="absolute inset-0" />
          )}
        </div>
        <p className={cx("border-t border-line px-3 py-2 text-[11px] text-faint")}>
          {points.length} recorded point{points.length === 1 ? "" : "s"}
          {first ? `, the first ${age(first.at)} ago` : ""}. Each is the 30-day record the leaderboard computes from this wallet&apos;s
          fills at that moment; nothing is back-filled.
        </p>
      </section>
    </div>
    {/* The agent is chat-driven: its conversation sits beside its record, with every step it takes shown. */}
    <section id="ask" className="flex h-[560px] min-h-0 flex-col overflow-hidden rounded-panel bg-panel xl:sticky xl:top-[68px] xl:h-[calc(100dvh-52px-34px-32px)]">
      <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5">
        <Icon name="sparkle" size={15} className="text-peri" />
        <h2 className="text-[13px] font-semibold">Ask {name}</h2>
      </header>
      <AgentConversation key={id} agent={id} className="min-h-0 flex-1" />
    </section>
    </div>
  );
}
