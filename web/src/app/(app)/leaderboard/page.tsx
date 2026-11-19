"use client";
/**
 * Top callers, `/leaderboard` (2026-11-19): the phone's `app/crew/leaderboard.tsx` and `src/crew/LeaderList.tsx`, laid out
 * the way Hyperliquid and Polymarket lay out theirs: the podium first (second, first raised, third, with the gold, silver
 * and bronze glass medals), then a searchable table, with your own standing beside it.
 *
 * Ranked by the server (`GET /crews/leaderboard`): how many times each caller's calls in public crews were copied, then
 * how many calls. A podium place nobody holds is an open spot, never a made-up caller.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Change, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { Page, PageHead, PersonAvatar, PillLink, RowsSkeleton, rise, useLivePrices } from "@/components/social/parts";
import { useAuth } from "@/lib/auth";
import { pct } from "@/lib/format";
import { leaderRows, personName, personSub, plural, podium, traderRecord, type Leader, type LeaderSort, type Profile } from "@/lib/social";
import { useApi } from "@/lib/useApi";

const MEDAL = { 1: "medal-gold", 2: "medal-silver", 3: "medal-bronze" } as const;
const STEP = { 1: "h-[92px] sm:h-[112px]", 2: "h-[64px] sm:h-[80px]", 3: "h-[48px] sm:h-[60px]" } as const;
/** The podium rises third, then second, then first; each medal pops once its step has landed. */
const DELAY = { 3: 0, 2: 140, 1: 280 } as const;

function usePerson(wallet: string) {
  return useApi<Profile | null>(`social:person:${wallet}`, () => social.person(wallet), { staleMs: 300_000 }).data ?? null;
}

function PodiumPlace({ place, leader, me }: { place: 1 | 2 | 3; leader: Leader | undefined; me: string | null }) {
  const first = place === 1;
  const size = first ? 84 : 64;
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center justify-end">
      {leader ? <PodiumPerson leader={leader} place={place} size={size} me={me} /> : (
        <div className="sx-fade flex flex-col items-center gap-1.5 pb-3" style={{ animationDelay: `${DELAY[place] + 220}ms` }} aria-label={`Rank ${place} is open`}>
          <span className="rounded-full border-[1.5px] border-dashed border-white/25" style={{ width: size, height: size }} />
          <span className="mt-1 text-[13px] font-medium text-faint">Open spot</span>
          <span className="text-[11px] text-faint">Get a call copied</span>
        </div>
      )}
      <div className={cx("sx-step flex w-full items-start justify-center rounded-t-[14px] pt-2", STEP[place], first ? "bg-raise" : "bg-white/[0.035]")} style={{ animationDelay: `${DELAY[place]}ms` }}>
        <span className={cx("num text-[22px] font-bold", first ? "text-[#e8c64a]" : "text-mute")}>{place}</span>
      </div>
    </div>
  );
}

function PodiumPerson({ leader, place, size, me }: { leader: Leader; place: 1 | 2 | 3; size: number; me: string | null }) {
  const p = usePerson(leader.wallet);
  const name = personName(p, leader.wallet);
  return (
    <Link
      href={`/u/${leader.wallet}`}
      aria-label={`Rank ${place}, ${name}, ${plural(leader.copies, "copy", "copies")}. Open their profile`}
      className="sx-fade sx-lift group flex w-full min-w-0 flex-col items-center gap-1 rounded-[14px] px-1 pb-3 pt-1 hover:bg-white/[0.03]"
      style={{ animationDelay: `${DELAY[place] + 220}ms` }}
    >
      <span className="relative">
        <PersonAvatar wallet={leader.wallet} avatar={p?.avatar} size={size} className={place === 1 ? "shadow-[0_0_0_3px_rgb(232_198_74/0.55)]" : undefined} />
        <img src={`/art/icons/${MEDAL[place]}.png`} alt="" width={place === 1 ? 38 : 32} height={place === 1 ? 38 : 32} className="sx-pop absolute -bottom-2 -right-3 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.5)]" style={{ width: place === 1 ? 38 : 32, height: place === 1 ? 38 : 32, animationDelay: `${DELAY[place] + 420}ms` }} />
      </span>
      <span className="mt-2 flex max-w-full items-center gap-1">
        <span className="truncate text-[14px] font-semibold group-hover:text-white">{name}</span>
        {me === leader.wallet && <span className="shrink-0 rounded bg-peri-tint px-1 text-[10px] font-semibold text-peri">You</span>}
      </span>
      <span className="num text-[12px] text-mute">{plural(leader.copies, "copy", "copies")}</span>
      <span className="num text-[11px] text-faint">{plural(leader.calls, "call")}</span>
    </Link>
  );
}

