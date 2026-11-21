"use client";
/**
 * A club's room (2026-11-21): the header (crest, name, members, who is online, calls, the info toggle), the pinned
 * call, the thread and the composer, with the club's info pane beside it. The room reads `/crews/:id/messages` and then
 * holds a read open (`?after=<last id>&wait=25&rx=<cursor>`), so new messages and reactions arrive as they happen.
 * Calls render as trade cards whose Copy opens the web's own ticket; a copy is recorded once its fill lands
 * (`copy.ts`). A call an agent posted carries the agent's mascot and an Agent badge.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { PersonAvatar } from "@/components/social/parts";
import { Button, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { callTitle, mergeMessages } from "@/lib/crew";
import { ApiError, describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { personName } from "@/lib/social";
import { load, prime, useApi } from "@/lib/useApi";
import { useAllRows, usePerps, usePriceLookup } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";
import { AgentBadge, AgentMascot, agentHref } from "./AgentMascot";
import { chat } from "./api";
import { CallCard, CopyTicket, SidePill } from "./CallCard";
import { ClubInfo } from "./ClubInfo";
import { Composer } from "./Composer";
import { useCopies } from "./copy";
import { markRead } from "./local";
import { usePeople } from "./people";
import { ShareTrade } from "./ShareTrade";
import { stickerById, type Sticker } from "./stickers";
import { Thread, type ThreadMsg, type Who } from "./Thread";
import type { ClubMessage, ClubSummary } from "./types";

type Pending = { key: string; body: { text: string } | { sticker: string }; at: number; replyTo: ClubMessage | null; failed?: string };

const MAX_TEXT = 500;
const msgId = (t: ThreadMsg) => Number(t.key.slice(1));

/** How a quoted or previewed message reads in one line: a call's title, a sticker's emoji, or its words. */
export function clubLine(m: { kind: string | null; text: string | null; call: ClubMessage["call"] }): string {
  if (m.call) return callTitle(m.call);
  if (m.kind === "sticker") {
    const s = stickerById(m.text);
    return s ? `${s.emoji} Sticker` : "Sticker";
  }
  return m.text || "Message";
}

