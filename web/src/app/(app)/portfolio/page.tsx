"use client";
/**
 * Portfolio. XORR's own balance hero and getting-started checklist on top; below it the terminal portfolio layout:
 * value over time (`/portfolio/history`), value / unrealized / realized / balance tiles, the P&L distribution of open
 * positions, active positions and trade history (`/positions`, `/trade/fills`), and activity (`/activity`).
 */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useShell } from "@/components/Shell";
import { Button, Change, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { ValueChart } from "@/components/ValueChart";
import { useAuth } from "@/lib/auth";
import { checklistSteps, progress } from "@/lib/checklist";
import { age, compactUsd, pct, price, shortAddress, signedUsd, units, usd } from "@/lib/format";
import { distribution, unrealizedTotal, winLoss } from "@/lib/portfolio";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { VenueName } from "@/components/VenueLogo";

type Range = "1D" | "1W" | "1M" | "ALL";

function Hero() {
  const { address } = useAuth();
  const { openDeposit } = useShell();
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const sol = bal.data?.holdings?.find((h) => h.symbol === "SOL");
  const usdc = bal.data?.holdings?.find((h) => h.symbol === "USDC");
  return (
    <section className="relative overflow-hidden rounded-[10px] border border-line bg-panel p-5">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-blue/20 blur-3xl" />
      <div className="relative">
        <div className="flex items-center gap-2 text-[12px] text-mute">
          <span>Total balance</span>
          <span className="num rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px]">{shortAddress(address)}</span>
        </div>
        {bal.error && !bal.data ? (
          <Failure error={bal.error} compact className="mt-3" onRetry={bal.reload} />
        ) : !bal.data ? (
          <Skeleton className="mt-2 h-11 w-48" />
        ) : (
          <div className="num mt-1 text-[44px] font-semibold leading-none tracking-[-0.03em]">{usd(bal.data.usd)}</div>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
          <span className="rounded-md bg-white/[0.05] px-2.5 py-1.5">
            <span className="text-mute">Cash </span>
            <span className="num">{bal.data?.cashUsd != null ? usd(bal.data.cashUsd) : "—"}</span>
          </span>
          <span className="rounded-md bg-white/[0.05] px-2.5 py-1.5">
            <span className="text-mute">With agents </span>
            <span className="num">{bal.data?.agentsUsd != null ? usd(bal.data.agentsUsd) : "—"}</span>
          </span>
          <span className="rounded-md bg-white/[0.05] px-2.5 py-1.5">
            <span className="text-mute">SOL </span>
            <span className="num">{sol ? units(sol.units, 4) : "—"}</span>
          </span>
          <span className="rounded-md bg-white/[0.05] px-2.5 py-1.5">
            <span className="text-mute">USDC </span>
            <span className="num">{usdc ? units(usdc.units, 2) : "—"}</span>
          </span>
        </div>
        <div className="mt-4 flex gap-2">
          <Button icon="wallet" onClick={openDeposit}>
            Deposit
          </Button>
          <Link href="/" className="inline-flex h-8 items-center rounded-md border border-line-strong px-3 text-[13px] text-ink-2 hover:bg-white/5 hover:text-ink">
            Trade
          </Link>
        </div>
      </div>
    </section>
  );
}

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
  return (
    <section className="rounded-[10px] border border-line bg-panel p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Getting started</h2>
        <span className="num text-[12px] text-mute">
          {p.done}/{p.total}
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-blue transition-[width]" style={{ width: `${(p.done / p.total) * 100}%` }} />
      </div>
      {c.error ? <Failure error={c.error} compact className="mt-3" /> : null}
      <ul className="mt-3 space-y-1">
        {steps.map((s) => (
          <li key={s.key} className="flex items-center gap-3 rounded-md px-1.5 py-1.5 hover:bg-white/[0.03]">
            <span className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", s.done ? "border-up/40 bg-up/15 text-up" : "border-line-strong text-faint")}>
              {s.done && <Icon name="check" size={11} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cx("text-[12px] font-medium", s.done && "text-mute")}>{s.title}</p>
              <p className="truncate text-[11px] text-faint">{s.detail}</p>
            </div>
            {!s.done &&
              (s.action.href === "#deposit" ? (
                <button type="button" onClick={openDeposit} className="shrink-0 text-[12px] font-medium text-peri hover:underline">
                  {s.action.label}
                </button>
              ) : s.action.href.startsWith("http") ? (
                <a href={s.action.href} target="_blank" rel="noreferrer" className="shrink-0 text-[12px] font-medium text-peri hover:underline">
                  {s.action.label}
                </a>
              ) : (
                <Link href={s.action.href} className="shrink-0 text-[12px] font-medium text-peri hover:underline">
                  {s.action.label}
                </Link>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tile({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-panel bg-panel p-3">
      <div className="text-[11px] text-mute">{label}</div>
      <div className="num mt-1 truncate text-[20px] font-semibold">{children}</div>
      {sub && <div className="mt-0.5 text-[11px] text-mute">{sub}</div>}
    </div>
  );
}

export default function PortfolioPage() {
  const [range, setRange] = useState<Range>("1W");
  const [left, setLeft] = useState<"active" | "history">("active");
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

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-px px-3 py-3 lg:px-5">
      <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Hero />
        <Checklist />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 py-2">
        <h1 className="text-[15px] font-semibold">Spot and perps</h1>
        <Tabs kind="pill" value={range} onChange={setRange} items={[{ value: "1D", label: "1D" }, { value: "1W", label: "7D" }, { value: "1M", label: "30D" }, { value: "ALL", label: "MAX" }]} />
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <div className="flex min-h-[260px] flex-col overflow-hidden rounded-panel bg-panel">
          <div className="flex items-center gap-2 px-4 pt-3 text-[12px] text-mute">
            Realized PNL <span className={cx("num text-[13px] font-semibold", (realised.data?.total ?? 0) >= 0 ? "text-ink" : "text-down")}>{realised.data ? signedUsd(realised.data.total) : "—"}</span>
            {history.data?.everyMinutes && <span className="ml-auto text-[11px] text-faint">Snapshot every {history.data.everyMinutes} min</span>}
          </div>
          <div className="relative min-h-[220px] flex-1">
            {history.error && !history.data ? (
              <Failure error={history.error} onRetry={history.reload} />
            ) : !history.data ? (
              <Skeleton className="absolute inset-4" />
            ) : history.data.points.length < 2 ? (
              <Empty icon="chart" art="deposit" title="No value history yet" detail="XORR records your balance on a schedule and at every fill; the line starts with your first snapshots." />
            ) : (
              <ValueChart points={history.data.points} className="absolute inset-0" />
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Tile label="Total value">{bal.data ? usd(bal.data.usd) : "—"}</Tile>
            <Tile label="Unrealized PNL">
              <Change value={unreal}>{unreal == null ? "—" : signedUsd(unreal)}</Change>
            </Tile>
            <Tile label="Tradeable balance" sub={bal.data?.cashUsd != null ? "Cash in wallet" : undefined}>
              {bal.data?.cashUsd != null ? usd(bal.data.cashUsd) : "—"}
            </Tile>
          </div>
          <div className="flex-1 overflow-hidden rounded-panel bg-panel p-4">
            <div className="flex items-start justify-between">
              <div className="flex gap-6">
                <div>
                  <div className="text-[11px] text-mute">Total PNL</div>
                  <div className="num text-[14px] font-semibold">{totalPnl == null ? "—" : signedUsd(totalPnl)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-mute">Realized PNL</div>
                  <div className="num text-[14px] font-semibold">{realised.data ? signedUsd(realised.data.total) : "—"}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-mute">Win / Loss</div>
                <div className="num text-[14px] font-semibold">
                  <span className="text-up">{wl?.wins ?? "—"}</span> / <span className="text-down">{wl?.losses ?? "—"}</span>
                </div>
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              {(dist ?? []).map((d) => (
                <div key={d.key} className="flex items-center gap-3 text-[12px]">
                  <span className={cx("h-1.5 w-1.5 rounded-full", d.tone === "up" ? "bg-up" : "bg-down")} />
                  <span className="w-24 shrink-0 text-ink-2">{d.label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                    <span className={cx("block h-full rounded-full", d.tone === "up" ? "bg-up/70" : "bg-down/70")} style={{ width: `${(d.count / maxCount) * 100}%` }} />
                  </span>
                  <span className="num w-6 text-right">{d.count}</span>
                </div>
              ))}
              {positions.error ? <Failure error={positions.error} compact /> : null}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 lg:grid-cols-2">
        <div className="min-h-[300px] overflow-hidden rounded-panel bg-panel">
          <div className="border-b border-line px-1">
            <Tabs kind="underline" value={left} onChange={setLeft} items={[{ value: "active", label: "Active positions" }, { value: "history", label: "History" }]} />
          </div>
          <div className="scroll overflow-x-auto">
            {left === "active" ? (
              positions.error && !positions.data ? (
                <Failure error={positions.error} onRetry={positions.reload} />
              ) : !positions.data ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-7" />
                  <Skeleton className="h-7" />
                </div>
              ) : positions.data.length === 0 ? (
                <Empty icon="chart" art="empty-positions" title="No positions yet" action={{ label: "Find a market", href: "/" }} />
              ) : (
                <table className="w-full min-w-[560px] text-[12px]">
                  <thead className="text-left text-mute">
                    <tr className="h-9 border-b border-line">
                      <th className="px-3 font-normal">Token</th>
                      <th className="px-3 font-normal">Units</th>
                      <th className="px-3 font-normal">Entry</th>
                      <th className="px-3 font-normal">Mark</th>
                      <th className="px-3 font-normal">Value</th>
                      <th className="px-3 text-right font-normal">PNL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.data.map((p) => (
                      <tr key={p.id} className="h-11 border-b border-line hover:bg-hover">
                        <td className="px-3 font-medium">
                          {p.symbol} {p.leverage > 1 && <span className="text-mute">{p.leverage}{"×"} {p.side}</span>}
                        </td>
                        <td className="num px-3">{units(p.units)}</td>
                        <td className="num px-3">{price(p.entry)}</td>
                        <td className="num px-3">{p.feed === "live" ? price(p.mark) : "—"}</td>
                        <td className="num px-3">{compactUsd(p.notional)}</td>
                        <td className="px-3 text-right">
                          <Change value={p.feed === "live" ? p.unrealised : null}>{p.feed === "live" ? `${signedUsd(p.unrealised)} ${pct(p.unrealisedPct)}` : "No live mark"}</Change>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : fills.error && !fills.data ? (
              <Failure error={fills.error} onRetry={fills.reload} />
            ) : !fills.data ? (
              <div className="p-3">
                <Skeleton className="h-7" />
              </div>
            ) : fills.data.fills.length === 0 ? (
              <Empty icon="history" art="empty-positions" title="No trades yet" detail="Every fill lands here with its Solscan receipt." />
            ) : (
              <table className="w-full min-w-[560px] text-[12px]">
                <thead className="text-left text-mute">
                  <tr className="h-9 border-b border-line">
                    <th className="px-3 font-normal">Market</th>
                    <th className="px-3 font-normal">Side</th>
                    <th className="px-3 font-normal">Amount</th>
                    <th className="px-3 font-normal">Venue</th>
                    <th className="px-3 font-normal">Age</th>
                    <th className="px-3 text-right font-normal">Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {fills.data.fills.map((f) => (
                    <tr key={f.signature} className="h-10 border-b border-line hover:bg-hover">
                      <td className="px-3 font-medium">{f.kind === "memes" ? shortAddress(f.market) : f.market}</td>
                      <td className={cx("px-3 capitalize", ["buy", "long", "yes"].includes(f.side) ? "text-up" : "text-down")}>{f.side}</td>
                      <td className="num px-3">
                        {f.amount} {f.amountUnit}
                      </td>
                      <td className="px-3 text-ink-2">
                        <VenueName venue={f.venue} name={f.venue} />
                      </td>
                      <td className="num px-3 text-mute">{age(f.landedAt)}</td>
                      <td className="px-3 text-right">
                        <a href={f.solscan} target="_blank" rel="noreferrer" className="num text-mute hover:text-ink">
                          {shortAddress(f.signature)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div id="activity" className="min-h-[300px] overflow-hidden rounded-panel bg-panel">
          <div className="border-b border-line px-1">
            <Tabs kind="underline" value="activity" onChange={() => {}} items={[{ value: "activity", label: "Activity" }]} />
          </div>
          {activity.error && !activity.data ? (
            <Failure error={activity.error} onRetry={activity.reload} />
          ) : !activity.data ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-7" />
            </div>
          ) : activity.data.length === 0 ? (
            <Empty icon="chart" art="empty-inbox" title="No activity yet" />
          ) : (
            <ul className="scroll max-h-[420px] overflow-y-auto">
              {activity.data.map((a) => (
                <li key={a.id} className="flex items-start gap-3 border-b border-line px-3 py-2.5 hover:bg-hover">
                  <span className={cx("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", a.kind === "trade" ? "bg-blue" : a.kind === "block" ? "bg-down" : a.kind === "yield" ? "bg-up" : "bg-warn")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium">{a.action}</p>
                    <p className="text-[11px] leading-snug text-mute">{a.detail}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    {a.amount && <div className="num text-[12px]">{a.amount}</div>}
                    <div className="num text-[11px] text-faint">{a.at ? age(a.at) : a.t}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
