"use client";
/**
 * A club's info pane, Telegram Desktop's right column (2026-11-21): the crest and name, what it trades, its record from
 * every call it posted (calls, copies, how many are up at today's price, the best), the invite link, the pinned call,
 * the members with their roles, and leaving. The record is read from the club's whole history (`clubCalls`).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { PersonAvatar } from "@/components/social/parts";
import { Change, CopyButton, Skeleton, cx } from "@/components/ui";
import { callMove, callStats } from "@/lib/crew";
import { describe } from "@/lib/errors";
import { pct, price } from "@/lib/format";
import { personName } from "@/lib/social";
import type { CrewDetail } from "@/lib/types";
import { load, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { AgentBadge, AgentMascot, agentHref } from "./AgentMascot";
import { chat, clubCalls } from "./api";
import { SidePill } from "./CallCard";
import { Glyph } from "./glyphs";
import { usePeople } from "./people";
import type { ClubMessage } from "./types";

export function ClubInfo({
  crew,
  detail,
  pinned,
  me,
  nowOf,
  onClose,
  onJump,
}: {
  crew: string;
  detail: { data?: CrewDetail; error?: unknown; reload: () => void };
  pinned: ClubMessage | null;
  me: string | null;
  nowOf: (kind: string, market: string) => number | null;
  onClose: () => void;
  onJump: (id: number) => void;
}) {
  const router = useRouter();
  const d = detail.data;
  const calls = useApi(d && (d.crew.privacy === "public" || d.myRole) ? `chat:calls:${crew}` : null, () => clubCalls(crew), { refreshMs: 60_000, staleMs: 30_000 });
  const people = usePeople(d?.members.map((m) => m.wallet) ?? []);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState<"leave" | "rotate" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stats = calls.data ? callStats(calls.data.calls, nowOf) : null;
  // The agents that have posted calls here, with how many and whose wallet runs them.
  const agents = useMemo(() => {
    const by = new Map<string, { agent: NonNullable<ClubMessage["agent"]>; calls: number; owner: string }>();
    for (const m of calls.data?.calls ?? []) {
      if (!m.agent) continue;
      const a = by.get(m.agent.id) ?? { agent: m.agent, calls: 0, owner: m.author.wallet };
      a.calls += 1;
      by.set(m.agent.id, a);
    }
    return [...by.values()].sort((a, b) => b.calls - a.calls);
  }, [calls.data]);
  const invite = code ?? d?.inviteCode ?? null;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = d ? (d.crew.privacy === "invite" ? (invite ? `${origin}/crews/${crew}?code=${invite}` : null) : `${origin}/crews/${crew}`) : null;

  async function leave() {
    setBusy("leave");
    setProblem(null);
    try {
      await chat.leave(crew);
      void load("crews:mine", () => xorr.crews("mine"));
      router.replace("/crews");
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(null);
    }
  }
  async function rotate() {
    setBusy("rotate");
    setProblem(null);
    try {
      setCode((await chat.rotateInvite(crew)).inviteCode);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(null);
    }
  }

  return (
    <aside
      aria-label="Club info"
      className="chat-rise absolute inset-y-0 right-0 z-30 flex w-[340px] max-w-full flex-col border-l border-line bg-panel shadow-[-12px_0_40px_rgba(0,0,0,0.5)] xl:static xl:z-auto xl:w-[320px] xl:shadow-none"
    >
      <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-line px-4">
        <span className="text-[15px] font-semibold">Club info</span>
        <button type="button" onClick={onClose} aria-label="Close club info" className="flex h-9 w-9 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="scroll min-h-0 flex-1 overflow-y-auto">
        {!d ? (
          <div className="flex flex-col items-center gap-3 p-6">
            <Skeleton className="h-20 w-20 rounded-full" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center px-5 pb-4 pt-6 text-center">
              <CrewCrest name={d.crew.name} size={84} />
              <p className="mt-3 text-[18px] font-semibold tracking-[-0.01em]">{d.crew.name}</p>
              <p className="text-[12.5px] text-mute">
                @{d.crew.handle} · {d.crew.privacy === "invite" ? "Invite only" : "Public"}
              </p>
              {d.crew.about && <p className="mt-2 text-[13px] leading-snug text-ink-2">{d.crew.about}</p>}
            </div>

            <Section title="Record">
              {calls.error && !calls.data ? (
                <p className="px-4 py-2 text-[12px] text-down">{describe(calls.error).detail}</p>
              ) : (
                <dl className="grid grid-cols-2 gap-px overflow-hidden">
                  <Stat label="Members" value={String(d.crew.memberCount)} />
                  <Stat label="Calls" value={String(d.crew.callCount)} />
                  <Stat label="Copies" value={stats ? String(stats.copies) : null} />
                  <Stat label="Up now" value={stats ? (stats.priced ? `${stats.up} of ${stats.priced}` : "—") : null} />
                  <Stat
                    label="Best call"
                    value={stats ? (stats.best == null ? "—" : <Change value={stats.best}>{pct(stats.best)}</Change>) : null}
                    wide
                  />
                </dl>
              )}
            </Section>

            {pinned && (
              <Section title="Pinned">
                <button type="button" onClick={() => onJump(pinned.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/[0.03]">
                  {pinned.call ? (
                    <>
                      <SidePill call={pinned.call} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{pinned.call.market}</span>
                      <span className="num text-right text-[12px]">
                        <span className="block text-mute">{price(pinned.call.entryPrice)}</span>
                        {(() => {
                          const mv = pinned.call.kind === "predict" ? null : callMove(pinned.call, nowOf(pinned.call.kind, pinned.call.market));
                          return <Change value={mv}>{mv == null ? "—" : pct(mv)}</Change>;
                        })()}
                      </span>
                    </>
                  ) : (
                    <span className="line-clamp-2 text-[13px] text-ink-2">{pinned.text}</span>
                  )}
                </button>
              </Section>
            )}

            {agents.length > 0 && (
              <Section title="Agents">
                <ul>
                  {agents.map(({ agent, calls: n, owner }) => (
                    <li key={agent.id}>
                      <Link href={agentHref(agent)} className="flex items-center gap-3 px-4 py-2 hover:bg-white/[0.03]">
                        <AgentMascot size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-medium">{agent.name}</span>
                            <AgentBadge />
                          </span>
                          <span className="block truncate text-[12px] text-mute">
                            {n} {n === 1 ? "call" : "calls"} · run by {owner === me ? "you" : personName(people.get(owner) ?? null, owner)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Invite link">
              {link ? (
                <div className="flex items-center gap-2 px-4 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-ink-2">
                    <Icon name="link" size={15} />
                  </span>
                  <span className="num min-w-0 flex-1 truncate text-[12.5px] text-ink-2" title={link}>
                    {link.replace(/^https?:\/\//, "")}
                  </span>
                  <CopyButton value={link} label="Copy invite link" />
                </div>
              ) : (
                <p className="px-4 py-2.5 text-[12.5px] text-faint">The owner shares this club’s invite</p>
              )}
              {d.myRole === "owner" && d.crew.privacy === "invite" && (
                <button type="button" disabled={busy === "rotate"} onClick={() => void rotate()} className="mx-4 mb-2 text-[12.5px] text-mute hover:text-ink disabled:opacity-50">
                  {busy === "rotate" ? "Making a new link…" : "Revoke and make a new link"}
                </button>
              )}
            </Section>

            <Section title={`${d.members.length} ${d.members.length === 1 ? "member" : "members"}`}>
              {d.members.length === 0 ? (
                <p className="px-4 py-2.5 text-[12.5px] text-faint">Members only</p>
              ) : (
                <ul>
                  {d.members.map((m) => {
                    const p = people.get(m.wallet) ?? null;
                    return (
                      <li key={m.userId}>
                        <Link href={`/u/${m.wallet}`} className="flex items-center gap-3 px-4 py-2 hover:bg-white/[0.03]">
                          <PersonAvatar wallet={m.wallet} avatar={p?.avatar ?? null} size={36} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium">{m.wallet === me ? "You" : personName(p, m.wallet)}</span>
                            <span className="num block truncate text-[12px] text-mute">{m.walletShort}</span>
                          </span>
                          {m.role !== "member" && <span className={cx("text-[11.5px] capitalize", m.role === "owner" ? "text-lavender" : "text-mute")}>{m.role}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            {d.myRole && !(d.myRole === "owner" && d.crew.memberCount > 1) && (
              <div className="px-4 pb-6 pt-3">
                {problem && <p className="mb-2 text-[12px] text-down">{problem}</p>}
                <button
                  type="button"
                  disabled={busy === "leave"}
                  onClick={() => void leave()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold text-down hover:bg-down/10 disabled:opacity-50"
                >
                  <Glyph name="door" size={17} />
                  {busy === "leave" ? "Leaving…" : d.myRole === "owner" ? "Close the club" : "Leave club"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-1.5">
      <h3 className="px-4 pb-1 pt-2 text-[12px] font-semibold text-mute">{title}</h3>
      {children}
    </section>
  );
}

function Stat({ label, value, wide }: { label: string; value: React.ReactNode | null; wide?: boolean }) {
  return (
    <div className={cx("px-4 py-2", wide && "col-span-2")}>
      <dt className="text-[12px] text-mute">{label}</dt>
      <dd className="num text-[16px] font-semibold text-ink">{value ?? <Skeleton className="mt-1 h-4 w-12" />}</dd>
    </div>
  );
}