export function ClubRoom({ crew, code, info, onInfo, back }: { crew: string; code: string | null; info: boolean; onInfo: (open: boolean) => void; back?: React.ReactNode }) {
  const { address } = useAuth();
  // Read again every half minute, so the header's members online stay current.
  const detail = useApi(`crew:${crew}`, () => xorr.crew(crew), { refreshMs: 30_000 });
  const [messages, setMessages] = useState<ClubMessage[]>([]);
  const [pinned, setPinned] = useState<ClubMessage | null>(null);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [replyTo, setReplyTo] = useState<ClubMessage | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copyOpen, setCopyOpen] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const last = useRef(0);
  const rx = useRef<number | undefined>(undefined);
  const priceOf = usePriceLookup();
  const { rows } = useAllRows();
  const perps = usePerps();

  const reloadDetail = detail.reload;
  const take = useCallback(
    (incoming: ClubMessage[], pin?: ClubMessage | null) => {
      // A join, a leave or a call changes the counts in the header.
      if (last.current && incoming.some((m) => m.kind === "system" || m.kind === "call")) reloadDetail();
      if (incoming.length) {
        setMessages((have) => mergeMessages(have, incoming));
        last.current = Math.max(last.current, ...incoming.map((m) => m.id));
      }
      if (pin !== undefined) setPinned(pin);
    },
    [reloadDetail],
  );
  const setReactions = useCallback((updates: { messageId: number; reactions: ClubMessage["reactions"] }[]) => {
    if (!updates.length) return;
    const by = new Map(updates.map((u) => [u.messageId, u.reactions ?? []]));
    setMessages((list) => list.map((m) => (by.has(m.id) ? { ...m, reactions: by.get(m.id) } : m)));
  }, []);

  // First read, then a held read the server answers when something is posted or reacted to (or after 25 s).
  useEffect(() => {
    let alive = true;
    last.current = 0;
    rx.current = undefined;
    void (async () => {
      let failures = 0;
      while (alive) {
        try {
          const r = await chat.read(crew, last.current || undefined, last.current ? 25 : undefined, rx.current);
          if (!alive) return;
          take(r.messages, r.pinned ?? null);
          if (rx.current != null) setReactions(r.reactions ?? []);
          rx.current = r.rx ?? rx.current;
          setBaseline((b) => b ?? last.current);
          setMyRole(r.myRole);
          setLoaded(true);
          setError(null);
          failures = 0;
        } catch (e) {
          if (!alive) return;
          setError(e);
          setLoaded(true);
          failures += 1;
          // An invite-only club refuses a non-member's read; asking again changes nothing until they join.
          if (e instanceof ApiError && e.status === 403) return;
          await new Promise((res) => setTimeout(res, Math.min(30_000, 2_000 * failures)));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [crew, take, setReactions, epoch]);

  // You have seen the club up to its newest message.
  const newest = messages[messages.length - 1];
  useEffect(() => {
    if (newest && myRole) markRead(crew, newest.createdAt);
  }, [crew, newest, myRole]);

  const copies = useCopies(crew, (mid, copyCount) =>
    setMessages((list) => list.map((m) => (m.id === mid ? { ...m, copyCount, copiedByMe: true } : m))),
  );

  const authors = useMemo(() => [...new Set(messages.map((m) => m.author.wallet))], [messages]);
  const people = usePeople(authors);
  const nameOf = useCallback((wallet: string) => personName(people.get(wallet) ?? null, wallet), [people]);
  const metaOf = useCallback((kind: string, market: string) => rows.find((r) => r.kind === kind && r.market === market) ?? null, [rows]);
  const nowOf = useCallback(
    (kind: string, market: string) => (kind === "predict" ? null : priceOf(kind, market) ?? metaOf(kind, market)?.price ?? null),
    [priceOf, metaOf],
  );

  const post = useCallback(
    async (key: string, body: Pending["body"], reply: ClubMessage | null) => {
      try {
        const r = await chat.say(crew, body, reply?.id);
        take([r.message]);
        setPending((p) => p.filter((x) => x.key !== key));
        void load("crews:mine", () => xorr.crews("mine"));
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === key ? { ...x, failed: describe(e).detail } : x)));
      }
    },
    [crew, take],
  );
  function send(body: Pending["body"]) {
    const key = `p${Date.now()}`;
    const reply = replyTo;
    setPending((p) => [...p, { key, body, at: Date.now(), replyTo: reply }]);
    setReplyTo(null);
    void post(key, body, reply);
  }
  const retry = useCallback(
    (p: Pending) => {
      setPending((list) => list.map((x) => (x.key === p.key ? { ...x, failed: undefined, at: Date.now() } : x)));
      void post(p.key, p.body, p.replyTo);
    },
    [post],
  );

  async function react(t: ThreadMsg, emoji: string, on: boolean) {
    setProblem(null);
    try {
      const r = await chat.react(crew, msgId(t), emoji, on);
      setReactions([{ messageId: r.messageId, reactions: r.reactions }]);
    } catch (e) {
      setProblem(describe(e).detail);
    }
  }

  async function togglePin(m: ClubMessage) {
    setProblem(null);
    const next = pinned?.id === m.id ? null : m;
    try {
      await xorr.pin(crew, next?.id ?? null);
      setPinned(next);
    } catch (e) {
      setProblem(describe(e).detail);
    }
  }

  async function join() {
    setJoining(true);
    setProblem(null);
    try {
      const d = code ? await chat.join(crew, code) : await xorr.joinCrew(crew);
      prime(`crew:${crew}`, d);
      void load("crews:mine", () => xorr.crews("mine"));
      setMyRole(d.myRole);
      setError(null);
      setEpoch((n) => n + 1);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setJoining(false);
    }
  }

  const d = detail.data;
  const summary = d?.crew as ClubSummary | undefined;
  const canCall = myRole === "owner" || myRole === "caller";
  const member = myRole != null;
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const quoteOf = useCallback(
    (r: NonNullable<ClubMessage["replyTo"]>) => {
      const target = byId.get(r.id);
      const wallet = target?.author.wallet;
      return {
        name: target?.agent ? target.agent.name : wallet ? (wallet === address ? "You" : nameOf(wallet)) : r.walletShort,
        text: clubLine({ kind: r.kind, text: r.text, call: r.call }),
        target: target ? `c${r.id}` : undefined,
      };
    },
    [byId, address, nameOf],
  );

  const states = copies.states;
  const startCopy = copies.start;
  const msgs: ThreadMsg[] = useMemo(() => {
    const out: ThreadMsg[] = messages.map((m) => {
      const mine = !!address && m.author.wallet === address && !m.agent;
      return {
        key: `c${m.id}`,
        author: m.agent ? `agent:${m.agent.id}` : m.author.wallet,
        mine,
        at: Date.parse(m.createdAt),
        kind: m.kind,
        text: m.text ?? "",
        sticker: m.kind === "sticker" ? { id: m.text ?? "", art: stickerById(m.text) } : null,
        quote: m.replyTo ? quoteOf(m.replyTo) : null,
        reactions: m.reactions ?? [],
        ticks: mine ? "sent" : null,
        fresh: baseline != null && m.id > baseline,
        call:
          m.kind === "call" && m.call ? (
            <CallCard
              m={m}
              meta={metaOf(m.call.kind, m.call.market)}
              now={nowOf(m.call.kind, m.call.market)}
              me={address}
              copy={states[m.id] ?? null}
              onCopy={
                address && m.author.wallet === address
                  ? null
                  : () => {
                      startCopy(m.id, m.call!);
                      if (m.call!.kind !== "predict") setCopyOpen(m.id);
                    }
              }
            />
          ) : undefined,
      };
    });
    for (const p of pending) {
      const sticker = "sticker" in p.body ? p.body.sticker : null;
      out.push({
        key: p.key,
        author: address ?? "",
        mine: true,
        at: p.at,
        kind: sticker ? "sticker" : "text",
        text: "text" in p.body ? p.body.text : "",
        sticker: sticker ? { id: sticker, art: stickerById(sticker) } : null,
        quote: p.replyTo ? quoteOf({ id: p.replyTo.id, walletShort: p.replyTo.author.walletShort, kind: p.replyTo.kind, text: p.replyTo.text ?? "", call: p.replyTo.call }) : null,
        reactions: [],
        ticks: p.failed ? "failed" : "pending",
        fresh: true,
        failed: p.failed ? { reason: p.failed, retry: () => retry(p) } : null,
      });
    }
    return out;
  }, [messages, pending, address, baseline, quoteOf, metaOf, nowOf, states, startCopy, retry]);

  const who = useCallback(
    (t: ThreadMsg): Who => {
      const m = byId.get(msgId(t));
      if (m?.agent) {
        const runBy = m.author.wallet === address ? "you" : nameOf(m.author.wallet);
        return {
          name: m.agent.name,
          href: agentHref(m.agent),
          avatar: <AgentMascot size={36} />,
          badge: <AgentBadge />,
          tag: `run by ${runBy}`,
        };
      }
      const role = m?.author.role;
      return {
        name: nameOf(t.author),
        href: `/u/${t.author}`,
        avatar: <PersonAvatar wallet={t.author} avatar={people.get(t.author)?.avatar ?? null} size={36} />,
        tag: role && role !== "member" ? role : null,
      };
    },
    [byId, nameOf, people, address],
  );

  const copyMsg = copyOpen != null ? byId.get(copyOpen) ?? null : null;
  const forbidden = error instanceof ApiError && error.status === 403;

  const state =
    error && messages.length === 0 ? (
      forbidden ? (
        <div className="flex flex-1 flex-col items-center justify-center">
          <Empty art="crew" title="Invite only" action={code ? { label: joining ? "Joining…" : "Join with the invite", onClick: () => void join() } : undefined} />
          {problem && <p className="-mt-4 text-[12px] text-down">{problem}</p>}
        </div>
      ) : (
        <Failure error={error} className="flex-1" />
      )
    ) : !loaded ? (
      <div className="space-y-3 py-4" aria-busy="true">
        <Skeleton className="h-12 w-2/3 rounded-[18px]" />
        <Skeleton className="ml-auto h-10 w-1/2 rounded-[18px]" />
        <Skeleton className="h-40 w-[380px] max-w-full rounded-[18px]" />
      </div>
    ) : messages.length === 0 ? (
      <Empty art="call-megaphone" title="No messages yet" className="flex-1" />
    ) : undefined;

  const closed = !loaded ? (
    <div className="mx-auto h-[46px] w-full max-w-[860px] rounded-[23px] bg-[#1d1d21]/60" />
  ) : !member ? (
    forbidden && !code ? (
      <p className="mx-auto max-w-[860px] text-center text-[12px] text-faint">Members only</p>
    ) : (
      <div className="mx-auto flex max-w-[860px] flex-col items-center gap-1.5">
        <Button size="lg" className="w-full max-w-[360px]" disabled={joining} onClick={() => void join()}>
          {joining ? "Joining…" : d ? `Join ${d.crew.name}` : "Join"}
        </Button>
        {problem && <p className="text-[12px] text-down">{problem}</p>}
      </div>
    )
  ) : null;

  const pinnedCall = pinned?.call;
  const online = summary?.onlineCount ?? 0;
  const jump = (id: number) => document.querySelector(`[data-msg="c${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });

  return (
    <div className="relative flex h-full min-h-0 min-w-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-bg px-3 sm:px-4">
          {back}
          <button type="button" onClick={() => onInfo(!info)} className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] py-1 text-left" aria-label="Club info">
            {d ? <CrewCrest name={d.crew.name} size={40} /> : <Skeleton className="h-10 w-10 rounded-full" />}
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{d?.crew.name ?? <Skeleton className="h-4 w-32" />}</span>
              <span className="num block truncate text-[12.5px] text-mute">
                {d ? (
                  <>
                    {d.crew.memberCount} {d.crew.memberCount === 1 ? "member" : "members"}
                    {online > 0 && <span className="text-ink-2">, {online} online</span>} · {d.crew.callCount} {d.crew.callCount === 1 ? "call" : "calls"}
                  </>
                ) : (
                  " "
                )}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => onInfo(!info)}
            aria-label={info ? "Hide club info" : "Club info"}
            aria-pressed={info}
            className={cx("flex h-10 w-10 items-center justify-center rounded-full transition-colors", info ? "bg-white/[0.08] text-ink" : "text-mute hover:bg-white/5 hover:text-ink")}
          >
            <Icon name="sidebar" size={18} />
          </button>
        </header>
        {pinned && (
          <button type="button" onClick={() => jump(pinned.id)} className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg px-4 text-left hover:bg-white/[0.02]">
            <span className="h-8 w-[3px] shrink-0 rounded-full bg-lavender" />
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-semibold text-ink">Pinned {pinnedCall ? "call" : "message"}</span>
              <span className="flex items-center gap-1.5 truncate text-[12.5px] text-mute">
                {pinnedCall ? (
                  <>
                    <SidePill call={pinnedCall} size="sm" /> <span className="num">{pinnedCall.market} at {price(pinnedCall.entryPrice)}</span>
                  </>
                ) : (
                  clubLine(pinned)
                )}
              </span>
            </span>
            <Icon name="pin" size={15} className="shrink-0 text-mute" />
          </button>
        )}
        <Thread
          msgs={msgs}
          group
          who={who}
          state={state}
          label={d ? `${d.crew.name} messages` : "Club messages"}
          onReply={member ? (t) => setReplyTo(byId.get(msgId(t)) ?? null) : undefined}
          onReact={member ? (t, emoji, on) => void react(t, emoji, on) : undefined}
          pin={
            canCall
              ? {
                  pinned: pinned ? `c${pinned.id}` : null,
                  toggle: (t) => {
                    const m = byId.get(msgId(t));
                    if (m) void togglePin(m);
                  },
                }
              : undefined
          }
        />
        {problem && member && <p className="px-6 pb-1 text-center text-[12px] text-down">{problem}</p>}
        <Composer
          placeholder="Message"
          closed={closed}
          max={MAX_TEXT}
          onSend={async (text) => {
            send({ text });
            return true;
          }}
          onSticker={(s: Sticker) => send({ sticker: s.id })}
          reply={replyTo ? { name: replyTo.agent ? replyTo.agent.name : replyTo.author.wallet === address ? "yourself" : nameOf(replyTo.author.wallet), text: clubLine(replyTo) } : null}
          onCancelReply={() => setReplyTo(null)}
          focusKey={replyTo ? String(replyTo.id) : null}
          share={{ label: "Share a trade", disabled: canCall ? null : "Owners and callers post calls", onClick: () => setSharing(true) }}
          above={sharing && canCall ? <ShareTrade crew={crew} onPosted={(m) => take([m as ClubMessage])} onClose={() => setSharing(false)} /> : null}
        />
      </section>
      {info && <ClubInfo crew={crew} detail={detail} pinned={pinned} me={address} nowOf={nowOf} onClose={() => onInfo(false)} onJump={jump} />}
      {copyMsg?.call && (
        <CopyTicket
          m={copyMsg}
          meta={metaOf(copyMsg.call.kind, copyMsg.call.market)}
          maxLeverage={perps.data?.rows.find((r) => r.row.market === copyMsg.call!.market)?.row.maxLeverage}
          now={nowOf(copyMsg.call.kind, copyMsg.call.market)}
          copy={copies.states[copyMsg.id] ?? null}
          onClose={() => {
            // Closing before a fill stops the watch a minute later; a recorded copy stays recorded.
            if (copies.states[copyMsg.id]?.state === "watching") copies.linger(copyMsg.id);
            setCopyOpen(null);
          }}
        />
      )}
    </div>
  );
}
