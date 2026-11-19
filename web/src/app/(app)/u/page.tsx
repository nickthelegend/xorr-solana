"use client";
/**
 * Find people, `/u` (2026-11-19): search traders by handle or name (`GET /people?q=`), with Follow and Message on each,
 * and the most copied callers from the real board while the box is empty. A search that finds nobody says so.
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Empty, Failure } from "@/components/ui";
import { social } from "@/components/social/api";
import { FollowButtons, Page, PageHead, PersonAvatar, RowsSkeleton, rise } from "@/components/social/parts";
import { useAuth } from "@/lib/auth";
import { personName, personSub, plural, type Profile } from "@/lib/social";
import { useApi } from "@/lib/useApi";

function PersonRow({ p, i, aside }: { p: Profile & { wallet: string }; i: number; aside?: string }) {
  const enter = rise(i);
  return (
    <li style={enter.style} className={enter.className}>
      <div className="flex min-h-[72px] items-center gap-3 px-4 py-3">
        <Link href={`/u/${p.wallet}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px]">
          <PersonAvatar wallet={p.wallet} avatar={p.avatar} size={48} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold">{personName(p, p.wallet)}</span>
            <span className="num block truncate text-[12px] text-mute">{personSub(p, p.wallet)}</span>
            {p.bio ? <span className="mt-0.5 block truncate text-[12px] text-ink-2">{p.bio}</span> : aside ? <span className="mt-0.5 block text-[12px] text-faint">{aside}</span> : null}
          </span>
        </Link>
        <FollowButtons wallet={p.wallet} size="sm" />
      </div>
    </li>
  );
}

function Suggested({ me }: { me: string | null }) {
  const leaders = useApi("social:leaders", social.leaders, { staleMs: 60_000 });
  const top = useMemo(() => (leaders.data?.leaders ?? []).filter((l) => l.wallet !== me).slice(0, 8), [leaders.data, me]);
  if (leaders.error && !leaders.data) return <Failure error={leaders.error} onRetry={leaders.reload} />;
  if (!leaders.data) return <RowsSkeleton rows={3} mark={48} />;
  if (!top.length) return <Empty art="follow" title="No one to suggest yet" detail="Callers show up here once their calls get copied." action={{ label: "Browse crews", href: "/crews" }} />;
  return (
    <ul className="divide-y divide-line">
      {top.map((l, i) => (
        <SuggestedRow key={l.userId} i={i} wallet={l.wallet} aside={`${plural(l.copies, "copy", "copies")} · ${plural(l.calls, "call")}`} />
      ))}
    </ul>
  );
}

function SuggestedRow({ wallet, i, aside }: { wallet: string; i: number; aside: string }) {
  const p = useApi<Profile | null>(`social:person:${wallet}`, () => social.person(wallet), { staleMs: 300_000 });
  return <PersonRow i={i} aside={aside} p={{ wallet, displayName: p.data?.displayName ?? null, handle: p.data?.handle ?? null, bio: p.data?.bio ?? null, avatar: p.data?.avatar ?? null }} />;
}

export default function FindPeoplePage() {
  const { address } = useAuth();
  const [q, setQ] = useState("");
  const [words, setWords] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setWords(q.trim().replace(/^@/, "")), 250);
    return () => clearTimeout(t);
  }, [q]);
  const found = useApi(words.length >= 2 ? `social:people:${words.toLowerCase()}` : null, () => social.search(words), { staleMs: 30_000 });
  const people = (found.data?.people ?? []).filter((p): p is Profile & { wallet: string } => !!p.wallet && p.wallet !== address);

  return (
    <Page width={880}>
      <PageHead title="Find people" sub="Search by name or @handle" />
      <label className="sx-fade mt-2 flex h-12 items-center gap-2.5 rounded-full bg-raise px-4 text-mute focus-within:ring-2 focus-within:ring-lavender/50">
        <Icon name="search" size={17} />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search traders"
          aria-label="Search traders by name or handle"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Clear the search" className="sx-press -mr-1 inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/5 hover:text-ink">
            <Icon name="close" size={15} />
          </button>
        )}
      </label>

      <section className="mt-4 overflow-hidden rounded-panel bg-panel">
        <div className="flex items-center justify-between px-4 pb-1 pt-4">
          <h2 className="text-[14px] font-semibold">{words.length >= 2 ? "People" : "Top callers to follow"}</h2>
          {words.length < 2 && (
            <Link href="/leaderboard" className="text-[12px] font-medium text-ink hover:underline">
              See the board
            </Link>
          )}
        </div>
        {words.length < 2 ? (
          <Suggested me={address} />
        ) : found.error && !found.data ? (
          <Failure error={found.error} onRetry={found.reload} />
        ) : !found.data ? (
          <RowsSkeleton rows={3} mark={48} />
        ) : people.length ? (
          <ul key={words} className="divide-y divide-line">
            {people.map((p, i) => (
              <PersonRow key={p.wallet} i={i} p={p} />
            ))}
          </ul>
        ) : (
          <Empty art="search" title={`No one matches “${words}”`} detail="Try the start of their handle." />
        )}
      </section>
    </Page>
  );
}
