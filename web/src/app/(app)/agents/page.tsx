"use client";
/**
 * Agents, in the arena layout. Arena: a podium of the top three by 30-day P&L from `/agents/leaderboard` (computed by
 * the server from this wallet's real fills; an agent with no trades says so), a stat strip, the leaderboard, and the
 * latest agent runs (`/runs`). Fleet: the roster (`/agents`) with hire and let go (`POST /agents`, `DELETE /agents/:id`).
 * Positions and Runs: the wallet's open positions and every strategy run. The agent chat is the Chat hub drawer.
 */
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { AgentConversation } from "@/components/ChatHub";
import { useShell } from "@/components/Shell";
import { Button, Change, Empty, Failure, Skeleton, Sparkline, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { age, price, shortAddress, signedUsd, units, usd } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/types";
import { prime, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { THEME } from "@/lib/theme";

type Tab = "arena" | "fleet" | "positions" | "runs";
const NAV: { value: Tab; label: string; icon: IconName }[] = [
  { value: "arena", label: "Arena", icon: "trophy" },
  { value: "fleet", label: "Fleet", icon: "robot" },
  { value: "positions", label: "Positions", icon: "layers" },
  { value: "runs", label: "Runs", icon: "history" },
];

const MEDAL = {
  1: { a: "#f5d27a", b: "#b8862b", ink: "#3a2a06" },
  2: { a: "#e9edf2", b: "#9aa3ad", ink: "#2a2f35" },
  3: { a: "#e7a77a", b: "#9c5a2f", ink: "#341a08" },
} as const;

/** Our own medal: a rounded octagon with a ring and the place, drawn flat in SVG. */
function Medal({ place, size = 72 }: { place: 1 | 2 | 3; size?: number }) {
  const m = MEDAL[place];
  const id = `medal${place}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-label={`Place ${place}`} role="img">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.a} />
          <stop offset="1" stopColor={m.b} />
        </linearGradient>
      </defs>
      <path d="M30 6h40l24 24v40L70 94H30L6 70V30Z" fill={`url(#${id})`} />
      <path d="M33 14h34l19 19v34L67 86H33L14 67V33Z" fill="none" stroke={m.ink} strokeOpacity="0.28" strokeWidth="2" />
      <text x="50" y="62" textAnchor="middle" fontSize="36" fontWeight="700" fill={m.ink} fontFamily="var(--font-inter)">
        {place}
      </text>
    </svg>
  );
}

function AgentFace({ a, size = 28 }: { a: Pick<LeaderboardRow, "name" | "c1" | "c2">; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${a.c1}, ${a.c2})` }}>
      {a.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
    </span>
  );
}

function WinRing({ win, trades }: { win: number; trades: number }) {
  const r = 8;
  const c = 2 * Math.PI * r;
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-label={trades ? `${win}% win rate` : "No trades"}>
      <circle cx="11" cy="11" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
      {trades > 0 && <circle cx="11" cy="11" r={r} fill="none" stroke={THEME.up} strokeWidth="3" strokeDasharray={`${(win / 100) * c} ${c}`} transform="rotate(-90 11 11)" strokeLinecap="round" />}
    </svg>
  );
}

function Arena() {
  const board = useApi("agents:leaderboard", xorr.leaderboard, { refreshMs: 60_000 });
  const runs = useApi("runs", () => xorr.runs(50), { refreshMs: 30_000 });
  const sparks = useApi("agents:sparks", xorr.agentSparks, { refreshMs: 300_000 });
  const { openChat } = useShell();
  const rows = [...(board.data ?? [])].sort((a, b) => b.pnl30d - a.pnl30d || b.trades - a.trades);
  const top = rows.slice(0, 3);
  const totalTrades = rows.reduce((a, r) => a + r.trades, 0);
  const traded = rows.filter((r) => r.trades > 0);
  const wins = traded.reduce((a, r) => a + Math.round((r.win / 100) * r.trades), 0);
  const best = rows[0];

  if (board.error && !board.data) return <Failure error={board.error} onRetry={board.reload} />;
  const podium = [top[1], top[0], top[2]];

  return (
    <div className="space-y-px">
      <section className="relative overflow-hidden rounded-panel bg-panel px-4 pb-0 pt-6">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-56 w-[520px] -translate-x-1/2 rounded-full bg-blue/15 blur-3xl" />
        {board.data && totalTrades === 0 && (
          <p className="relative mb-4 text-center text-[12px] text-mute">
            No agent has traded on this wallet yet. The podium ranks real fills, so for now every agent stands at zero.
          </p>
        )}
        <div className="relative mx-auto grid max-w-[720px] grid-cols-3 items-end gap-3">
          {!board.data
            ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)
            : podium.map((a, i) => {
                const place = (i === 1 ? 1 : i === 0 ? 2 : 3) as 1 | 2 | 3;
                if (!a) return <div key={place} />;
                return (
                  <div key={a.id} className="flex flex-col items-center text-center">
                    <Medal place={place} size={place === 1 ? 84 : 68} />
                    <p className="mt-2 text-[13px] font-semibold">{a.name}</p>
                    <p className="line-clamp-1 text-[11px] text-mute">{a.role}</p>
                    <div
                      className={cx("mt-3 w-full rounded-t-[10px] border border-b-0 border-line-strong bg-gradient-to-b from-white/[0.07] to-transparent px-2 py-3", place === 1 ? "h-[120px]" : "h-[90px]")}
                    >
                      <Change value={a.pnl30d} className="text-[20px] font-semibold">
                        {signedUsd(a.pnl30d)}
                      </Change>
                      <p className="mt-1 text-[11px] text-mute">{a.trades ? `${a.win}% wins · ${a.trades} trades` : a.metric}</p>
                    </div>
                  </div>
                );
              })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 min-[1700px]:grid-cols-4">
        {[
          { icon: "robot" as IconName, label: "Agents on the board", sub: "the four plus any you made that traded", value: board.data ? String(rows.length) : "—" },
          { icon: "candles" as IconName, label: "Trades", sub: "by every agent on this wallet", value: board.data ? String(totalTrades) : "—" },
          { icon: "target" as IconName, label: "Win rate", sub: traded.length ? `${wins} won · ${totalTrades - wins} lost` : "no trades yet", value: totalTrades ? `${Math.round((wins / totalTrades) * 100)}%` : "—" },
          { icon: "trophy" as IconName, label: "Top 30-day P&L", sub: best?.name ?? "—", value: best && best.trades ? signedUsd(best.pnl30d) : "—" },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3 overflow-hidden rounded-panel bg-panel p-3.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-white/[0.05] text-mute">
              <Icon name={s.icon} size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium">{s.label}</p>
              <p className="truncate text-[11px] text-mute">{s.sub}</p>
            </div>
            <span className="num text-[20px] font-semibold">{s.value}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-1 min-[1700px]:grid-cols-[minmax(0,1fr)_300px]">
        <section className="overflow-hidden rounded-panel bg-panel">
          <header className="flex h-10 items-center gap-2 border-b border-line px-3 text-[13px] font-semibold">
            <Icon name="trophy" size={14} className="text-mute" /> Leaderboard
          </header>
          <div className="scroll overflow-x-auto">
            <table className="w-full min-w-[720px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-8 border-b border-line">
                  <th className="w-10 px-3 font-normal">#</th>
                  <th className="px-3 font-normal">Agent</th>
                  <th className="px-3 font-normal">Strategy</th>
                  <th className="px-3 font-normal" title="30-day P&L as recorded every 15 minutes over the last week">7d</th>
                  <th className="px-3 font-normal">Trades</th>
                  <th className="px-3 font-normal">Win</th>
                  <th className="px-3 text-right font-normal">30d P&amp;L</th>
                  <th className="px-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map((a, i) => (
                  <tr key={a.id} className={cx("h-11 border-b border-line hover:bg-hover", i < 3 && "border-l-2", i === 0 && "border-l-[#f5d27a]", i === 1 && "border-l-[#9aa3ad]", i === 2 && "border-l-[#c27a4a]")}>
                    <td className="num px-3 text-mute">{i + 1}</td>
                    <td className="px-3">
                      <Link href={`/agents/${encodeURIComponent(a.id)}`} className="flex items-center gap-2 whitespace-nowrap font-semibold hover:underline">
                        <AgentFace a={a} size={22} /> {a.name}
                      </Link>
                    </td>
                    <td className="max-w-[260px] truncate px-3 text-ink-2" title={a.role}>{a.role}</td>
                    <td className="px-3">
                      {sparks.error && !sparks.data ? (
                        <span className="text-[11px] text-faint">—</span>
                      ) : !sparks.data ? (
                        <Skeleton className="h-5 w-20" />
                      ) : (
                        <Sparkline
                          points={sparks.data.agents[a.id]?.pnlUsd}
                          width={84}
                          height={24}
                          empty={<span title="Not recorded yet: the server records each agent every 15 minutes">—</span>}
                          title={`${a.name}: 30-day P&L, recorded every 15 minutes`}
                        />
                      )}
                    </td>
                    <td className="num px-3">{a.trades}</td>
                    <td className="px-3">
                      <span className="flex items-center gap-1.5">
                        <WinRing win={a.win} trades={a.trades} />
                        <span className="num">{a.trades ? `${a.win}%` : "—"}</span>
                      </span>
                    </td>
                    <td className="px-3 text-right">
                      <Change value={a.pnl30d}>{a.trades ? signedUsd(a.pnl30d) : <span className="whitespace-nowrap text-faint" title="No trades yet">—</span>}</Change>
                    </td>
                    <td className="px-3 text-right">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/agents/${encodeURIComponent(a.id)}`} className="text-[11px] text-ink-2 hover:text-ink hover:underline">
                          History
                        </Link>
                        <button type="button" onClick={() => openChat(undefined, a.id)} className="text-[11px] text-peri hover:underline">
                          Ask
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {board.data && rows.length === 0 && <Empty icon="robot" art="new-agent" title="No agents on this wallet yet" />}
          </div>
        </section>
        <section className="overflow-hidden rounded-panel bg-panel">
          <header className="flex h-10 items-center gap-2 border-b border-line px-3 text-[13px] font-semibold">
            <Icon name="pulse" size={14} className="text-mute" /> Recent agent runs
          </header>
          {runs.error && !runs.data ? (
            <Failure error={runs.error} compact className="m-3" />
          ) : !runs.data ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : runs.data.length === 0 ? (
            <Empty icon="history" art="strategy-market" title="No runs yet" detail="Hire an agent and its runs appear here as they happen." />
          ) : (
            <ul className="scroll max-h-[420px] overflow-y-auto">
              {runs.data.slice(0, 30).map((r) => (
                <li key={r.id} className="border-b border-line px-3 py-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold">{r.label || r.symbol}</span>
                    <span className={cx("num", r.status === "filled" ? (r.side === "sell" ? "text-down" : "text-up") : r.status === "failed" || r.status === "blocked" ? "text-down" : "text-mute")}>{r.usd != null ? usd(r.usd) : r.status}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-mute">
                    <span className="capitalize">
                      {r.status} {r.symbol}
                    </span>
                    <span className="num">{age(r.at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Fleet() {
  const roster = useApi("agents", xorr.agents);
  const { openChat } = useShell();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  async function toggle(id: string, personaId: string, hired: boolean) {
    setBusy(id);
    setProblem(null);
    try {
      if (hired) await xorr.fire(id);
      else await xorr.hire(personaId);
      prime("agents", await xorr.agents());
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(null);
    }
  }
  if (roster.error && !roster.data) return <Failure error={roster.error} onRetry={roster.reload} />;
  return (
    <div className="space-y-3">
      {problem && <Failure error={new Error(problem)} compact />}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {!roster.data
          ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-none" />)
          : roster.data.map((a) => (
              <div key={a.id} className="flex flex-col overflow-hidden rounded-panel bg-panel p-4">
                <div className="flex items-start gap-3">
                  <AgentFace a={a} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-[14px] font-semibold">{a.name}</p>
                      {a.hired ? <span className="rounded bg-up/15 px-1.5 text-[11px] font-medium text-up">Hired</span> : <span className="rounded bg-white/[0.06] px-1.5 text-[11px] text-mute">Not hired</span>}
                      {a.custom && <span className="rounded bg-lavender/15 px-1.5 text-[11px] text-lavender">Yours</span>}
                    </div>
                    <p className="mt-0.5 text-[12px] text-mute">{a.role}</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                  <div>
                    <div className="text-[11px] text-mute">30d P&amp;L</div>
                    <Change value={a.pnl30d}>{a.trades ? signedUsd(a.pnl30d) : "—"}</Change>
                  </div>
                  <div>
                    <div className="text-[11px] text-mute">Trades</div>
                    <div className="num">{a.trades}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-mute">Record</div>
                    <div>{a.metric}</div>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" kind={a.hired ? "outline" : "primary"} disabled={busy === a.id} onClick={() => void toggle(a.id, a.personaId ?? a.id, !!a.hired)}>
                    {busy === a.id ? "Saving…" : a.hired ? "Let go" : "Hire"}
                  </Button>
                  <Button size="sm" kind="ghost" icon="chat" onClick={() => openChat(undefined, a.personaId ?? a.id)}>
                    Chat
                  </Button>
                </div>
              </div>
            ))}
      </div>
      <p className="text-[11px] leading-relaxed text-faint">
        Hiring records the agent on your wallet. It trades only inside the spending limits you sign in the XORR app; until
        then it can propose, not spend.
      </p>
    </div>
  );
}

function Positions() {
  const p = useApi("positions", xorr.positions, { refreshMs: 30_000 });
  if (p.error && !p.data) return <Failure error={p.error} onRetry={p.reload} />;
  if (!p.data) return <Skeleton className="h-24" />;
  if (p.data.length === 0) return <Empty icon="layers" art="empty-positions" title="No open positions" detail="Positions your agents or you open on this wallet appear here." action={{ label: "Find a market", href: "/" }} />;
  return (
    <div className="scroll overflow-x-auto rounded-panel bg-panel">
      <table className="w-full min-w-[560px] text-[12px]">
        <thead className="text-left text-mute">
          <tr className="h-9 border-b border-line">
            <th className="px-3 font-normal">Market</th>
            <th className="px-3 font-normal">Side</th>
            <th className="px-3 font-normal">Units</th>
            <th className="px-3 font-normal">Entry</th>
            <th className="px-3 font-normal">Mark</th>
            <th className="px-3 text-right font-normal">Unrealized</th>
          </tr>
        </thead>
        <tbody>
          {p.data.map((x) => (
            <tr key={x.id} className="h-10 border-b border-line">
              <td className="px-3 font-medium">
                <Link href={`/m/stocks/${encodeURIComponent(x.symbol)}`} className="hover:underline">
                  {x.symbol}
                </Link>
              </td>
              <td className="px-3 capitalize">{x.side}</td>
              <td className="num px-3">{units(x.units)}</td>
              <td className="num px-3">{price(x.entry)}</td>
              <td className="num px-3">{x.feed === "live" ? price(x.mark) : "—"}</td>
              <td className="px-3 text-right">
                <Change value={x.feed === "live" ? x.unrealised : null}>{x.feed === "live" ? signedUsd(x.unrealised) : "No live mark"}</Change>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Runs() {
  const r = useApi("runs:200", () => xorr.runs(200), { refreshMs: 30_000 });
  if (r.error && !r.data) return <Failure error={r.error} onRetry={r.reload} />;
  if (!r.data) return <Skeleton className="h-24" />;
  if (r.data.length === 0) return <Empty icon="history" art="strategy-market" title="No runs yet" detail="Every strategy run, filled, skipped or refused, is recorded here." />;
  return (
    <div className="scroll overflow-x-auto rounded-panel bg-panel">
      <table className="w-full min-w-[720px] text-[12px]">
        <thead className="text-left text-mute">
          <tr className="h-9 border-b border-line">
            <th className="px-3 font-normal">When</th>
            <th className="px-3 font-normal">Strategy</th>
            <th className="px-3 font-normal">Market</th>
            <th className="px-3 font-normal">Status</th>
            <th className="px-3 font-normal">Amount</th>
            <th className="px-3 font-normal">Venue</th>
            <th className="px-3 text-right font-normal">Tx or reason</th>
          </tr>
        </thead>
        <tbody>
          {r.data.map((x) => (
            <tr key={x.id} className="h-10 border-b border-line">
              <td className="num px-3 text-mute">{age(x.at)}</td>
              <td className="px-3">{x.label}</td>
              <td className="px-3 font-medium">{x.symbol}</td>
              <td className={cx("px-3 capitalize", x.status === "filled" ? "text-up" : x.status === "failed" || x.status === "blocked" ? "text-down" : "text-mute")}>{x.status}</td>
              <td className="num px-3">{x.usd != null ? usd(x.usd) : "—"}</td>
              <td className="px-3 text-ink-2">{x.venue ?? "—"}</td>
              <td className="max-w-[260px] truncate px-3 text-right text-mute">
                {x.signature ? (
                  <a href={`https://solscan.io/tx/${x.signature}`} target="_blank" rel="noreferrer" className="num hover:text-ink">
                    {shortAddress(x.signature)}
                  </a>
                ) : (
                  x.error ?? "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgentsInner() {
  const search = useSearchParams();
  const router = useRouter();
  const tab = (NAV.some((n) => n.value === search.get("tab")) ? search.get("tab") : "arena") as Tab;
  return (
    <div className="grid min-h-[calc(100dvh-52px-34px)] grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_400px]">
      <aside className="flex flex-col border-b border-line p-2 lg:border-b-0 lg:border-r">
        <div className="mb-2 hidden items-center gap-2 px-2 py-2 lg:flex">
          <Icon name="sparkle" size={16} className="text-peri" />
          <div>
            <p className="text-[14px] font-semibold leading-tight">Arena</p>
            <p className="text-[11px] text-mute">XORR agents</p>
          </div>
        </div>
        <nav className="scroll flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible" aria-label="Agents">
          {NAV.map((n) => (
            <button
              key={n.value}
              type="button"
              onClick={() => router.replace(n.value === "arena" ? "/agents" : `/agents?tab=${n.value}`)}
              className={cx("flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-[13px]", tab === n.value ? "bg-white/[0.07] text-ink" : "text-mute hover:text-ink")}
            >
              <Icon name={n.icon} size={14} /> {n.label}
            </button>
          ))}
        </nav>
        <p className="mt-auto hidden px-2.5 py-2 text-[11px] leading-relaxed text-faint lg:block">
          Agents trade only inside the spending limits you sign. Every step they take is shown.
        </p>
      </aside>
      <div className="min-w-0 p-3 lg:p-4">
        {/* Trade with AI starts with a conversation: inline here below 1280px, a column beside the arena above it. */}
        <section className="mb-3 overflow-hidden rounded-panel bg-panel xl:hidden">
          <header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Icon name="sparkle" size={15} className="text-peri" />
            <h1 className="text-[14px] font-semibold">Trade with AI</h1>
            <span className="hidden text-[12px] text-mute sm:inline">Ask an agent; it reads the live tape and shows its steps.</span>
          </header>
          <AgentConversation className="h-[440px]" />
        </section>
        {tab === "arena" && <Arena />}
        {tab === "fleet" && <Fleet />}
        {tab === "positions" && <Positions />}
        {tab === "runs" && <Runs />}
      </div>
      <aside className="hidden min-h-0 border-l border-line xl:flex xl:flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-3">
          <Icon name="sparkle" size={15} className="text-peri" />
          <h1 className="text-[14px] font-semibold">Trade with AI</h1>
          <span className="text-[11px] text-mute">reads the live tape, shows each step</span>
        </header>
        <AgentConversation className="sticky top-[52px] h-[calc(100dvh-52px-34px-49px)]" />
      </aside>
    </div>
  );
}

export default function AgentsPage() {
  return (
    <Suspense>
      <AgentsInner />
    </Suspense>
  );
}
