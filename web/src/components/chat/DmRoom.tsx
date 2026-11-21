"use client";
/**
 * A direct conversation in the same thread as a club (2026-11-21): `GET /social/dm/:wallet`, read again every five
 * seconds, with one tick when sent and two once they have read it, and the same stickers, replies and reactions as a
 * club. A message needs a follow one of you has accepted; until then the composer gives way to the follow buttons. The
 * info pane shows who it is and their record as a caller.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { social } from "@/components/social/api";
import { FollowButtons, PersonAvatar } from "@/components/social/parts";
import { CopyButton, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { LIMITS, personName, personSub } from "@/lib/social";
import { load, useApi } from "@/lib/useApi";
import { dm } from "./api";
import { Composer } from "./Composer";
import { usePeople } from "./people";
import { stickerById } from "./stickers";
import { Thread, type ThreadMsg } from "./Thread";
import type { Dm } from "./types";

type Body = { body: string } | { sticker: string };
type Pending = { key: string; body: Body; at: number; replyTo: Dm | null; failed?: string };

/** A direct message in one line: a sticker's emoji, or its words. */
const dmLine = (m: { kind?: string; body: string }) => {
  if (m.kind !== "sticker") return m.body;
  const s = stickerById(m.body);
  return s ? `${s.emoji} Sticker` : "Sticker";
};

function mergeDms(server: readonly Dm[], sent: readonly Dm[], patched: ReadonlyMap<string, Dm["reactions"]>): Dm[] {
  const known = new Set(server.map((m) => m.id));
  return [...server, ...sent.filter((m) => !known.has(m.id))]
    .map((m) => (patched.has(m.id) ? { ...m, reactions: patched.get(m.id) } : m))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || Number(a.id) - Number(b.id));
}

