"use client";
/**
 * One profile page for you and everyone else (2026-11-19), the phone's `src/profile/ProfileView.tsx` laid out as X lays
 * out a profile on a wide screen: the banner with the avatar over its lower edge, the actions on the right, name,
 * @handle, bio and badges, then the record and the tabs, with a rail beside them.
 *
 *   identity   their pick of mascot (else the wallet's face), the name and @handle they chose (else the short wallet);
 *   record     P&L, win rate, streak, calls and copies, each from a real read: your realised P&L, or another wallet's
 *              open perps read from each venue (positions on Solana are public); calls up at today's price; a day
 *              streak counted from calls and fills; calls and copies from `/traders/:wallet`;
 *   tabs       Positions, Calls, Crews and Strategies, each with its own empty and error state;
 *   rail       yours: your recorded value over a range. Theirs: their record in words and the crews you share.
 *
 * Nobody else's money is recorded by the server, so another person's page has no net worth rather than a guess.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { ValueChart } from "@/components/ValueChart";
import { VenueLogo } from "@/components/VenueLogo";
import { Age, Badge, Change, CopyButton, Empty, Failure, Skeleton, Tabs, TokenAvatar, cx } from "@/components/ui";
import { callMove, callTitle } from "@/lib/crew";
import { pct, price, signedUsd, usd } from "@/lib/format";
import {
  byAuthor,
  dayStreak,
  fromVenue,
  personName,
  personSub,
  plural,
  positionHref,
  traderRecord,
  type PositionView,
  type Profile,
  type TraderProfile,
} from "@/lib/social";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { social, type Listing } from "./api";
import { FollowButtons, PersonAvatar, PillLink, RoundIcon, RowsSkeleton, StatTile, useLivePrices } from "./parts";

type Tab = "positions" | "calls" | "crews" | "strategies";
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

export function ProfileView({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const profile = useApi<Profile | null>(isMe ? "profile:me" : `social:person:${wallet}`, () => (isMe ? xorr.profile().then((p) => ({ ...p, wallet: p.wallet ?? wallet })) : social.person(wallet)), { staleMs: 30_000 });
  const trader = useApi(`social:trader:${wallet}`, () => social.trader(wallet), { staleMs: 30_000 });
  const fills = useApi(isMe ? "fills" : null, xorr.fills, { staleMs: 30_000 });
  const realised = useApi(isMe ? "pnl:realised" : null, xorr.realised, { staleMs: 30_000 });
  const perps = useOpenPerps(wallet);
  const requests = useApi(isMe ? "social:requests" : null, social.requests, { staleMs: 30_000 });
  const asks = requests.data?.requests.length ?? 0;
  const nowOf = useLivePrices();
  const [tab, setTab] = useState<Tab>("positions");

  const p = profile.data ?? null;
  const t = trader.data ?? null;
  const name = personName(p, wallet);
  const record = useMemo(() => (t ? traderRecord(t.calls, nowOf) : null), [t, nowOf]);
  const streak = useMemo(() => dayStreak([...(t?.calls.map((m) => m.createdAt) ?? []), ...(fills.data?.fills.map((f) => f.landedAt) ?? [])]), [t, fills.data]);
  const caller = t?.crews.some((c) => c.role === "caller" || c.role === "owner") ?? false;
  const openPnl = perps.data?.rows.length ? perps.data.rows.reduce((s, r) => s + (r.pnlUsd ?? 0), 0) : null;
  const loadingIdentity = profile.loading && !profile.data;
  const nobody = !isMe && profile.data === null && trader.data === null && !trader.loading && !profile.loading;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        {/* Banner and identity */}
        <div className="relative h-[132px] overflow-hidden rounded-panel bg-raise sm:h-[184px]">
          <img src="/art/scenes/profile-banner.png" alt="" className="absolute inset-0 m-auto h-[92%] w-[92%] object-contain" draggable={false} />
        </div>
        <div className="flex items-end justify-between gap-3 px-1 sm:px-4">
          <div className="relative z-10 -mt-11 sm:-mt-14">
            {loadingIdentity ? (
              <span className="skeleton block h-[88px] w-[88px] rounded-full sm:h-[120px] sm:w-[120px]" />
            ) : (
              <span className="block sm:hidden">
                <PersonAvatar wallet={wallet} avatar={p?.avatar} size={88} ring={4} />
              </span>
            )}
            {!loadingIdentity && (
              <span className="hidden sm:block">
                <PersonAvatar wallet={wallet} avatar={p?.avatar} size={120} ring={5} />
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 pt-3">
            {isMe ? (
              <PillLink href="/profile/edit" kind="grey" icon="settings">
                Edit profile
              </PillLink>
            ) : nobody ? null : (
              <FollowButtons wallet={wallet} />
            )}
            <ShareButton wallet={wallet} name={name} handle={p?.handle ?? null} />
          </div>
        </div>

        <div className="mt-3 px-1 sm:px-4">
          {loadingIdentity ? (
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-3.5 w-36" />
            </div>
          ) : (
            <>
              <h1 className="truncate text-[24px] font-semibold leading-tight tracking-[-0.02em]">{name}</h1>
              <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-mute">
                <span className="num truncate">{personSub(p, wallet)}</span>
                <CopyButton value={wallet} label="Copy wallet address" className="h-6 w-6 justify-center" />
                <a href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer" aria-label="Open the wallet on Solscan" className="inline-flex h-6 w-6 items-center justify-center text-mute hover:text-ink">
                  <Icon name="external" size={12} />
                </a>
              </div>
            </>
          )}
          {p?.bio ? (
            <p className="mt-3 max-w-[560px] whitespace-pre-line text-[14px] leading-relaxed text-ink-2">{p.bio}</p>
          ) : isMe && !loadingIdentity && !p?.handle ? (
            <p className="mt-3 text-[13px] text-faint">
              Pick a name and a handle so people can find you.{" "}
              <Link href="/profile/edit" className="text-peri hover:underline">
                Edit profile
              </Link>
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-mute">
            {streak > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <img src="/art/scenes/streak.png" alt="" width={18} height={18} className="h-[18px] w-[18px] object-contain" />
                <span className="text-ink-2">{plural(streak, "day")} streak</span>
              </span>
            )}
            {caller && <Badge tone="peri">Caller</Badge>}
            {isMe && asks > 0 && (
              <Link href="/inbox?tab=requests" className="inline-flex h-6 items-center gap-1.5 rounded-full bg-peri-tint px-2.5 text-[12px] font-medium text-peri hover:bg-peri/25">
                <Icon name="users" size={12} />
                {asks === 1 ? "1 follow request" : `${asks} follow requests`}
              </Link>
            )}
            {!isMe && t?.isMe && <Badge>You</Badge>}
            {t?.since && (
              <span className="inline-flex items-center gap-1.5">
                <Icon name="history" size={13} />
                In crews since {new Date(t.since).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
              </span>
            )}
            {t && (
              <span className="inline-flex items-center gap-1.5">
                <Icon name="users" size={13} />
                <span>
                  <b className="font-semibold text-ink">{t.stats.copiers}</b> {t.stats.copiers === 1 ? "copier" : "copiers"}
                </span>
              </span>
            )}
          </div>
        </div>

        {nobody ? (
          <Empty
            art="search"
            title="Nobody you can see trades from this wallet yet"
            detail="No profile is set on it, and it has no calls or crews you can open. Positions on Solana venues are still public; they are listed below if it has any."
            className="mt-4"
          />
        ) : null}
        {profile.error && !profile.data ? <Failure error={profile.error} onRetry={profile.reload} compact className="mx-1 mt-4 sm:mx-4" /> : null}

        {/* The record: only figures a source gave */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
          {isMe ? (
            <StatTile
              label="P&L"
              loading={realised.loading && !realised.data}
              value={realised.data ? signedUsd(realised.data.total) : "—"}
              tone={realised.data ? (realised.data.total > 0 ? "up" : realised.data.total < 0 ? "down" : "ink") : "mute"}
              sub={realised.error ? "Didn’t load" : "Realised, all time"}
            />
          ) : (
            <StatTile
              label="Open P&L"
              loading={perps.loading && !perps.data}
              value={openPnl == null ? "—" : signedUsd(openPnl)}
              tone={openPnl == null ? "mute" : openPnl > 0 ? "up" : openPnl < 0 ? "down" : "ink"}
              sub={perps.error ? "Didn’t load" : openPnl == null ? "No open perps" : "Open perps, live"}
            />
          )}
          <StatTile
            label="Win rate"
            loading={trader.loading && !trader.data}
            value={record?.winRate != null ? `${Math.round(record.winRate)}%` : "—"}
            tone={record?.winRate != null ? (record.winRate >= 50 ? "up" : "down") : "mute"}
            sub={record && record.priced ? `${record.up}/${record.priced} calls up now` : "No call priced yet"}
            title="Of their calls that can be priced now, the share in the caller's favour at today's price"
          />
          <StatTile label="Streak" value={streak} sub={streak === 1 ? "Day" : "Days in a row"} art="/art/scenes/streak.png" />
          <StatTile label="Calls" loading={trader.loading && !trader.data} value={t ? t.stats.calls : "—"} tone={t ? "ink" : "mute"} sub={t ? `In ${plural(t.stats.crews, "crew")}` : "None you can see"} />
          <StatTile
            label="Copies"
            loading={trader.loading && !trader.data}
            value={t ? t.stats.copies : "—"}
            tone={t ? "ink" : "mute"}
            sub={t ? plural(t.stats.copiers, "copier") : "None yet"}
          />
        </div>
        {trader.error && !trader.data ? <Failure error={trader.error} onRetry={trader.reload} compact className="mt-2" /> : null}

        {/* Tabs */}
        <div className="scroll mt-5 overflow-x-auto border-b border-line">
          <Tabs
            kind="underline"
            value={tab}
            onChange={setTab}
            items={[
              { value: "positions", label: `Positions${perps.data?.rows.length ? ` ${perps.data.rows.length}` : ""}` },
              { value: "calls", label: `Calls${t ? ` ${t.stats.calls}` : ""}` },
              { value: "crews", label: `Crews${t ? ` ${t.crews.length}` : ""}` },
              { value: "strategies", label: "Strategies" },
            ]}
          />
        </div>
        <div className="mt-2 rounded-panel bg-panel">
          {tab === "positions" ? (
            <Positions wallet={wallet} isMe={isMe} perps={perps} />
          ) : tab === "calls" ? (
            <Calls trader={trader} isMe={isMe} nowOf={nowOf} />
          ) : tab === "crews" ? (
            <Crews trader={trader} isMe={isMe} />
          ) : (
            <Strategies wallet={wallet} isMe={isMe} />
          )}
        </div>
      </div>

      {/* Rail */}
      <aside className="min-w-0 space-y-3">
        {isMe ? <NetWorth /> : null}
        <RecordCard record={record} trader={t} loading={trader.loading && !trader.data} isMe={isMe} />
        {!isMe && t && t.crews.length > 0 ? (
          <section className="rounded-panel bg-panel p-1.5">
            <h2 className="px-2.5 pb-1 pt-2.5 text-[13px] font-semibold">In {plural(t.crews.length, "crew")}</h2>
            {t.crews.slice(0, 4).map((c) => (
              <Link key={c.id} href={`/crews?crew=${encodeURIComponent(c.id)}`} className="flex min-h-[52px] items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors hover:bg-white/[0.04]">
                <CrewCrest name={c.name} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{c.name}</span>
                  <span className="block truncate text-[11px] text-mute">
                    {c.role === "owner" ? "Owner" : c.role === "caller" ? "Caller" : "Member"} · {plural(c.memberCount, "member")}
                  </span>
                </span>
                {c.mine ? <Badge tone="peri">You’re in</Badge> : null}
              </Link>
            ))}
          </section>
        ) : null}
        {!isMe && !nobody ? (
          <section className="flex items-center gap-3 rounded-panel bg-panel p-4">
            <img src="/art/scenes/follow.png" alt="" width={48} height={48} className="h-12 w-12 object-contain" />
            <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-mute">Follow to see their calls first. A follow either of you accepts opens messages.</p>
          </section>
        ) : null}
        {isMe ? (
          <div className="rounded-panel bg-panel p-1.5">
            {[
              { href: "/inbox", glass: "chat", label: "Inbox", sub: "Messages, notifications and requests" },
              { href: "/leaderboard", glass: "star", label: "Top callers", sub: "Ranked by copies in public crews" },
              { href: "/safety", glass: "shield", label: "Safety", sub: "Your agent's limits and the kill switch" },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="flex min-h-[52px] items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors hover:bg-white/[0.04]">
                <img src={`/art/icons/${l.glass}.png`} alt="" width={26} height={26} className="h-[26px] w-[26px] object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{l.label}</span>
                  <span className="block truncate text-[11px] text-mute">{l.sub}</span>
                </span>
                <Icon name="chevronRight" size={15} className="text-faint" />
              </Link>
            ))}
          </div>
        ) : null}
      </aside>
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

/** Your recorded value and its line over a range, as Portfolio draws it. Yours only: nobody else's is recorded. */
function NetWorth() {
  const [range, setRange] = useState<Range>("1M");
  const h = useApi(`social:history:${range}`, () => xorr.history(range), { staleMs: 60_000 });
  const points = (h.data?.points ?? []).filter((x) => Number.isFinite(x.totalUsd));
  const first = points[0]?.totalUsd;
  const last = points.at(-1)?.totalUsd;
  const change = first != null && last != null && points.length >= 2 ? last - first : null;
  return (
    <section className="rounded-panel bg-panel p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[12px] text-mute">Net worth</div>
          <div className="num mt-0.5 text-[24px] font-semibold tracking-[-0.02em]">{h.loading && !h.data ? <Skeleton className="h-7 w-28" /> : last == null ? "—" : usd(last)}</div>
          {change != null && (
            <Change value={change} className="text-[12px] font-medium">
              {signedUsd(change)}
              {first ? ` (${pct((change / first) * 100)})` : ""}
            </Change>
          )}
        </div>
        <Tabs kind="pill" value={range} onChange={setRange} items={["1D", "1W", "1M", { value: "ALL", label: "All" }]} />
      </div>
      <div className="mt-3">
        {h.error ? (
          <Failure error={h.error} onRetry={h.reload} compact />
        ) : h.loading && !h.data ? (
          <Skeleton className="h-[140px] w-full rounded-[12px]" />
        ) : points.length >= 2 && points.some((x) => x.totalUsd > 0) ? (
          <ValueChart points={points} className="h-[140px] w-full overflow-hidden rounded-[12px]" />
        ) : (
          <p className="rounded-[12px] bg-bg/40 px-3 py-6 text-center text-[12px] leading-relaxed text-mute">No value recorded yet. The server records it every 15 minutes once you hold something.</p>
        )}
      </div>
    </section>
  );
}

function RecordCard({ record, trader, loading, isMe }: { record: ReturnType<typeof traderRecord> | null; trader: { calls: unknown[]; stats: { copies: number; copiers: number } } | null; loading: boolean; isMe: boolean }) {
  return (
    <section className="rounded-panel bg-panel p-4">
      <div className="flex items-center gap-2">
        <img src="/art/scenes/leaderboard.png" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
        <div>
          <h2 className="text-[13px] font-semibold">{isMe ? "Your record" : "Their record"}</h2>
          <p className="text-[11px] text-mute">Calls at today’s price, live</p>
        </div>
      </div>
      {loading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : !trader ? (
        <p className="mt-3 text-[12px] leading-relaxed text-mute">{isMe ? "Post a call in a crew and its move since you called it shows here." : "No calls in a crew you can see."}</p>
      ) : (
        <dl className="mt-3 divide-y divide-line text-[13px]">
          <div className="flex items-center justify-between py-2">
            <dt className="text-mute">Calls up now</dt>
            <dd className="num font-medium">{record && record.priced ? `${record.up} of ${record.priced}` : "—"}</dd>
          </div>
          <div className="flex items-center justify-between py-2">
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
          <div className="flex items-center justify-between py-2">
            <dt className="text-mute">Copied</dt>
            <dd className="num font-medium">
              {plural(trader.stats.copies, "time")} · {plural(trader.stats.copiers, "person", "people")}
            </dd>
          </div>
        </dl>
      )}
      <p className="mt-2 text-[11px] leading-snug text-faint">No outcome is stored: a call that was right last week and is under water now reads as under water.</p>
    </section>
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
        {rows.map((r) => (
          <li key={`${r.venue}:${r.market}:${r.rawSide}`}>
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
        {stocks.map((h) => (
          <li key={h.symbol}>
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
        <Empty art="empty-positions" title={isMe ? "Nothing open right now" : "No open perps on this wallet"} detail="Open perps are read from each Solana venue by wallet; they are public on-chain." action={isMe ? { label: "Find a market", href: "/" } : undefined} />
      ) : null}
      {perps.data?.failed.length ? <p className="border-t border-line px-4 py-2.5 text-[11px] text-faint">{perps.data.failed.join(", ")} didn’t answer</p> : null}
      {perps.error ? <Failure error={perps.error} onRetry={perps.reload} /> : null}
    </div>
  );
}

function Calls({ trader, isMe, nowOf }: { trader: TraderRead; isMe: boolean; nowOf: ReturnType<typeof useLivePrices> }) {
  const t = trader.data;
  if (trader.loading && !t) return <RowsSkeleton rows={3} mark={32} />;
  if (trader.error && !t) return <Failure error={trader.error} onRetry={trader.reload} />;
  if (!t || !t.calls.length)
    return (
      <Empty
        art="crew"
        title={isMe ? "You have not posted a call in a crew yet" : "No calls you can see"}
        detail="Calls are a market, a side and a size posted in a crew. Each one here shows its move since it was called, at today's price."
        action={isMe ? { label: "Open Crews", href: "/crews" } : undefined}
      />
    );
  return (
    <ul className="divide-y divide-line">
      {t.calls.map((m) => {
        const call = m.call!;
        const move = callMove(call, nowOf(call));
        const buy = BUYS.includes(call.side);
        return (
          <li key={m.id}>
            <Link href={call.kind === "predict" ? "/predict" : `/m/${call.kind}/${encodeURIComponent(call.market)}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
              <span className={cx("inline-flex h-7 min-w-[52px] items-center justify-center rounded-full bg-chip px-2 text-[11px] font-semibold uppercase", buy ? "text-up" : "text-down")}>{call.side}</span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[14px] font-semibold">{callTitle(call).replace(/^\S+\s/, "")}</span>
                  {call.venue && <VenueLogo venue={call.venue} size={14} round />}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-mute">
                  <CrewCrest name={m.crew.name} size={14} />
                  <span className="truncate">
                    {m.crew.name} · <Age at={m.createdAt} /> ago · entry {price(call.entryPrice)}
                    {m.copyCount ? ` · ${plural(m.copyCount, "copy", "copies")}` : ""}
                  </span>
                </span>
              </span>
              {move == null ? (
                <span className="text-[12px] text-mute" title="No live price for this market right now">—</span>
              ) : (
                <span className="text-right">
                  <Change value={move} className="block text-[14px] font-semibold">
                    {pct(move)}
                  </Change>
                  <span className="text-[11px] text-faint">since called</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Crews({ trader, isMe }: { trader: TraderRead; isMe: boolean }) {
  const t = trader.data;
  if (trader.loading && !t) return <RowsSkeleton rows={2} />;
  if (trader.error && !t) return <Failure error={trader.error} onRetry={trader.reload} />;
  if (!t || !t.crews.length)
    return <Empty art="crew" title={isMe ? "You are not in a crew yet" : "No crews you can see"} detail="Crews chat and post calls. Public crews are open to anyone." action={{ label: "Find a crew", href: "/crews" }} />;
  return (
    <ul className="divide-y divide-line">
      {t.crews.map((c) => (
        <li key={c.id}>
          <Link href={`/crews?crew=${encodeURIComponent(c.id)}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
            <CrewCrest name={c.name} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{c.name}</span>
              <span className="block truncate text-[12px] text-mute">
                {c.role === "owner" ? "Owner" : c.role === "caller" ? "Caller" : "Member"} · {plural(c.memberCount, "member")}
                {c.privacy === "invite" ? " · invite only" : ""} · joined <Age at={c.joinedAt} /> ago
              </span>
            </span>
            {c.mine && !isMe ? <Badge tone="peri">You’re in</Badge> : null}
            <Icon name="chevronRight" size={15} className="text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const VERDICT: Record<string, { label: string; tone: "peri" | "mute" | "warn" }> = {
  robust: { label: "Robust", tone: "peri" },
  fragile: { label: "Fragile", tone: "mute" },
  luck: { label: "Likely luck", tone: "warn" },
};

function Strategies({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const listed = useApi("social:listings", social.listings, { staleMs: 60_000 });
  const mine: Listing[] = useMemo(() => byAuthor(listed.data?.strategies ?? [], wallet, isMe), [listed.data, wallet, isMe]);
  if (listed.loading && !listed.data) return <RowsSkeleton rows={2} mark={32} />;
  if (listed.error && !listed.data) return <Failure error={listed.error} onRetry={listed.reload} />;
  if (!mine.length)
    return (
      <Empty
        art="strategy-market"
        title={isMe ? "You have not listed a strategy" : "No strategies listed by this wallet"}
        detail="The Strategy Market lists each strategy with its record since listing and a luck verdict."
        action={{ label: "Browse strategies", href: "/strategies" }}
      />
    );
  return (
    <ul className="divide-y divide-line">
      {mine.map((s) => {
        const v = VERDICT[s.luck?.verdict ?? ""];
        const ret = s.forward?.returnPct;
        return (
          <li key={s.id}>
            <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
              <TokenAvatar name={s.instrument.label} size={38} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[14px] font-semibold">{s.title}</span>
                  {v && <Badge tone={v.tone}>{v.label}</Badge>}
                </span>
                <span className="block truncate text-[12px] text-mute">
                  {s.instrument.label}
                  {s.side ? ` · ${s.side}` : ""}
                  {s.timeframe ? ` · ${s.timeframe}` : ""} · {plural(s.subscribers, "subscriber")}
                </span>
              </span>
              <span className="text-right">
                {ret == null ? (
                  <span className="text-[12px] text-mute">—</span>
                ) : (
                  <Change value={ret} className="block text-[14px] font-semibold">
                    {pct(ret)}
                  </Change>
                )}
                <span className="text-[11px] text-faint">since listed</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

