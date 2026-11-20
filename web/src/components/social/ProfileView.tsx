"use client";
/**
 * One profile page for you and everyone else (2026-11-20, v10), arranged as Clashy's profile (`profile-view.tsx`) on a
 * wide screen: the banner with the avatar over its lower edge and the actions on the right (Edit profile, or Follow and
 * Copy), the name, @handle, bio and badges; then the money (net worth with today and all time, three tiles) beside the
 * value chart; a row of stat tiles; and tabs: Agents, Strategies, Positions, Activity, Crews.
 *
 *   identity   their pick of mascot (else the wallet's face), the name and @handle they chose (else the short wallet);
 *   money      yours: your recorded value (`/portfolio/history`), realised P&L, wallet and stock balances. Theirs: their
 *              open perps read from each venue (positions on Solana are public); nobody else's net worth is recorded;
 *   agents     the agents this person runs (`/agents` for you, `/people/:wallet/agents` for anyone), with their record;
 *   strategies what they list on the Strategy market and, for you, what you copy; Copy opens their best listing;
 *   activity   your fills and calls, or their calls, newest first.
 */
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { ValueChart } from "@/components/ValueChart";
import { VenueLogo } from "@/components/VenueLogo";
import { KEYS, market } from "@/components/strategy/api";
import { SubscribeDialog } from "@/components/strategy/SubscribeDialog";
import { Age, Badge, Change, CopyButton, Empty, Failure, Skeleton, Sparkline, Tabs, TokenAvatar, cx } from "@/components/ui";
import { callMove, callTitle } from "@/lib/crew";
import { compactUsd, pct, price, shortAddress, signedUsd, usd } from "@/lib/format";
import {
  dayStreak,
  fromVenue,
  personName,
  personSub,
  plural,
  positionHref,
  shortWallet,
  traderRecord,
  type PositionView,
  type Profile,
  type TraderProfile,
} from "@/lib/social";
import { priceShort, returnPct, type ListedStrategy } from "@/lib/strategies";
import { FACE_BG } from "@/lib/theme";
import type { Agent } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { social } from "./api";
import { FollowButtons, Lost, PersonAvatar, PillLink, RoundIcon, RowsSkeleton, SlideTabs, StatTile, rise, useLivePrices, useParallax } from "./parts";

type Tab = "agents" | "strategies" | "positions" | "activity" | "crews";
type Read<T> = { data?: T; error?: unknown; loading: boolean; reload: () => void };
type TraderRead = Read<TraderProfile | null>;
type Range = "1D" | "1W" | "1M" | "ALL";

/** Every venue's open perps for one wallet, read in parallel; a venue that does not answer is named, not hidden. */
function useOpenPerps(wallet: string) {
  return useApi(`social:perps:${wallet}`, async () => {
    const venues = (await xorr.perpVenues()).venues.map((v) => ({ id: v.id, label: v.label }));
    const read = await Promise.all(
      venues.map(async (v) => {
        try {
          const r = await social.venuePositions(v.id, wallet);
          return { venue: v, rows: r.positions.map((p) => ({ ...fromVenue(v.id, p), rawSide: p.side })), failed: false };
        } catch {
          return { venue: v, rows: [] as (PositionView & { rawSide: string })[], failed: true };
        }
      }),
    );
    return {
      rows: read.flatMap((x) => x.rows),
      failed: read.filter((x) => x.failed).map((x) => x.venue.label),
      labels: Object.fromEntries(venues.map((v) => [v.id, v.label])) as Record<string, string>,
    };
  }, { refreshMs: 30_000, staleMs: 15_000 });
}

/** The agents a wallet runs: yours from the roster (hired only), anyone else's from `/people/:wallet/agents`. */
function useAgentsOf(wallet: string, isMe: boolean) {
  return useApi<Agent[]>(isMe ? "agents" : `social:agents:${wallet}`, async () => (isMe ? (await xorr.agents()) : (await social.agentsOf(wallet)).agents), { staleMs: 30_000 });
}

/** "$99" and ".87": the dollars bright and the cents dim, as Clashy draws its one big number. */
function Money({ value, className }: { value: number; className?: string }) {
  const t = usd(value);
  const dot = t.lastIndexOf(".");
  return (
    <span className={cx("num", className)}>
      {dot < 0 ? t : t.slice(0, dot)}
      {dot >= 0 && <span className="text-faint">{t.slice(dot)}</span>}
    </span>
  );
}

