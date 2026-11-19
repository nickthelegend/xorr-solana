"use client";
/**
 * Portfolio, laid out as Robinhood and Hyperliquid lay out an account: the total value with its change over the chosen
 * range and the value line (`/portfolio/history`) on the left; cash, agents, unrealized and realized P&L, win/loss
 * and the P&L spread of open positions on the right; then one tabbed account panel with balances
 * (`/wallet/balance`), positions (`/positions`), trade history (`/trade/fills`) and activity (`/activity`).
 * The getting-started checklist sits above the panel until every step is done.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { SolGlyph, useShell } from "@/components/Shell";
import { Button, Change, Empty, Failure, Skeleton, Tabs, Ticker, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { checklistSteps, progress } from "@/lib/checklist";
import { age, compactUsd, pct, price, shortAddress, signedUsd, units, usd } from "@/lib/format";
import { distribution, unrealizedTotal, winLoss } from "@/lib/portfolio";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { VenueLogo, VenueName } from "@/components/VenueLogo";

// The chart library loads with the chart, not with the page.
const ValueChart = dynamic(() => import("@/components/ValueChart").then((m) => m.ValueChart), {
  ssr: false,
  loading: () => <Skeleton className="absolute inset-4" />,
});

type Range = "1D" | "1W" | "1M" | "ALL";
const RANGE_WORDS: Record<Range, string> = { "1D": "Today", "1W": "Past week", "1M": "Past month", ALL: "All time" };
type PanelTab = "balances" | "positions" | "history" | "activity";

function Checklist() {
  const { openDeposit } = useShell();
  const c = useApi("me:checklist", xorr.checklist);
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const agents = useApi("agents", xorr.agents);
  const steps = checklistSteps({
    funded: bal.data ? bal.data.usd > 0 || (bal.data.holdings ?? []).some((h) => h.symbol === "USDC" && h.units > 0) : null,
    trades: c.data?.trades ?? null,
    crews: c.data?.crews ?? null,
    agentsHired: agents.data ? agents.data.filter((a) => a.hired).length : null,
    devices: c.data?.devices ?? null,
  });
  const p = progress(steps);
  if (c.data && p.done === p.total) return null;
  return (
    <section className="rounded-panel bg-panel p-4">
      <div className="flex items-center gap-3">
        <h2 className="text-[13px] font-semibold">Getting started</h2>
        <div className="h-1 max-w-[200px] flex-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-peri transition-[width]" style={{ width: `${(p.done / p.total) * 100}%` }} />
        </div>
        <span className="num text-[12px] text-mute">
          {p.done}/{p.total}
        </span>
      </div>
      {c.error ? <Failure error={c.error} compact className="mt-3" /> : null}
      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((s) => {
          const action = s.done ? null : s.action.href === "#deposit" ? (
            <button type="button" onClick={openDeposit} className="text-[12px] font-semibold text-peri hover:underline">
              {s.action.label}
            </button>
          ) : s.action.href.startsWith("http") ? (
            <a href={s.action.href} target="_blank" rel="noreferrer" className="text-[12px] font-semibold text-peri hover:underline">
              {s.action.label}
            </a>
          ) : (
            <Link href={s.action.href} className="text-[12px] font-semibold text-peri hover:underline">
              {s.action.label}
            </Link>
          );
          return (
            <li key={s.key} className={cx("flex flex-col gap-1 rounded-xl p-3", s.done ? "bg-white/[0.02]" : "bg-raise/60")}>
              <div className="flex items-center gap-2">
                <span className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", s.done ? "border-up/40 bg-up/15 text-up" : "border-line-strong text-faint")}>
                  {s.done && <Icon name="check" size={11} />}
                </span>
                <p className={cx("text-[12px] font-medium", s.done && "text-mute line-through decoration-white/20")}>{s.title}</p>
              </div>
              <p className="line-clamp-2 text-[11px] leading-snug text-faint">{s.detail}</p>
              {action && <div className="mt-auto pt-1">{action}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Stat({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.03] p-3">
      <div className="text-[11px] text-mute">{label}</div>
      <div className="num mt-1 truncate text-[17px] font-semibold">{children}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-faint">{sub}</div>}
    </div>
  );
}

function Table({ head, children, minWidth = 600 }: { head: string[]; children: React.ReactNode; minWidth?: number }) {
  return (
    <table className="w-full text-[12px]" style={{ minWidth }}>
      <thead className="text-left text-mute">
        <tr className="h-9 border-b border-line">
          {head.map((h, i) => (
            <th key={h} className={cx("px-4 font-normal", i === head.length - 1 && "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export default function PortfolioPage() {
  const { address } = useAuth();
  const { openDeposit } = useShell();
  const [range, setRange] = useState<Range>("1W");
  // The status bar's Activity link lands on /portfolio#activity, so that hash opens the Activity tab.
  const [tab, setTab] = useState<PanelTab>(() => (typeof window !== "undefined" && window.location.hash === "#activity" ? "activity" : "balances"));
  const history = useApi(`portfolio:history:${range}`, () => xorr.history(range), { refreshMs: 120_000 });
  const positions = useApi("positions", xorr.positions, { refreshMs: 30_000 });
  const realised = useApi("pnl:realised", xorr.realised);
  const fills = useApi("fills", xorr.fills, { refreshMs: 30_000 });
  const activity = useApi("activity", xorr.activity, { refreshMs: 30_000 });
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const unreal = positions.data ? unrealizedTotal(positions.data) : null;
  const wl = winLoss(realised.data);
  const dist = positions.data ? distribution(positions.data) : null;
  const maxCount = Math.max(1, ...(dist ?? []).map((d) => d.count));
  const totalPnl = unreal != null && realised.data ? unreal + realised.data.total : null;

  const pts = history.data?.points ?? [];
  const first = pts[0]?.totalUsd;
  const last = pts.at(-1)?.totalUsd;
  const change = first != null && last != null ? last - first : null;
  const changePct = change != null && first ? (change / first) * 100 : null;
  const flat = pts.length > 1 && pts.every((p) => p.totalUsd === 0);

  const counts: Record<PanelTab, number | undefined> = {
    balances: bal.data?.holdings?.filter((h) => h.units > 0).length,
    positions: positions.data?.length,
    history: fills.data?.fills.length,
    activity: activity.data?.length,
  };
  const tabLabel = (t: PanelTab, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {counts[t] ? <span className="num rounded-full bg-white/[0.07] px-1.5 text-[11px] text-ink-2">{counts[t]}</span> : null}
    </span>
  );

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-3 px-3 py-4 lg:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <img src="/art/scenes/portfolio.png" alt="" width={40} height={40} className="float pop-in h-10 w-10 object-contain" />
        <h1 className="text-[20px] font-semibold tracking-tight">Portfolio</h1>
        <span className="num rounded-full bg-raise px-2 py-0.5 text-[11px] text-mute" title={address ?? undefined}>
          {shortAddress(address)}
        </span>
        <div className="ml-auto flex gap-2">
          <Button icon="wallet" onClick={openDeposit}>
            Deposit
          </Button>
          <Link href="/" className="inline-flex h-8 items-center rounded-full border border-line-strong px-3 text-[13px] text-ink-2 hover:bg-white/5 hover:text-ink">
            Trade
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {/* Value and its line, Robinhood's account hero. */}
        <section className="rise-in flex min-h-[360px] flex-col overflow-hidden rounded-panel bg-panel">
          <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
            <div>
              <div className="text-[12px] text-mute">Total value</div>
              {bal.error && !bal.data ? (
                <Failure error={bal.error} compact className="mt-2" onRetry={bal.reload} />
              ) : !bal.data ? (
                <Skeleton className="mt-2 h-10 w-44" />
              ) : (
                <Ticker value={bal.data.usd} format={usd} className="mt-1 text-[38px] font-semibold leading-none tracking-[-0.03em]" />
              )}
              <div className="mt-2 text-[13px]">
                {change == null ? (
                  <span className="text-faint">{history.data ? "No change recorded" : " "}</span>
                ) : (
                  <Change value={change}>
                    {signedUsd(change)} {changePct != null ? `(${pct(changePct)})` : ""}
                  </Change>
                )}{" "}
                <span className="text-mute">{RANGE_WORDS[range]}</span>
              </div>
            </div>
            <Tabs
              kind="pill"
              value={range}
              onChange={setRange}
              items={[
                { value: "1D", label: "1D" },
                { value: "1W", label: "1W" },
                { value: "1M", label: "1M" },
                { value: "ALL", label: "All" },
              ]}
            />
          </div>
          <div className="relative mt-2 min-h-[240px] flex-1">
            {history.error && !history.data ? (
              <Failure error={history.error} onRetry={history.reload} />
            ) : !history.data ? (
              <Skeleton className="absolute inset-4" />
            ) : pts.length < 2 || flat ? (
              <Empty
                art="portfolio"
                title={flat ? "Nothing to chart yet" : "No value history yet"}
                detail={
                  flat
                    ? "Your balance is $0 here. The line starts with your first deposit."
                    : "Your line starts after the next balance snapshot."
                }
                action={{ label: "Deposit", onClick: openDeposit }}
                className="py-6"
              />
            ) : (
              <div key={range} className="draw-in absolute inset-0">
                <ValueChart points={pts} className="absolute inset-0" />
              </div>
            )}
          </div>
          {history.data?.everyMinutes && !flat && pts.length > 1 ? (
            <p className="px-4 pb-2 text-[11px] text-faint">Snapshot every {history.data.everyMinutes} min and at each fill</p>
          ) : null}
        </section>

        {/* The account's figures, Hyperliquid's summary column. */}
        <section className="rise-in flex flex-col gap-3 rounded-panel bg-panel p-4 [--i:2]">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Cash" sub="Tradeable in your wallet">
              {bal.data?.cashUsd != null ? usd(bal.data.cashUsd) : "—"}
            </Stat>
            <Stat label="With agents" sub="Inside the limits you signed">
              {bal.data?.agentsUsd != null ? usd(bal.data.agentsUsd) : "—"}
            </Stat>
            <Stat label="Unrealized P&L">
              <Change value={unreal}>
                <Ticker value={unreal} format={signedUsd} />
              </Change>
            </Stat>
            <Stat label="Realized P&L">
              <Change value={realised.data?.total ?? null}>{realised.data ? signedUsd(realised.data.total) : "—"}</Change>
            </Stat>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5">
            <div>
              <div className="text-[11px] text-mute">Total P&L</div>
              <div className="num text-[15px] font-semibold">
                <Change value={totalPnl}>{totalPnl == null ? "—" : signedUsd(totalPnl)}</Change>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-mute">Win / Loss</div>
              <div className="num text-[15px] font-semibold">
                <span className="text-up">{wl?.wins ?? "—"}</span> <span className="text-faint">/</span> <span className="text-down">{wl?.losses ?? "—"}</span>
              </div>
            </div>
          </div>
          <div>
            <div className="mb-2 text-[11px] text-mute">Positions by return</div>
            <div className="space-y-2">
              {(dist ?? []).map((d) => (
                <div key={d.key} className="flex items-center gap-3 text-[12px]">
                  <span className="w-24 shrink-0 text-ink-2">{d.label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                    <span className={cx("block h-full rounded-full", d.tone === "up" ? "bg-up/70" : "bg-down/70")} style={{ width: `${(d.count / maxCount) * 100}%` }} />
                  </span>
                  <span className="num w-6 text-right text-mute">{d.count}</span>
                </div>
              ))}
              {!dist && !positions.error && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-3" />)}
              {positions.error ? <Failure error={positions.error} compact /> : null}
            </div>
          </div>
        </section>
      </div>

      <Checklist />

      {/* One account panel, Hyperliquid's tabs. */}
      <section id="activity" className="rise-in min-h-[320px] overflow-hidden rounded-panel bg-panel [--i:4]">
        <div className="scroll overflow-x-auto border-b border-line px-1">
          <Tabs
            kind="underline"
            value={tab}
            onChange={setTab}
            items={[
              { value: "balances", label: tabLabel("balances", "Balances") },
              { value: "positions", label: tabLabel("positions", "Positions") },
              { value: "history", label: tabLabel("history", "Trade history") },
              { value: "activity", label: tabLabel("activity", "Activity") },
            ]}
          />
        </div>
        <div className="scroll overflow-x-auto">
          {tab === "balances" &&
            (bal.error && !bal.data ? (
              <Failure error={bal.error} onRetry={bal.reload} />
            ) : !bal.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
              </div>
            ) : (
              <Table head={["Asset", "Balance", "Value", ""]} minWidth={420}>
                {(bal.data.holdings ?? []).map((h) => (
                  <tr key={h.symbol} className="h-12 border-b border-line last:border-0 hover:bg-hover">
                    <td className="px-4">
                      <span className="inline-flex items-center gap-2 font-medium">
                        {h.symbol === "SOL" ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black ring-1 ring-line-strong">
                            <SolGlyph size={12} />
                          </span>
                        ) : (
                          <VenueLogo venue={h.symbol === "USDC" ? "circle" : h.symbol} size={24} round />
                        )}
                        {h.symbol}
                      </span>
                    </td>
                    <td className="num px-4">{units(h.units, h.symbol === "SOL" ? 4 : 2)}</td>
                    <td className="num px-4">{usd(h.usd)}</td>
                    <td className="px-4 text-right">
                      <button type="button" onClick={openDeposit} className="text-[12px] font-medium text-peri hover:underline">
                        Deposit
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            ))}
          {tab === "positions" &&
            (positions.error && !positions.data ? (
              <Failure error={positions.error} onRetry={positions.reload} />
            ) : !positions.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
              </div>
            ) : positions.data.length === 0 ? (
              <Empty art="empty-positions" title="No open positions" detail="What you hold shows here, with live P&L." action={{ label: "Find a market", href: "/" }} />
            ) : (
              <Table head={["Market", "Size", "Entry", "Mark", "Value", "P&L"]}>
                {positions.data.map((p) => (
                  <tr key={p.id} className="h-12 border-b border-line hover:bg-hover">
                    <td className="px-4 font-medium">
                      {p.symbol}{" "}
                      {p.leverage > 1 && (
                        <span className={cx("ml-1 rounded px-1 text-[11px]", p.side === "long" ? "bg-up/10 text-up" : "bg-down/10 text-down")}>
                          {p.leverage}× {p.side}
                        </span>
                      )}
                    </td>
                    <td className="num px-4">{units(p.units)}</td>
                    <td className="num px-4">{price(p.entry)}</td>
                    <td className="num px-4">{p.feed === "live" ? price(p.mark) : "—"}</td>
                    <td className="num px-4">{compactUsd(p.notional)}</td>
                    <td className="px-4 text-right">
                      <Change value={p.feed === "live" ? p.unrealised : null}>{p.feed === "live" ? `${signedUsd(p.unrealised)} (${pct(p.unrealisedPct)})` : "No live mark"}</Change>
                    </td>
                  </tr>
                ))}
              </Table>
            ))}
          {tab === "history" &&
            (fills.error && !fills.data ? (
              <Failure error={fills.error} onRetry={fills.reload} />
            ) : !fills.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-8" />
              </div>
            ) : fills.data.fills.length === 0 ? (
              <Empty art="empty-positions" title="No trades yet" detail="Every trade shows here with its receipt." action={{ label: "Make your first trade", href: "/" }} />
            ) : (
              <Table head={["Market", "Side", "Amount", "Venue", "Age", "Receipt"]}>
                {fills.data.fills.map((f) => (
                  <tr key={f.signature} className="h-11 border-b border-line hover:bg-hover">
                    <td className="px-4 font-medium">{f.kind === "memes" ? shortAddress(f.market) : f.market}</td>
                    <td className={cx("px-4 capitalize", ["buy", "long", "yes"].includes(f.side) ? "text-up" : "text-down")}>{f.side}</td>
                    <td className="num px-4">
                      {f.amount} {f.amountUnit}
                    </td>
                    <td className="px-4 text-ink-2">
                      <VenueName venue={f.venue} name={f.venue} />
                    </td>
                    <td className="num px-4 text-mute">{age(f.landedAt)}</td>
                    <td className="px-4 text-right">
                      <a href={f.solscan} target="_blank" rel="noreferrer" className="num inline-flex items-center gap-1 text-mute hover:text-ink">
                        {shortAddress(f.signature)} <Icon name="external" size={11} />
                      </a>
                    </td>
                  </tr>
                ))}
              </Table>
            ))}
          {tab === "activity" &&
            (activity.error && !activity.data ? (
              <Failure error={activity.error} onRetry={activity.reload} />
            ) : !activity.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-8" />
              </div>
            ) : activity.data.length === 0 ? (
              <Empty art="empty-inbox" title="No activity yet" detail="Trades and agent moves show here." />
            ) : (
              <ul>
                {activity.data.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-hover">
                    <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", a.kind === "trade" ? "bg-peri" : a.kind === "block" ? "bg-down" : a.kind === "yield" ? "bg-up" : "bg-warn")} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium">{a.action}</p>
                      <p className="text-[12px] leading-snug text-mute">{a.detail}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {a.amount && <div className="num text-[12px]">{a.amount}</div>}
                      <div className="num text-[11px] text-faint">{a.at ? `${age(a.at)} ago` : a.t}</div>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </section>
    </div>
  );
}