function LeaderRow({ l, me, nowOf, i }: { l: Leader; me: string | null; nowOf: ReturnType<typeof useLivePrices>; i: number }) {
  const p = usePerson(l.wallet);
  const trader = useApi(`social:trader:${l.wallet}`, () => social.trader(l.wallet), { staleMs: 60_000 });
  const rec = trader.data ? traderRecord(trader.data.calls, nowOf) : null;
  const name = personName(p, l.wallet);
  const mine = me === l.wallet;
  return (
    <li {...rise(i)}>
      <Link
        href={`/u/${l.wallet}`}
        className={cx(
          "grid min-h-[60px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.03] sm:grid-cols-[48px_minmax(0,1fr)_72px_72px_minmax(96px,120px)_88px]",
          mine && "bg-peri-tint/50",
        )}
      >
        <span className={cx("num text-[14px] font-semibold", l.rank <= 3 ? "text-ink" : "text-mute")}>
          {l.rank <= 3 ? <img src={`/art/icons/${MEDAL[l.rank as 1 | 2 | 3]}.png`} alt={`Rank ${l.rank}`} width={24} height={24} className="h-6 w-6 object-contain" /> : l.rank}
        </span>
        <span className="flex min-w-0 items-center gap-3">
          <PersonAvatar wallet={l.wallet} avatar={p?.avatar} size={36} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-medium">{name}</span>
              {mine && <span className="shrink-0 rounded bg-peri-tint px-1 text-[10px] font-semibold text-peri">You</span>}
            </span>
            <span className="num block truncate text-[12px] text-mute">
              {personSub(p, l.wallet)}
              <span className="sm:hidden"> · {plural(l.calls, "call")}</span>
            </span>
          </span>
        </span>
        <span className="num hidden text-right text-[13px] text-ink-2 sm:block">{l.calls.toLocaleString("en-US")}</span>
        <span className="num hidden text-right text-[13px] text-ink-2 sm:block">{l.crews.toLocaleString("en-US")}</span>
        <span className="hidden text-right sm:block">
          {trader.loading && !trader.data ? (
            <Skeleton className="ml-auto h-3.5 w-12" />
          ) : rec && rec.priced ? (
            <span className="num text-[13px]">
              <span className="text-ink-2">
                {rec.up}/{rec.priced}
              </span>{" "}
              {rec.median != null && (
                <Change value={rec.median} className="text-[12px]">
                  {pct(rec.median, 1)}
                </Change>
              )}
            </span>
          ) : (
            <span className="text-[12px] text-faint" title="None of their calls has a live price right now">
              —
            </span>
          )}
        </span>
        <span className="text-right">
          <span className="num block text-[14px] font-semibold">{l.copies.toLocaleString("en-US")}</span>
          <span className="text-[11px] text-faint sm:hidden">copies</span>
        </span>
      </Link>
    </li>
  );
}