export function DmRoom({ wallet, me, info, onInfo, back }: { wallet: string; me: string | null; info: boolean; onInfo: (open: boolean) => void; back?: React.ReactNode }) {
  const thread = useApi(`chat:dm:${wallet}`, () => dm.thread(wallet), { refreshMs: 5_000, staleMs: 2_000 });
  const people = usePeople([wallet]);
  const profile = people.get(wallet) ?? null;
  const [sent, setSent] = useState<Dm[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [replyTo, setReplyTo] = useState<Dm | null>(null);
  // Reactions you just changed, kept until the next read (which carries them) replaces the conversation.
  const [patch, setPatch] = useState<{ at: number; map: Map<string, Dm["reactions"]> }>(() => ({ at: 0, map: new Map() }));
  const [problem, setProblem] = useState<string | null>(null);
  const [openedAt] = useState(() => Date.now());
  const data = thread.data;
  const name = personName(data?.with ?? profile, wallet);
  const updatedAt = thread.updatedAt;
  const patched = useMemo(() => (patch.at === updatedAt ? patch.map : new Map<string, Dm["reactions"]>()), [patch, updatedAt]);
  const messages = useMemo(() => mergeDms(data?.messages ?? [], sent, patched), [data, sent, patched]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  // Reading the conversation read their messages: the list's unread count is read again.
  const theirs = data?.messages.some((m) => !m.fromMe);
  useEffect(() => {
    if (theirs) void load("social:threads", social.threads);
  }, [theirs, wallet]);

  const post = useCallback(
    async (key: string, body: Body, reply: Dm | null) => {
      try {
        const { message } = await dm.send(wallet, body, reply ? Number(reply.id) : undefined);
        setSent((s) => [...s, message]);
        setPending((p) => p.filter((x) => x.key !== key));
        void load(`chat:dm:${wallet}`, () => dm.thread(wallet));
        void load("social:threads", social.threads);
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === key ? { ...x, failed: describe(e).detail } : x)));
      }
    },
    [wallet],
  );
  function send(body: Body) {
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
      const r = await dm.react(wallet, t.key.slice(1), emoji, on);
      setPatch((p) => ({ at: updatedAt, map: new Map(p.at === updatedAt ? p.map : []).set(String(r.messageId), r.reactions) }));
    } catch (e) {
      setProblem(describe(e).detail);
    }
  }

  const quoteOf = useCallback(
    (r: { id: string; kind?: string; body: string; fromMe: boolean }) => ({
      name: r.fromMe ? "You" : name,
      text: dmLine(r),
      target: byId.has(r.id) ? `d${r.id}` : undefined,
    }),
    [byId, name],
  );
  const msgs: ThreadMsg[] = useMemo(
    () => [
      ...messages.map(
        (m): ThreadMsg => ({
          key: `d${m.id}`,
          author: m.fromMe ? me ?? "me" : wallet,
          mine: m.fromMe,
          at: Date.parse(m.at),
          kind: m.kind === "sticker" ? "sticker" : "text",
          text: m.body,
          sticker: m.kind === "sticker" ? { id: m.body, art: stickerById(m.body) } : null,
          quote: m.replyTo ? quoteOf(m.replyTo) : null,
          reactions: m.reactions ?? [],
          ticks: m.fromMe ? (m.readAt ? "read" : "sent") : null,
          fresh: Date.parse(m.at) > openedAt,
        }),
      ),
      ...pending.map((p): ThreadMsg => {
        const sticker = "sticker" in p.body ? p.body.sticker : null;
        return {
          key: p.key,
          author: me ?? "me",
          mine: true,
          at: p.at,
          kind: sticker ? "sticker" : "text",
          text: "body" in p.body ? p.body.body : "",
          sticker: sticker ? { id: sticker, art: stickerById(sticker) } : null,
          quote: p.replyTo ? quoteOf(p.replyTo) : null,
          reactions: [],
          ticks: p.failed ? "failed" : "pending",
          fresh: true,
          failed: p.failed ? { reason: p.failed, retry: () => retry(p) } : null,
        };
      }),
    ],
    [messages, pending, me, wallet, openedAt, quoteOf, retry],
  );
  const canMessage = !!data?.canMessage;

  const noAccount = !thread.loading && data === null;
  const state =
    thread.error && !data ? (
      <Failure error={thread.error} onRetry={thread.reload} className="flex-1" />
    ) : thread.loading && !data ? (
      <div className="space-y-3 py-4" aria-busy="true">
        <Skeleton className="h-10 w-2/3 rounded-[18px]" />
        <Skeleton className="ml-auto h-10 w-1/2 rounded-[18px]" />
      </div>
    ) : noAccount ? (
      <Empty art="empty-inbox" title="No XORR account uses that wallet" className="flex-1" />
    ) : undefined;

  const top = data ? (
    <div className="mb-4 mt-6 flex flex-col items-center text-center">
      <PersonAvatar wallet={wallet} avatar={profile?.avatar ?? null} size={84} />
      <p className="mt-2.5 text-[17px] font-semibold">{name}</p>
      <p className="num text-[12.5px] text-mute">{personSub(data.with, wallet)}</p>
      <Link href={`/u/${wallet}`} className="mt-3 inline-flex h-8 items-center rounded-full bg-white/[0.08] px-3.5 text-[12.5px] font-semibold text-ink hover:bg-white/[0.12]">
        View profile
      </Link>
    </div>
  ) : null;

  const closed =
    data && !data.canMessage ? (
      <div className="mx-auto flex max-w-[860px] items-center justify-between gap-3 rounded-[18px] bg-[#141417] px-4 py-3">
        <span className="text-[13px] text-ink-2">Follow each other to message</span>
        <FollowButtons wallet={wallet} message={false} size="sm" />
      </div>
    ) : !data ? (
      <div className="mx-auto h-[46px] w-full max-w-[860px] rounded-[23px] bg-[#1d1d21]/60" />
    ) : null;

  return (
    <div className="relative flex h-full min-h-0 min-w-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-bg px-3 sm:px-4">
          {back}
          <button type="button" onClick={() => onInfo(!info)} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left" aria-label={`${name}, info`}>
            <PersonAvatar wallet={wallet} avatar={profile?.avatar ?? null} size={40} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{thread.loading && !data ? <Skeleton className="h-4 w-28" /> : name}</span>
              <span className="num block truncate text-[12.5px] text-mute">{personSub(data?.with, wallet)}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => onInfo(!info)}
            aria-label={info ? "Hide info" : "Info"}
            aria-pressed={info}
            className={cx("flex h-10 w-10 items-center justify-center rounded-full transition-colors", info ? "bg-white/[0.08] text-ink" : "text-mute hover:bg-white/5 hover:text-ink")}
          >
            <Icon name="sidebar" size={18} />
          </button>
        </header>
        <Thread
          msgs={msgs}
          group={false}
          who={(t) => ({ name: t.mine ? "You" : name, href: t.mine ? undefined : `/u/${wallet}`, avatar: null })}
          state={state}
          top={top}
          label={`Messages with ${name}`}
          onReply={canMessage ? (t) => setReplyTo(byId.get(t.key.slice(1)) ?? null) : undefined}
          onReact={canMessage ? (t, emoji, on) => void react(t, emoji, on) : undefined}
        />
        {problem && <p className="px-6 pb-1 text-center text-[12px] text-down">{problem}</p>}
        <Composer
          placeholder={`Message ${name}`}
          closed={closed}
          max={LIMITS.dm}
          onSend={async (text) => {
            send({ body: text });
            return true;
          }}
          onSticker={(s) => send({ sticker: s.id })}
          reply={replyTo ? { name: replyTo.fromMe ? "yourself" : name, text: dmLine(replyTo) } : null}
          onCancelReply={() => setReplyTo(null)}
          focusKey={replyTo?.id ?? null}
        />
      </section>
      {info && <PersonInfo wallet={wallet} name={name} avatar={profile?.avatar ?? null} sub={personSub(data?.with, wallet)} onClose={() => onInfo(false)} />}
    </div>
  );
}