export function ProfileView({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const profile = useApi<Profile | null>(isMe ? "profile:me" : `social:person:${wallet}`, () => (isMe ? xorr.profile().then((p) => ({ ...p, wallet: p.wallet ?? wallet })) : social.person(wallet)), { staleMs: 30_000 });
  const trader = useApi(`social:trader:${wallet}`, () => social.trader(wallet), { staleMs: 30_000 });
  const fills = useApi(isMe ? "fills" : null, xorr.fills, { staleMs: 30_000 });
  const perps = useOpenPerps(wallet);
  const agents = useAgentsOf(wallet, isMe);
  const listings = useApi(KEYS.list("deflated_sharpe"), () => market.list({ sort: "deflated_sharpe" }), { staleMs: 60_000 });
  const requests = useApi(isMe ? "social:requests" : null, social.requests, { staleMs: 30_000 });
  const asks = requests.data?.requests.length ?? 0;
  const nowOf = useLivePrices();
  const [tab, setTab] = useState<Tab>("agents");
  const [copying, setCopying] = useState<ListedStrategy | null>(null);
  const banner = useParallax<HTMLImageElement>(0.16);

  const p = profile.data ?? null;
  const t = trader.data ?? null;
  const name = personName(p, wallet);
  const record = useMemo(() => (t ? traderRecord(t.calls, nowOf) : null), [t, nowOf]);
  const streak = useMemo(() => dayStreak([...(t?.calls.map((m) => m.createdAt) ?? []), ...(fills.data?.fills.map((f) => f.landedAt) ?? [])]), [t, fills.data]);
  const caller = t?.crews.some((c) => c.role === "caller" || c.role === "owner") ?? false;
  const running = useMemo(() => (agents.data ?? []).filter((a) => a.hired), [agents.data]);
  const theirs = useMemo(() => {
    const short = shortWallet(wallet);
    return (listings.data?.strategies ?? []).filter((s) => s.status === "listed" && ((isMe && s.author.isYou) || s.author.wallet === wallet || s.author.wallet === short));
  }, [listings.data, wallet, isMe]);
  const best = theirs[0] ?? null;
  const loadingIdentity = profile.loading && !profile.data;
  const nobody = !isMe && profile.data === null && trader.data === null && !trader.loading && !profile.loading;

  return (
    <div className="min-w-0">
      {/* Banner and identity */}
      <div className="relative h-[132px] overflow-hidden rounded-panel bg-raise sm:h-[168px]">
        <img ref={banner} src="/art/scenes/profile-banner.png" alt="" className="sx-parallax absolute inset-0 m-auto h-[92%] w-[92%] object-contain" draggable={false} />
      </div>
      <div className="flex items-end justify-between gap-3 px-1 sm:px-4">
        <div className="relative z-10 -mt-11 sm:-mt-14">
          {loadingIdentity ? (
            <span className="skeleton block h-[88px] w-[88px] rounded-full sm:h-[112px] sm:w-[112px]" />
          ) : (
            <>
              <span className="block sm:hidden">
                <PersonAvatar wallet={wallet} avatar={p?.avatar} size={88} ring={4} />
              </span>
              <span className="hidden sm:block">
                <PersonAvatar wallet={wallet} avatar={p?.avatar} size={112} ring={5} />
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 pt-3">
          {isMe ? (
            <PillLink href="/profile/edit" kind="primary" icon="settings">
              Edit profile
            </PillLink>
          ) : nobody ? null : (
            <>
              <FollowButtons wallet={wallet} />
              <button
                type="button"
                disabled={!best}
                onClick={() => best && setCopying(best)}
                title={best ? `Copy ${best.title}` : "Nothing listed to copy"}
                className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-chip px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-[#28282d] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Icon name="copy" size={15} /> Copy
              </button>
            </>
          )}
          <ShareButton wallet={wallet} name={name} handle={p?.handle ?? null} />
        </div>
      </div>

      <div className="mt-3 px-1 sm:px-4">
        {loadingIdentity ? (
          <div className="space-y-2">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="h-3.5 w-36" />
          </div>
        ) : (
          <>
            <h1 className="truncate text-[28px] font-bold leading-tight tracking-[-0.02em]">{name}</h1>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-mute">
              <span className="num truncate">{personSub(p, wallet)}</span>
              <CopyButton value={wallet} label="Copy wallet address" className="h-6 w-6 justify-center" />
              <a href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer" aria-label="Open the wallet on Solscan" className="hit inline-flex h-6 w-6 items-center justify-center text-mute hover:text-ink">
                <Icon name="external" size={12} />
              </a>
            </div>
          </>
        )}
        {p?.bio ? (
          <p className="mt-3 max-w-[560px] whitespace-pre-line text-[14px] leading-relaxed text-ink-2">{p.bio}</p>
        ) : isMe && !loadingIdentity && !p?.handle ? (
          <p className="mt-3 text-[13px]">
            <Link href="/profile/edit" className="hit text-ink hover:underline">
              Add a name and handle
            </Link>
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
          {streak > 0 && (
            <Chip>
              <img src="/art/scenes/streak.png" alt="" width={16} height={16} className="h-4 w-4 object-contain" />
              {plural(streak, "day")} streak
            </Chip>
          )}
          {running.length > 0 && (
            <Chip onClick={() => setTab("agents")}>
              <Icon name="robot" size={13} /> Runs {plural(running.length, "agent")}
            </Chip>
          )}
          {theirs.length > 0 && (
            <Chip onClick={() => setTab("strategies")}>
              <Icon name="candles" size={13} /> Sells {plural(theirs.length, "strategy", "strategies")}
            </Chip>
          )}
          {caller && <Chip>Caller</Chip>}
          {t && (
            <Chip>
              <Icon name="users" size={13} /> {plural(t.stats.copiers, "copier")}
            </Chip>
          )}
          {isMe && asks > 0 && (
            <Link href="/inbox?tab=requests" className="inline-flex h-7 items-center gap-1.5 rounded-full bg-select px-3 font-medium text-ink hover:bg-white/[0.14]">
              <Icon name="users" size={12} />
              {asks === 1 ? "1 follow request" : `${asks} follow requests`}
            </Link>
          )}
          {t?.since && <span className="text-mute">In crews since {new Date(t.since).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>}
        </div>
      </div>

      {nobody ? <Lost title="No activity on this wallet" className="mt-4" /> : null}
      {profile.error && !profile.data ? <Failure error={profile.error} onRetry={profile.reload} compact className="mx-1 mt-4 sm:mx-4" /> : null}

      {/* The money, then the value over time */}
      <div className="mt-6 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {isMe ? <MyMoney perps={perps} /> : <TheirMoney perps={perps} />}
        {isMe ? <PnlCard /> : <RecordCard record={record} trader={t} loading={trader.loading && !trader.data} />}
      </div>

      {/* The record: only figures a source gave */}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div {...rise(0)}>
          <StatTile
            label="Win rate"
            loading={trader.loading && !trader.data}
            value={record?.winRate != null ? `${Math.round(record.winRate)}%` : "—"}
            tone={record?.winRate != null ? (record.winRate >= 50 ? "up" : "down") : "mute"}
            sub={record && record.priced ? `${record.up}/${record.priced} calls up now` : "No call priced yet"}
            title="Calls in profit at today's price"
          />
        </div>
        <div {...rise(1)}>
          <StatTile label="Day streak" value={streak} sub={streak === 1 ? "Day" : "Days in a row"} />
        </div>
        <div {...rise(2)}>
          <StatTile label="Calls" loading={trader.loading && !trader.data} value={t ? t.stats.calls : "—"} tone={t ? "ink" : "mute"} sub={t ? `In ${plural(t.stats.crews, "crew")}` : "None you can see"} />
        </div>
        <div {...rise(3)}>
          <StatTile label="Copied" loading={trader.loading && !trader.data} value={t ? t.stats.copies : "—"} tone={t ? "ink" : "mute"} sub={t ? plural(t.stats.copiers, "copier") : "None yet"} />
        </div>
      </div>
      {trader.error && !trader.data ? <Failure error={trader.error} onRetry={trader.reload} compact className="mt-2" /> : null}

      {/* Tabs */}
      <div className="scroll mt-6 overflow-x-auto border-b border-line">
        <SlideTabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "agents", label: <TabLabel n={agents.data ? running.length : null}>Agents</TabLabel> },
            { value: "strategies", label: <TabLabel n={listings.data ? theirs.length : null}>Strategies</TabLabel> },
            { value: "positions", label: <TabLabel n={perps.data ? perps.data.rows.length : null}>Positions</TabLabel> },
            { value: "activity", label: "Activity" },
            { value: "crews", label: <TabLabel n={t ? t.crews.length : null}>Crews</TabLabel> },
          ]}
        />
      </div>
      <div key={tab} className="sx-fade mt-2 rounded-panel bg-panel">
        {tab === "agents" ? (
          <Agents read={agents} running={running} isMe={isMe} name={name} />
        ) : tab === "strategies" ? (
          <Strategies theirs={theirs} read={listings} isMe={isMe} onCopy={setCopying} />
        ) : tab === "positions" ? (
          <Positions wallet={wallet} isMe={isMe} perps={perps} />
        ) : tab === "activity" ? (
          <Activity trader={trader} fills={isMe ? fills : null} isMe={isMe} nowOf={nowOf} />
        ) : (
          <Crews trader={trader} isMe={isMe} />
        )}
      </div>

      {copying && <SubscribeDialog strategy={copying} onClose={() => setCopying(null)} />}
    </div>
  );
}

function TabLabel({ n, children }: { n: number | null; children: ReactNode }) {
  return (
    <>
      {children}
      {n != null && n > 0 && <span className="num ml-1 text-[11px] text-faint">{n}</span>}
    </>
  );
}

/** A small filled pill in the badge row, a button when it leads somewhere on the page. */
function Chip({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  const cls = "inline-flex h-7 items-center gap-1.5 rounded-full bg-chip px-3 font-medium text-ink-2";
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(cls, "transition-colors hover:bg-[#28282d] hover:text-ink")}>
      {children}
    </button>
  ) : (
    <span className={cls}>{children}</span>
  );
}

/** Your money: the one big number with today and all time under it, then the wallet, stocks and open perps. */
function MyMoney({ perps }: { perps: ReturnType<typeof useOpenPerps> }) {
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const day = useApi("social:history:1D", () => xorr.history("1D"), { staleMs: 60_000 });
  const realised = useApi("pnl:realised", xorr.realised, { staleMs: 30_000 });
  const pts = (day.data?.points ?? []).filter((x) => Number.isFinite(x.totalUsd));
  const today = pts.length >= 2 ? pts.at(-1)!.totalUsd - pts[0]!.totalUsd : null;
  const holdings = bal.data?.holdings ?? [];
  const sol = holdings.find((h) => h.symbol === "SOL")?.units ?? 0;
  const usdc = holdings.find((h) => h.symbol === "USDC")?.units ?? 0;
  const stocks = holdings.filter((h) => h.symbol !== "SOL" && h.symbol !== "USDC").reduce((a, h) => a + h.usd, 0);
  const open = perps.data?.rows.length ? perps.data.rows.reduce((s, r) => s + (r.pnlUsd ?? 0), 0) : null;
  return (
    <section aria-label="Net worth" className="rounded-panel bg-panel p-5">
      <p className="text-[13px] text-mute">Net worth</p>
      {bal.error && !bal.data ? (
        <Failure error={bal.error} onRetry={bal.reload} compact className="mt-2" />
      ) : (
        <p className="mt-1 text-[44px] font-bold leading-none tracking-[-0.03em]">{bal.data ? <Money value={bal.data.usd} /> : <Skeleton className="h-11 w-44" />}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
        {today != null ? (
          <span className={cx("num rounded-md px-1.5 py-0.5 font-semibold", today > 0 ? "bg-up/10 text-up" : today < 0 ? "bg-down/10 text-down" : "bg-white/[0.06] text-ink-2")}>{signedUsd(today)}</span>
        ) : (
          <span className="num rounded-md bg-white/[0.06] px-1.5 py-0.5 font-semibold text-mute">—</span>
        )}
        <span className="text-mute">today</span>
        <span className="text-faint">·</span>
        {realised.data ? <Change value={realised.data.total} className="font-semibold">{signedUsd(realised.data.total)}</Change> : <span className="text-mute">—</span>}
        <span className="text-mute">realised, all time</span>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2">
        <MiniTile label="Wallet" value={bal.data ? `${Number(sol.toFixed(4))} SOL · ${usd(usdc)}` : null} />
        <MiniTile label="Stocks" value={bal.data ? usd(stocks) : null} />
        <MiniTile label="Open perps" value={perps.data ? (open == null ? "None" : signedUsd(open)) : null} tone={open} />
      </div>
    </section>
  );
}

/** Someone else's money: nobody's net worth is recorded but yours, so their open perps (public on Solana) instead. */
function TheirMoney({ perps }: { perps: ReturnType<typeof useOpenPerps> }) {
  const rows = perps.data?.rows ?? [];
  const open = rows.length ? rows.reduce((s, r) => s + (r.pnlUsd ?? 0), 0) : null;
  const size = rows.reduce((s, r) => s + (r.sizeUsd ?? 0), 0);
  return (
    <section aria-label="Open P&L" className="rounded-panel bg-panel p-5">
      <p className="text-[13px] text-mute">Open P&amp;L</p>
      <p className={cx("mt-1 text-[44px] font-bold leading-none tracking-[-0.03em]", open == null ? "text-ink" : open > 0 ? "text-up" : open < 0 ? "text-down" : "text-ink")}>
        {perps.loading && !perps.data ? <Skeleton className="h-11 w-40" /> : open == null ? <span className="num">$0</span> : <span className="num">{signedUsd(open)}</span>}
      </p>
      <p className="mt-3 text-[13px] text-mute">{rows.length ? `${plural(rows.length, "open perp")} · live from each venue` : "No open perps on this wallet"}</p>
      <div className="mt-5 grid grid-cols-3 gap-2">
        <MiniTile label="Open perps" value={perps.data ? String(rows.length) : null} />
        <MiniTile label="Size" value={perps.data ? compactUsd(size) : null} />
        <MiniTile label="Venues read" value={perps.data ? `${Object.keys(perps.data.labels).length - perps.data.failed.length}/${Object.keys(perps.data.labels).length}` : null} />
      </div>
      {perps.error ? <Failure error={perps.error} onRetry={perps.reload} compact className="mt-3" /> : null}
    </section>
  );
}

function MiniTile({ label, value, tone }: { label: string; value: string | null; tone?: number | null }) {
  return (
    <div className="min-w-0 rounded-xl bg-raise px-3.5 py-3">
      <p className="truncate text-[12px] text-mute">{label}</p>
      <p className={cx("num mt-0.5 truncate text-[17px] font-semibold", tone == null || tone === 0 ? "text-ink" : tone > 0 ? "text-up" : "text-down")}>{value ?? <Skeleton className="mt-1 h-5 w-14" />}</p>
    </div>
  );
}

/** Your recorded value over a range, as Clashy's P&L card draws it: the change on the right, ranges under the chart. */
function PnlCard() {
  const [range, setRange] = useState<Range>("1M");
  const h = useApi(`social:history:${range}`, () => xorr.history(range), { staleMs: 60_000 });
  const points = (h.data?.points ?? []).filter((x) => Number.isFinite(x.totalUsd));
  const first = points[0]?.totalUsd;
  const last = points.at(-1)?.totalUsd;
  const change = first != null && last != null && points.length >= 2 ? last - first : null;
  return (
    <section aria-label="Value over time" className="flex min-h-[260px] flex-col rounded-panel bg-panel p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">P&amp;L</h2>
        {change != null ? (
          <span className="text-[13px]">
            <Change value={change} className="font-semibold">
              {signedUsd(change)}
              {first ? ` (${pct((change / first) * 100)})` : ""}
            </Change>{" "}
            <span className="text-mute">{range === "ALL" ? "all time" : `this ${range === "1D" ? "day" : range === "1W" ? "week" : "month"}`}</span>
          </span>
        ) : null}
      </div>
      <div className="mt-3 min-h-0 flex-1">
        {h.error ? (
          <Failure error={h.error} onRetry={h.reload} compact />
        ) : h.loading && !h.data ? (
          <Skeleton className="h-full min-h-[150px] w-full rounded-[12px]" />
        ) : points.length >= 2 && points.some((x) => x.totalUsd > 0) ? (
          <ValueChart points={points} className="h-full min-h-[150px] w-full overflow-hidden rounded-[12px]" />
        ) : (
          <div className="flex h-full min-h-[150px] items-center justify-center rounded-[12px] bg-bg/40 text-[12px] text-mute">No value recorded in this range</div>
        )}
      </div>
      <Tabs kind="pill" className="mt-3" value={range} onChange={setRange} items={["1D", "1W", "1M", { value: "ALL", label: "All" }]} />
    </section>
  );
}

/** The agents a person runs, each opening its own profile: its face, what it does, its 30-day record and a line. */
function Agents({ read, running, isMe, name }: { read: Read<Agent[]>; running: Agent[]; isMe: boolean; name: string }) {
  const sparks = useApi(isMe && running.length ? "agents:sparks" : null, xorr.agentSparks, { staleMs: 60_000 });
  if (read.loading && !read.data) return <RowsSkeleton rows={3} />;
  if (read.error && !read.data) return <Failure error={read.error} onRetry={read.reload} />;
  if (!running.length)
    return <Empty art="new-agent" title={isMe ? "No agents running" : `${name} runs no agents`} action={isMe ? { label: "Hire an agent", href: "/agents" } : undefined} />;
  return (
    <ul className="divide-y divide-line">
      {running.map((a, i) => {
        const line = sparks.data?.agents[a.personaId ?? a.id]?.pnlUsd ?? sparks.data?.agents[a.id]?.pnlUsd;
        return (
          <li key={a.id} {...rise(i)}>
            <Link href={`/agents/${encodeURIComponent(a.personaId ?? a.id)}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03] sm:grid-cols-[minmax(0,1.6fr)_120px_repeat(3,minmax(0,0.6fr))]">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold text-white" style={{ background: FACE_BG }}>
                  {a.name
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold">{a.name}</span>
                    {a.custom && <Badge>Made</Badge>}
                  </span>
                  <span className="block truncate text-[12px] text-mute">{a.role}</span>
                </span>
              </span>
              <span className="hidden sm:block">{line && line.length > 1 ? <Sparkline points={line} width={120} height={32} /> : <span className="text-[11px] text-faint">No trades yet</span>}</span>
              <span className="hidden text-right sm:block">
                <span className="block text-[11px] text-mute">Trades</span>
                <span className="num text-[13px]">{a.trades}</span>
              </span>
              <span className="hidden text-right sm:block">
                <span className="block text-[11px] text-mute">Win</span>
                <span className="num text-[13px]">{a.trades ? `${Math.round(a.win)}%` : "—"}</span>
              </span>
              <span className="text-right">
                <span className="block text-[11px] text-mute">30d P&amp;L</span>
                <Change value={a.pnl30d} className="text-[14px] font-semibold">
                  {signedUsd(a.pnl30d)}
                </Change>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What they sell on the Strategy market, with Copy on each, and for you what you copy. */
function Strategies({ theirs, read, isMe, onCopy }: { theirs: ListedStrategy[]; read: Read<{ strategies: ListedStrategy[] }>; isMe: boolean; onCopy: (s: ListedStrategy) => void }) {
  const subs = useApi(isMe ? KEYS.subscriptions : null, () => market.subscriptions("active"));
  const copied = subs.data?.subscriptions ?? [];
  if (read.loading && !read.data) return <RowsSkeleton rows={2} mark={32} />;
  if (read.error && !read.data) return <Failure error={read.error} onRetry={read.reload} />;
  if (!theirs.length && !copied.length)
    return <Empty art="strategy-market" title={isMe ? "Nothing listed or copied yet" : "No strategies listed"} action={{ label: isMe ? "Sell a strategy" : "Browse strategies", href: isMe ? "/strategies/new" : "/strategies" }} />;
  return (
    <div>
      {theirs.length > 0 && (
        <>
          <h3 className="px-4 pb-1 pt-4 text-[12px] font-medium uppercase tracking-[0.06em] text-faint">Listed</h3>
          <ul className="divide-y divide-line">
            {theirs.map((s, i) => (
              <li key={s.id} {...rise(i)} className="flex items-center gap-3 px-4 py-3">
                <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-90">
                  <TokenAvatar name={s.instrument.label} size={38} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{s.title}</span>
                    <span className="block truncate text-[12px] text-mute">
                      {s.instrument.label} · {s.sealed ? "sealed" : "open"} · {plural(s.subscribers, "copier")} · {priceShort(s.price)}
                    </span>
                  </span>
                </Link>
                <span className="w-24 text-right">
                  <Change value={s.forward.returnPct} className="block text-[14px] font-semibold">
                    {returnPct(s.forward.returnPct)}
                  </Change>
                  <span className="text-[11px] text-faint">live</span>
                </span>
                {!isMe && (
                  <button type="button" onClick={() => onCopy(s)} className="press inline-flex h-8 items-center rounded-full bg-btn px-3.5 text-[12px] font-semibold text-btn-ink hover:bg-btn-hover">
                    Copy
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {isMe && copied.length > 0 && (
        <>
          <h3 className="border-t border-line px-4 pb-1 pt-4 text-[12px] font-medium uppercase tracking-[0.06em] text-faint">Copying</h3>
          <ul className="divide-y divide-line">
            {copied.map((c, i) => (
              <li key={c.id} {...rise(i)}>
                <Link href={`/strategies/${encodeURIComponent(c.strategyId)}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                  <TokenAvatar name={c.instrument?.label ?? "?"} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{c.strategyTitle ?? c.strategyId}</span>
                    <span className="block truncate text-[12px] text-mute">
                      {usd(c.budgetUsdc)} budget · {c.autoExecute ? "runs in your limits" : "asks first"} · since <Age at={c.startedAt} /> ago
                    </span>
                  </span>
                  <span className="text-right">
                    <Change value={c.paperPnlUsdc} className="block text-[14px] font-semibold">
                      {signedUsd(c.paperPnlUsdc)}
                    </Change>
                    <span className="text-[11px] text-faint">paper P&amp;L</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ShareButton({ wallet, name, handle }: { wallet: string; name: string; handle: string | null }) {
  const [done, setDone] = useState(false);
  return (
    <RoundIcon
      icon={done ? "check" : "share"}
      label={done ? "Profile link copied" : "Copy a link to this profile"}
      onClick={() => {
        const url = `${window.location.origin}/u/${wallet}`;
        const text = `${name}${handle && name !== `@${handle}` ? ` (@${handle})` : ""} on XORR · ${url}`;
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        });
      }}
    />
  );
}

const BUYS = ["long", "buy", "yes"];

function Positions({ wallet, isMe, perps }: { wallet: string; isMe: boolean; perps: ReturnType<typeof useOpenPerps> }) {
  const bal = useApi(isMe ? "wallet:balance" : null, xorr.balance, { refreshMs: 30_000 });
  const stocks = (bal.data?.holdings ?? []).filter((h) => !["USDC", "SOL"].includes(h.symbol) && h.units > 0);
  if ((perps.loading && !perps.data) || (isMe && bal.loading && !bal.data)) return <RowsSkeleton rows={3} />;
  const rows = perps.data?.rows ?? [];
  return (
    <div>
      {rows.length + stocks.length > 0 && (
        <div className="hidden grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1fr)] gap-3 border-b border-line px-4 py-2 text-[11px] text-mute sm:grid">
          <span>Market</span>
          <span className="text-right">Size</span>
          <span className="text-right">Entry</span>
          <span className="text-right">Mark</span>
          <span className="text-right">P&L</span>
        </div>
      )}
      <ul className="divide-y divide-line">
        {rows.map((r, i) => (
          <li key={`${r.venue}:${r.market}:${r.rawSide}`} {...rise(i)}>
            <Link
              href={positionHref({ venue: r.venue, market: r.market, owner: isMe ? null : wallet, side: r.rawSide })}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03] sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1fr)]"
            >
              <span className="flex min-w-0 items-center gap-3">
                <TokenAvatar name={r.base} size={38} badge={<VenueLogo venue={r.venue} size={14} round />} />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold">{r.base}</span>
                    <span className={cx("text-[11px] font-semibold uppercase", r.side === "long" ? "text-up" : r.side === "short" ? "text-down" : "text-mute")}>
                      {r.side ?? r.rawSide}
                      {r.leverage ? ` ${Math.round(r.leverage * 10) / 10}×` : ""}
                    </span>
                  </span>
                  <span className="block truncate text-[12px] text-mute">Perp · {perps.data?.labels[r.venue] ?? r.venue}</span>
                </span>
              </span>
              <span className="num hidden text-right text-[13px] sm:block">{r.sizeUsd != null ? usd(r.sizeUsd) : "—"}</span>
              <span className="num hidden text-right text-[13px] text-ink-2 sm:block">{price(r.entry)}</span>
              <span className="num hidden text-right text-[13px] text-ink-2 sm:block">{price(r.mark)}</span>
              <span className="text-right">
                {r.pnlUsd == null ? (
                  <span className="text-[13px] text-mute">—</span>
                ) : (
                  <Change value={r.pnlUsd} className="text-[14px] font-semibold">
                    {signedUsd(r.pnlUsd)}
                  </Change>
                )}
              </span>
            </Link>
          </li>
        ))}
        {stocks.map((h, i) => (
          <li key={h.symbol} {...rise(rows.length + i)}>
            <Link
              href={`/m/stocks/${encodeURIComponent(h.symbol)}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03] sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1fr)]"
            >
              <span className="flex min-w-0 items-center gap-3">
                <TokenAvatar name={h.symbol} size={38} badge={<VenueLogo venue="xstocks" size={14} round />} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{h.symbol}</span>
                  <span className="block truncate text-[12px] text-mute">Stock token · {h.units.toLocaleString("en-US", { maximumFractionDigits: 4 })} held</span>
                </span>
              </span>
              <span className="num hidden text-right text-[13px] sm:block">{usd(h.usd)}</span>
              <span className="hidden text-right text-[13px] text-mute sm:block">—</span>
              <span className="hidden text-right text-[13px] text-mute sm:block">—</span>
              <span className="num text-right text-[14px] font-semibold">{usd(h.usd)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!rows.length && !stocks.length && !perps.error ? (
        <Empty art="empty-positions" title={isMe ? "Nothing open right now" : "No open perps on this wallet"} action={isMe ? { label: "Find a market", href: "/" } : undefined} />
      ) : null}
      {perps.data?.failed.length ? <p className="border-t border-line px-4 py-2.5 text-[11px] text-faint">{perps.data.failed.join(", ")} didn’t answer</p> : null}
      {perps.error ? <Failure error={perps.error} onRetry={perps.reload} /> : null}
    </div>
  );
}

function Crews({ trader, isMe }: { trader: TraderRead; isMe: boolean }) {
  const t = trader.data;
  if (trader.loading && !t) return <RowsSkeleton rows={2} />;
  if (trader.error && !t) return <Failure error={trader.error} onRetry={trader.reload} />;
  if (!t || !t.crews.length)
    return <Empty art="crew" title={isMe ? "Not in a crew yet" : "No crews you can see"} action={{ label: "Find a crew", href: "/crews" }} />;
  return (
    <ul className="divide-y divide-line">
      {t.crews.map((c, i) => (
        <li key={c.id} {...rise(i)}>
          <Link href={`/crews/${encodeURIComponent(c.id)}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
            <CrewCrest name={c.name} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{c.name}</span>
              <span className="block truncate text-[12px] text-mute">
                {c.role === "owner" ? "Owner" : c.role === "caller" ? "Caller" : "Member"} · {plural(c.memberCount, "member")}
                {c.privacy === "invite" ? " · invite only" : ""} · joined <Age at={c.joinedAt} /> ago
              </span>
            </span>
            {c.mine && !isMe ? <Badge tone="ink">You’re in</Badge> : null}
            <Icon name="chevronRight" size={15} className="text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Their record in calls: how many are up now, the middle move and how often they were copied. */
function RecordCard({ record, trader, loading }: { record: ReturnType<typeof traderRecord> | null; trader: TraderProfile | null; loading: boolean }) {
  return (
    <section aria-label="Their record" className="rounded-panel bg-panel p-5">
      <h2 className="text-[15px] font-semibold">Record</h2>
      {loading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : !trader ? (
        <p className="mt-3 text-[13px] text-mute">No calls yet</p>
      ) : (
        <dl className="mt-2 divide-y divide-line text-[13px]">
          <div className="flex min-h-[44px] items-center justify-between">
            <dt className="text-mute">Calls up now</dt>
            <dd className="num font-medium">{record && record.priced ? `${record.up} of ${record.priced}` : "—"}</dd>
          </div>
          <div className="flex min-h-[44px] items-center justify-between">
            <dt className="text-mute">Middle move</dt>
            <dd>
              {record?.median != null ? (
                <Change value={record.median} className="font-medium">
                  {pct(record.median)}
                </Change>
              ) : (
                <span className="text-mute">—</span>
              )}
            </dd>
          </div>
          <div className="flex min-h-[44px] items-center justify-between">
            <dt className="text-mute">Copied</dt>
            <dd className="num font-medium">
              {plural(trader.stats.copies, "time")} · {plural(trader.stats.copiers, "person", "people")}
            </dd>
          </div>
          <div className="flex min-h-[44px] items-center justify-between">
            <dt className="text-mute">Crews</dt>
            <dd className="num font-medium">{trader.stats.crews}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

type ActivityRow = { key: string; at: string; side: string; title: ReactNode; sub: ReactNode; right: ReactNode; href: string; external?: boolean };

/** Newest first: your fills (each with its transaction) and calls, or their calls. */
function Activity({ trader, fills, isMe, nowOf }: { trader: TraderRead; fills: Read<{ fills: import("@/lib/types").Fill[] }> | null; isMe: boolean; nowOf: ReturnType<typeof useLivePrices> }) {
  const t = trader.data;
  const rows = useMemo(() => {
    const out: ActivityRow[] = [];
    for (const f of fills?.data?.fills ?? [])
      out.push({
        key: `f:${f.signature}`,
        at: f.landedAt,
        side: f.side,
        title: (
          <>
            {f.market}
            <span className="ml-1.5 text-[12px] font-normal text-mute">{f.kind === "stocks" ? "Stock" : f.kind === "memes" ? "Meme" : f.kind === "perps" ? "Perp" : "Prediction"}</span>
          </>
        ),
        sub: (
          <>
            Trade · <Age at={f.landedAt} /> ago · {f.venue} · {shortAddress(f.signature)}
          </>
        ),
        right: (
          <span className="num text-[13px]">
            {f.amount} {f.amountUnit}
          </span>
        ),
        href: f.solscan,
        external: true,
      });
    for (const m of t?.calls ?? []) {
      const call = m.call!;
      const move = callMove(call, nowOf(call));
      out.push({
        key: `c:${m.id}`,
        at: m.createdAt,
        side: call.side,
        title: callTitle(call).replace(/^\S+\s/, ""),
        sub: (
          <>
            Call in {m.crew.name} · <Age at={m.createdAt} /> ago · entry {price(call.entryPrice)}
            {m.copyCount ? ` · ${plural(m.copyCount, "copy", "copies")}` : ""}
          </>
        ),
        right:
          move == null ? (
            <span className="text-[12px] text-mute">—</span>
          ) : (
            <Change value={move} className="text-[13px] font-semibold">
              {pct(move)}
            </Change>
          ),
        href: call.kind === "predict" ? "/predict" : `/m/${call.kind}/${encodeURIComponent(call.market)}`,
      });
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 60);
  }, [fills?.data, t, nowOf]);
  const loading = (trader.loading && !t) || (fills ? fills.loading && !fills.data : false);
  if (loading) return <RowsSkeleton rows={3} mark={32} />;
  if (trader.error && !t && !fills?.data) return <Failure error={trader.error} onRetry={trader.reload} />;
  if (!rows.length) return <Empty art="empty-inbox" title={isMe ? "No trades or calls yet" : "No calls you can see"} action={isMe ? { label: "Find a market", href: "/" } : undefined} />;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r, i) => {
        const buy = BUYS.includes(r.side);
        const body = (
          <>
            <span className={cx("inline-flex h-7 min-w-[52px] items-center justify-center rounded-full px-2 text-[11px] font-semibold uppercase", buy ? "bg-up/10 text-up" : "bg-down/10 text-down")}>{r.side}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{r.title}</span>
              <span className="block truncate text-[12px] text-mute">{r.sub}</span>
            </span>
            <span className="shrink-0 text-right">{r.right}</span>
          </>
        );
        return (
          <li key={r.key} {...rise(i)}>
            {r.external ? (
              <a href={r.href} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                {body}
              </a>
            ) : (
              <Link href={r.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