export default function LeaderboardPage() {
  const { address } = useAuth();
  const leaders = useApi("social:leaders", social.leaders, { refreshMs: 60_000 });
  const nowOf = useLivePrices();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<LeaderSort>("copies");
  const all = useMemo(() => leaders.data?.leaders ?? [], [leaders.data]);
  const rows = useMemo(() => leaderRows(all, q, sort), [all, q, sort]);
  const top = podium(all);
  const mine = all.find((l) => l.wallet === address);

  return (
    <Page width={1180}>
      <PageHead title="Top callers" sub="Most copied callers in public crews" />
      <div className="mt-2 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {/* The podium */}
          <section className="relative overflow-hidden rounded-panel bg-panel px-3 pt-5 sm:px-8">
            <img src="/art/scenes/leaderboard.png" alt="" width={120} height={120} className="pointer-events-none absolute -right-2 -top-2 hidden h-[120px] w-[120px] object-contain opacity-90 md:block" />
            {leaders.error && !leaders.data ? (
              <Failure error={leaders.error} onRetry={leaders.reload} />
            ) : !leaders.data ? (
              <div className="flex items-end gap-3 pb-0" aria-busy="true">
                {[64, 92, 48].map((h, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-2">
                    <span className="skeleton block h-16 w-16 rounded-full" />
                    <Skeleton className="h-3.5 w-20" />
                    <span className="skeleton block w-full rounded-t-[14px]" style={{ height: h }} />
                  </div>
                ))}
              </div>
            ) : all.length === 0 ? (
              <Empty art="leaderboard" title="No callers ranked yet" detail="The first call someone copies tops the board." action={{ label: "Find a crew", href: "/crews" }} />
            ) : (
              <div className="mx-auto flex max-w-[560px] items-end gap-2 sm:gap-4">
                <PodiumPlace place={2} leader={top[0]} me={address} />
                <PodiumPlace place={1} leader={top[1]} me={address} />
                <PodiumPlace place={3} leader={top[2]} me={address} />
              </div>
            )}
          </section>

          {/* The table */}
          <section className="overflow-hidden rounded-panel bg-panel">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <label className="flex h-10 min-w-0 flex-1 basis-[220px] items-center gap-2 rounded-full bg-raise px-3.5 text-mute focus-within:ring-2 focus-within:ring-peri/50">
                <Icon name="search" size={15} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by wallet" aria-label="Search callers by wallet" className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
              </label>
              <Tabs
                kind="pill"
                value={sort}
                onChange={setSort}
                items={[
                  { value: "copies", label: "Copies" },
                  { value: "calls", label: "Calls" },
                  { value: "crews", label: "Crews" },
                ]}
              />
            </div>
            <div className="hidden grid-cols-[48px_minmax(0,1fr)_72px_72px_minmax(96px,120px)_88px] gap-3 border-b border-line px-4 py-2 text-[11px] font-medium text-mute sm:grid">
              <span>Rank</span>
              <span>Caller</span>
              <span className={cx("text-right", sort === "calls" && "text-ink")}>Calls</span>
              <span className={cx("text-right", sort === "crews" && "text-ink")}>Crews</span>
              <span className="text-right" title="Calls in profit at today's price">
                Up now
              </span>
              <span className={cx("text-right", sort === "copies" && "text-ink")}>Copies</span>
            </div>
            {leaders.error && !leaders.data ? null : !leaders.data ? (
              <RowsSkeleton rows={5} mark={36} />
            ) : rows.length ? (
              <ul className="divide-y divide-line">
                {rows.map((l, i) => (
                  <LeaderRow key={l.userId} i={i} l={l} me={address} nowOf={nowOf} />
                ))}
              </ul>
            ) : all.length ? (
              <p className="px-4 py-8 text-center text-[13px] text-mute">No caller’s wallet matches “{q.trim()}”.</p>
            ) : (
              <p className="px-4 py-8 text-center text-[13px] text-mute">The table fills as calls in public crews are copied.</p>
            )}
            <p className="border-t border-line px-4 py-2.5 text-[11px] text-faint">
              Ranked by copies, then calls. {leaders.data ? `${plural(all.length, "caller")} ranked.` : ""} Invite-only crews stay out of it.
            </p>
          </section>
        </div>

        <aside className="min-w-0 space-y-3">
          <section className="rounded-panel bg-panel p-4">
            <h2 className="text-[13px] font-semibold">Your standing</h2>
            {!leaders.data ? (
              <Skeleton className="mt-3 h-12 w-full" />
            ) : mine ? (
              <Link href={`/u/${mine.wallet}`} className="sx-lift mt-3 flex items-center gap-3 rounded-[12px] bg-raise px-3 py-2.5 hover:bg-[#24222c]">
                <span className="num text-[22px] font-bold">#{mine.rank}</span>
                <span className="min-w-0 flex-1 text-[12px] text-mute">
                  {plural(mine.copies, "copy", "copies")} · {plural(mine.calls, "call")} · {plural(mine.crews, "crew")}
                </span>
                <Icon name="chevronRight" size={15} className="text-faint" />
              </Link>
            ) : (
              <p className="mt-2 text-[12px] leading-relaxed text-mute">Not ranked yet. Post a call in a public crew. One copy puts you on the board.</p>
            )}
          </section>
          <section className="rounded-panel bg-panel p-4">
            <h2 className="text-[13px] font-semibold">How the board works</h2>
            <ul className="mt-2 space-y-2 text-[12px] leading-relaxed text-mute">
              <li className="flex gap-2">
                <img src="/art/icons/medal-gold.png" alt="" width={18} height={18} className="mt-px h-[18px] w-[18px] shrink-0 object-contain" />A copy is someone taking the same trade, at their own size.
              </li>
              <li className="flex gap-2">
                <img src="/art/icons/chat.png" alt="" width={18} height={18} className="mt-px h-[18px] w-[18px] shrink-0 object-contain" />Only public crews count.
              </li>
              <li className="flex gap-2">
                <img src="/art/icons/pulse.png" alt="" width={18} height={18} className="mt-px h-[18px] w-[18px] shrink-0 object-contain" />Up now shows calls in profit at today’s price.
              </li>
            </ul>
            <PillLink href="/crews" kind="grey" className="mt-3 w-full">
              Browse public crews
            </PillLink>
          </section>
        </aside>
      </div>
    </Page>
  );
}