function PersonInfo({ wallet, name, avatar, sub, onClose }: { wallet: string; name: string; avatar: string | null; sub: string; onClose: () => void }) {
  const trader = useApi(`social:trader:${wallet}`, () => social.trader(wallet), { staleMs: 60_000 });
  const t = trader.data;
  return (
    <aside aria-label="Info" className="chat-rise absolute inset-y-0 right-0 z-30 flex w-[340px] max-w-full flex-col border-l border-line bg-panel shadow-[-12px_0_40px_rgba(0,0,0,0.5)] xl:static xl:z-auto xl:w-[320px] xl:shadow-none">
      <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-line px-4">
        <span className="text-[15px] font-semibold">Info</span>
        <button type="button" onClick={onClose} aria-label="Close info" className="flex h-9 w-9 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="scroll min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col items-center px-5 pb-4 pt-6 text-center">
          <PersonAvatar wallet={wallet} avatar={avatar} size={84} />
          <p className="mt-3 text-[18px] font-semibold">{name}</p>
          <p className="num text-[12.5px] text-mute">{sub}</p>
          <div className="mt-3">
            <FollowButtons wallet={wallet} message={false} size="sm" />
          </div>
        </div>
        <section className="border-t border-line py-1.5">
          <h3 className="px-4 pb-1 pt-2 text-[12px] font-semibold text-mute">Wallet</h3>
          <div className="flex items-center gap-2 px-4 py-2">
            <span className="num min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{wallet}</span>
            <CopyButton value={wallet} label="Copy wallet address" />
          </div>
        </section>
        <section className="border-t border-line py-1.5">
          <h3 className="px-4 pb-1 pt-2 text-[12px] font-semibold text-mute">As a caller</h3>
          {trader.error && !t ? (
            <p className="px-4 py-2 text-[12px] text-down">{describe(trader.error).detail}</p>
          ) : trader.loading && t === undefined ? (
            <div className="grid grid-cols-2 gap-2 px-4 py-2">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : !t ? (
            <p className="px-4 py-2.5 text-[12.5px] text-faint">No calls in a club you can see</p>
          ) : (
            <dl className="grid grid-cols-2">
              {(
                [
                  ["Calls", t.stats.calls],
                  ["Copies", t.stats.copies],
                  ["Copiers", t.stats.copiers],
                  ["Clubs", t.stats.crews],
                ] as const
              ).map(([label, v]) => (
                <div key={label} className="px-4 py-2">
                  <dt className="text-[12px] text-mute">{label}</dt>
                  <dd className="num text-[16px] font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        <div className="px-4 py-4">
          <Link href={`/u/${wallet}`} className="flex h-10 items-center justify-center rounded-full bg-white/[0.08] text-[13.5px] font-semibold hover:bg-white/[0.12]">
            View profile
          </Link>
        </div>
      </div>
    </aside>
  );
}
