"use client";
/**
 * The messenger (2026-11-19): Instagram's DMs on a wide screen, the thread list beside the conversation, and on a phone
 * one or the other. The phone's `app/dm/[wallet].tsx` and `src/social/InboxParts.tsx` DmThreads, on the same routes:
 *
 *   GET  /social/dm            the threads, newest first, with unread counts
 *   GET  /social/dm/:wallet    one conversation (reading it marks their messages read), polled every five seconds
 *   POST /social/dm/:wallet    send; refused with the server's reason unless a follow either way was accepted
 *
 * A message being sent shows as sending, never as sent, until the server answers with it; a refusal keeps the words in
 * the composer and says why.
 */
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { Empty, Failure, Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import {
  LIMITS,
  chatTime,
  clockTime,
  filterThreads,
  mergeThread,
  messageLines,
  personName,
  personSub,
  type DirectMessage,
  type Profile,
  type Thread,
} from "@/lib/social";
import { load, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";
import { social } from "./api";
import { FollowButtons, PersonAvatar, RowsSkeleton, rise } from "./parts";

/** A box that fills the window from where it starts down to the status bar, whatever the frame above it is. */
export function useFillHeight<T extends HTMLElement>(gap = 12) {
  const ref = useRef<T>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      // 34px: the fixed status bar at the foot of the signed-in frame.
      setH(Math.max(420, window.innerHeight - top - 34 - gap));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [gap]);
  return { ref, height: h };
}

/** Their picked avatar for a thread row, read from their public profile (cached per wallet). */
function usePersonAvatar(wallet: string | null) {
  const p = useApi<Profile | null>(wallet ? `social:person:${wallet}` : null, () => social.person(wallet!), { staleMs: 300_000 });
  return p.data?.avatar ?? null;
}

function ThreadRow({ t, active, i }: { t: Thread; active: boolean; i: number }) {
  const wallet = t.with.wallet;
  const avatar = usePersonAvatar(wallet);
  const now = useNow();
  const name = personName(t.with);
  const inner = (
    <>
      <span className="relative">
        {wallet ? <PersonAvatar wallet={wallet} avatar={avatar} size={48} /> : <span className="block h-12 w-12 rounded-full bg-raise" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx("block truncate text-[14px]", t.unread ? "font-semibold text-ink" : "font-medium")}>{name}</span>
        <span className={cx("mt-0.5 flex min-w-0 items-center gap-1 text-[12px]", t.unread ? "text-ink" : "text-mute")}>
          <span className="truncate">
            {t.last.fromMe ? "You: " : ""}
            {t.last.body}
          </span>
          <span className="shrink-0 text-faint">· {chatTime(t.last.at, now || undefined)}</span>
        </span>
      </span>
      {t.unread ? (
        <span className="num flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-btn px-1.5 text-[11px] font-semibold text-btn-ink" aria-label={`${t.unread} unread`}>
          {t.unread}
        </span>
      ) : null}
    </>
  );
  const enter = rise(i);
  const cls = cx(
    "flex min-h-[68px] items-center gap-3 rounded-[14px] px-3 py-2 transition-colors",
    active ? "bg-white/[0.07]" : "hover:bg-white/[0.04]",
    enter.className,
  );
  return wallet ? (
    <Link href={`/dm/${wallet}`} style={enter.style} aria-current={active ? "page" : undefined} aria-label={`Conversation with ${name}${t.unread ? `, ${t.unread} unread` : ""}`} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls} style={enter.style}>
      {inner}
    </div>
  );
}

/** Your crews' rooms under the conversations: each crew's last line or call, opening the room. */
function CrewRooms() {
  const mine = useApi("crews:mine", () => xorr.crews("mine"), { staleMs: 30_000 });
  const now = useNow();
  if (mine.error) return <Failure error={mine.error} onRetry={mine.reload} compact className="mx-2 mt-2" />;
  if (!mine.data) return <RowsSkeleton rows={2} mark={44} />;
  if (!mine.data.crews.length)
    return (
      <Link href="/crews" className="mx-1 flex min-h-[60px] items-center gap-3 rounded-[14px] px-3 py-2 text-[13px] text-mute transition-colors hover:bg-white/[0.04]">
        <img src="/art/scenes/crew.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-ink-2">Join a crew</span>
          <span className="block truncate text-[12px]">Copy calls from traders you trust</span>
        </span>
        <Icon name="chevronRight" size={15} className="text-faint" />
      </Link>
    );
  return (
    <div className="px-1">
      {mine.data.crews.map((c, i) => {
        const last = c.lastMessage;
        const enter = rise(i + 2);
        return (
          <Link key={c.id} href={`/crews?crew=${encodeURIComponent(c.id)}`} style={enter.style} className={cx("flex min-h-[64px] items-center gap-3 rounded-[14px] px-3 py-2 transition-colors hover:bg-white/[0.04]", enter.className)}>
            <CrewCrest name={c.name} size={44} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-[14px] font-medium">{c.name}</span>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] text-faint" title={`${c.memberCount} members`}>
                  <Icon name="users" size={11} />
                  {c.memberCount}
                </span>
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] text-mute">
                <span className="truncate">
                  {last ? (last.kind === "call" ? `${last.author} posted a call` : `${last.author}: ${last.text ?? ""}`) : "No messages yet"}
                </span>
                {last && <span className="shrink-0 text-faint">· {chatTime(last.createdAt, now || undefined)}</span>}
              </span>
            </span>
            {c.callCount ? <span className="num shrink-0 rounded-full bg-chip px-2 py-0.5 text-[11px] text-ink-2">{c.callCount} calls</span> : null}
          </Link>
        );
      })}
    </div>
  );
}

/** The left column: search, your conversations, then your crews' rooms. */
export function ThreadList({ selected, header }: { selected?: string | null; header?: ReactNode }) {
  const threads = useApi("social:threads", social.threads, { refreshMs: 15_000, staleMs: 5_000 });
  const [q, setQ] = useState("");
  const rows = useMemo(() => filterThreads(threads.data?.threads ?? [], q), [threads.data, q]);
  // Searching also finds people to start a conversation with (GET /people), as Instagram's DM search does.
  const [words, setWords] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setWords(q.trim().replace(/^@/, "")), 250);
    return () => clearTimeout(t);
  }, [q]);
  const people = useApi(words.length >= 2 ? `social:people:${words.toLowerCase()}` : null, () => social.search(words), { staleMs: 30_000 });
  const known = new Set((threads.data?.threads ?? []).map((t) => t.with.wallet));
  const found = (people.data?.people ?? []).filter((p) => p.wallet && !known.has(p.wallet));
  return (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      <div className="px-3 pb-2">
        <label className="flex h-10 items-center gap-2 rounded-full bg-raise px-3.5 text-mute focus-within:ring-2 focus-within:ring-peri/50">
          <Icon name="search" size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations or people" aria-label="Search conversations or people" className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear the search" className="-mr-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-mute hover:text-ink">
              <Icon name="close" size={13} />
            </button>
          )}
        </label>
      </div>
      <div className="scroll min-h-0 flex-1 overflow-y-auto px-1 pb-3">
        <div className="px-3 pb-1 pt-2 text-[12px] font-semibold text-ink-2">Messages</div>
        {threads.error && !threads.data ? (
          <Failure error={threads.error} onRetry={threads.reload} compact className="mx-2" />
        ) : !threads.data ? (
          <RowsSkeleton rows={3} mark={48} />
        ) : rows.length ? (
          rows.map((t, i) => <ThreadRow key={t.with.wallet ?? personName(t.with)} i={i} t={t} active={!!selected && t.with.wallet === selected} />)
        ) : q.trim() ? (
          <p className="px-3 py-4 text-[12px] text-mute">No conversation matches “{q.trim()}”.</p>
        ) : (
          <div className="mx-1 flex items-center gap-3 rounded-[14px] px-3 py-3">
            <img src="/art/scenes/follow.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" />
            <p className="text-[12px] leading-snug text-mute">
              No chats yet. Open a profile and press Message.{" "}
              <Link href="/u" className="text-peri hover:underline">
                Find people
              </Link>
            </p>
          </div>
        )}
        {words.length >= 2 && (
          <>
            <div className="mt-3 border-t border-line px-3 pb-1 pt-3 text-[12px] font-semibold text-ink-2">People</div>
            {people.error ? (
              <Failure error={people.error} onRetry={people.reload} compact className="mx-2" />
            ) : !people.data ? (
              <RowsSkeleton rows={2} mark={44} />
            ) : found.length ? (
              found.map((p, i) => (
                <Link key={p.wallet!} href={`/dm/${p.wallet}`} style={rise(i).style} className="sx-rise flex min-h-[60px] items-center gap-3 rounded-[14px] px-3 py-2 transition-colors hover:bg-white/[0.04]">
                  <PersonAvatar wallet={p.wallet!} avatar={p.avatar} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{personName(p)}</span>
                    <span className="num block truncate text-[12px] text-mute">{personSub(p, p.wallet!)}</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-peri">Message</span>
                </Link>
              ))
            ) : (
              <p className="px-3 py-3 text-[12px] text-mute">Nobody new matches “{words}”.</p>
            )}
          </>
        )}
        {!q.trim() && (
          <>
            <div className="mt-3 border-t border-line px-3 pb-1 pt-3 text-[12px] font-semibold text-ink-2">Crew rooms</div>
            <CrewRooms />
          </>
        )}
      </div>
    </div>
  );
}

function RoundIconLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} aria-label={label} title={label} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-white/5 hover:text-ink sm:h-10 sm:w-10">
      <Icon name="info" size={19} />
    </Link>
  );
}

/** "Seen just now", "Seen 5m ago", "Seen Mon". */
function seenLine(iso: string, now: number) {
  const t = chatTime(iso, now || undefined);
  return t === "now" ? "Seen just now" : /^\d+[mh]$/.test(t) ? `Seen ${t} ago` : `Seen ${t}`;
}

type Pending = { key: string; body: string; at: string; failed?: string };

/** One conversation: who it is with, the messages in runs with their times, and the composer at the foot. */
export function Conversation({ wallet, compactBack }: { wallet: string; compactBack?: boolean }) {
  const thread = useApi(`social:dm:${wallet}`, () => social.thread(wallet), { refreshMs: 5_000, staleMs: 2_000 });
  const avatar = usePersonAvatar(wallet);
  const now = useNow();
  const [sent, setSent] = useState<DirectMessage[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  // A message that arrives while the conversation is open slides in; the history it opened with is simply there.
  const [openedAt] = useState(() => Date.now());

  const data = thread.data;
  const messages = useMemo(() => mergeThread(data?.messages ?? [], sent), [data, sent]);
  const lines = useMemo(() => messageLines(messages, now || undefined), [messages, now]);
  const name = personName(data?.with, wallet);
  const lastMine = [...messages].reverse().find((m) => m.fromMe);

  // Reading the conversation read their messages: the list's unread count is read again.
  const unreadSeen = data?.messages.some((m) => !m.fromMe);
  useEffect(() => {
    if (unreadSeen) void load("social:threads", social.threads);
  }, [unreadSeen, wallet]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, pending.length]);

  const send = useCallback(
    async (body: string, retryKey?: string) => {
      const text = body.trim();
      if (!text) return;
      const key = retryKey ?? `p${Date.now()}`;
      setPending((p) => [...p.filter((x) => x.key !== key), { key, body: text, at: new Date().toISOString() }]);
      if (!retryKey) setDraft("");
      atBottom.current = true;
      try {
        const { message } = await social.send(wallet, text);
        setSent((s) => [...s, message]);
        setPending((p) => p.filter((x) => x.key !== key));
        void load(`social:dm:${wallet}`, () => social.thread(wallet));
        void load("social:threads", social.threads);
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === key ? { ...x, failed: describe(e).detail } : x)));
      }
    },
    [wallet],
  );

  const tooLong = draft.trim().length > LIMITS.dm;
  const closed = data ? !data.canMessage : false;
  const noAccount = !thread.loading && data === null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Who it is with */}
      <div className="flex min-h-[64px] items-center gap-3 border-b border-line px-3 py-2 sm:px-4">
        {compactBack && (
          <Link href="/inbox" aria-label="Back to the inbox" className="-ml-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-white/5 hover:text-ink lg:hidden">
            <Icon name="chevronLeft" size={20} />
          </Link>
        )}
        <Link href={`/u/${wallet}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] py-1 pr-2 transition-colors hover:bg-white/[0.03]" aria-label={`${name}'s profile`}>
          <PersonAvatar wallet={wallet} avatar={avatar} size={40} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold">{thread.loading && !data ? <Skeleton className="h-4 w-28" /> : name}</span>
            <span className="num block truncate text-[12px] text-mute">{personSub(data?.with, wallet)}</span>
          </span>
        </Link>
        <RoundIconLink href={`/u/${wallet}`} label={`${name}'s profile`} />
      </div>

      {/* The messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5"
        aria-live="polite"
        aria-label={`Messages with ${name}`}
      >
        {thread.error && !data ? (
          <Failure error={thread.error} onRetry={thread.reload} />
        ) : thread.loading && !data ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-10 w-2/3 rounded-[18px]" />
            <Skeleton className="ml-auto h-10 w-1/2 rounded-[18px]" />
            <Skeleton className="h-10 w-1/3 rounded-[18px]" />
          </div>
        ) : noAccount ? (
          <Empty art="search" title="No XORR account uses this wallet" detail="Nobody on XORR uses this address." action={{ label: "Back to the inbox", href: "/inbox" }} />
        ) : (
          <>
            {/* The top of the conversation, as Instagram opens one: who it is, and how to see more of them. */}
            <div className="mb-6 flex flex-col items-center pt-2 text-center">
              <PersonAvatar wallet={wallet} avatar={avatar} size={80} />
              <div className="mt-2 text-[16px] font-semibold">{name}</div>
              <div className="num text-[12px] text-mute">{personSub(data?.with, wallet)}</div>
              <Link href={`/u/${wallet}`} className="mt-3 inline-flex h-8 items-center rounded-full bg-chip px-3.5 text-[12px] font-semibold text-ink hover:bg-[#26272a]">
                View profile
              </Link>
              {messages.length === 0 && (
                <p className="mt-4 max-w-[340px] text-[12px] leading-relaxed text-mute">
                  {closed ? "Follow each other to start chatting." : `This is the start of your conversation with ${name}.`}
                </p>
              )}
            </div>
            <ol className="space-y-1">
              {lines.map(({ m, day, startOfRun, endOfRun }) => (
                <li key={m.id}>
                  {day && (
                    <div className="my-4 text-center text-[11px] font-medium text-faint" role="separator">
                      {day} · {clockTime(m.at)}
                    </div>
                  )}
                  <div className={cx("flex", m.fromMe ? "justify-end" : "justify-start", startOfRun && !day && "mt-3", !m.fromMe && Date.parse(m.at) > openedAt - 1500 && "sx-bubble sx-bubble-in")}>
                    <div
                      title={new Date(m.at).toLocaleString("en-US")}
                      className={cx(
                        "max-w-[78%] whitespace-pre-wrap break-words px-3.5 py-2 text-[14px] leading-[1.4] sm:max-w-[62%]",
                        m.fromMe ? "bg-btn text-btn-ink" : "bg-raise text-ink",
                        "rounded-[20px]",
                        m.fromMe ? (endOfRun ? "rounded-br-[6px]" : "") : endOfRun ? "rounded-bl-[6px]" : "",
                        m.fromMe && !startOfRun && "rounded-tr-[8px]",
                        !m.fromMe && !startOfRun && "rounded-tl-[8px]",
                      )}
                    >
                      {m.body}
                    </div>
                  </div>
                  {endOfRun && (
                    <div className={cx("mt-1 px-1 text-[11px] text-faint", m.fromMe ? "text-right" : "text-left")}>
                      {m.fromMe && m.id === lastMine?.id && m.readAt ? seenLine(m.readAt, now) : clockTime(m.at)}
                    </div>
                  )}
                </li>
              ))}
              {pending.map((p) => (
                <li key={p.key} className="sx-bubble pt-2">
                  <div className="flex justify-end">
                    <div className={cx("max-w-[78%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] px-3.5 py-2 text-[14px] leading-[1.4] sm:max-w-[62%]", p.failed ? "bg-down/12 text-ink" : "bg-btn/60 text-btn-ink")}>
                      {p.body}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-2 px-1 text-[11px]">
                    {p.failed ? (
                      <>
                        <span className="text-down">Not sent: {p.failed}</span>
                        <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => void send(p.body, p.key)}>
                          Retry
                        </button>
                        <button type="button" className="text-mute hover:text-ink" onClick={() => setPending((x) => x.filter((y) => y.key !== p.key))}>
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="text-faint">Sending…</span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      {/* The composer, or why there is none */}
      {noAccount ? null : closed ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
          <p className="min-w-0 flex-1 text-[12px] leading-snug text-mute">Follow each other to start chatting.</p>
          <FollowButtons wallet={wallet} message={false} size="sm" />
        </div>
      ) : (
        <form
          className="border-t border-line px-3 py-3 sm:px-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!tooLong) void send(draft);
          }}
        >
          <div className="flex items-end gap-2">
            <label className="flex min-h-11 min-w-0 flex-1 items-end rounded-[22px] border border-line-strong bg-bg px-4 py-2.5 focus-within:border-peri">
              <textarea
                value={draft}
                rows={1}
                disabled={!data}
                aria-label={`Message ${name}`}
                placeholder={`Message ${name}…`}
                onChange={(e) => {
                  setDraft(e.target.value);
                  const el = e.target;
                  el.style.height = "auto";
                  el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!tooLong) void send(draft);
                  }
                }}
                className="max-h-[132px] min-h-[22px] w-full resize-none bg-transparent text-[14px] leading-[22px] text-ink outline-none placeholder:text-faint"
              />
            </label>
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim() || tooLong || !data}
              className={cx(
                "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-peri/60",
                draft.trim() && !tooLong ? "bg-btn text-btn-ink hover:bg-btn-hover" : "bg-chip text-faint",
              )}
            >
              <Icon name="send" size={18} />
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-2 text-[11px] text-faint">
            <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
            <span className={cx("num ml-auto", tooLong ? "text-down" : draft.length > LIMITS.dm * 0.8 ? "text-ink-2" : "")}>
              {draft.trim().length > LIMITS.dm * 0.8 ? `${draft.trim().length}/${LIMITS.dm}` : ""}
            </span>
          </div>
        </form>
      )}
    </div>
  );
}

/** The two-pane frame: the list on the left, `children` on the right; on a phone only one of the two. */
export function MessengerFrame({ selected, listHeader, children }: { selected?: string | null; listHeader?: ReactNode; children?: ReactNode }) {
  const { ref, height } = useFillHeight<HTMLDivElement>();
  return (
    <div ref={ref} className="grid overflow-hidden rounded-panel bg-panel lg:grid-cols-[360px_minmax(0,1fr)]" style={{ height: height ?? undefined, minHeight: 420 }}>
      <div className={cx("min-h-0 border-line lg:border-r", selected ? "hidden lg:block" : "block")}>
        <ThreadList selected={selected} header={listHeader} />
      </div>
      <div className={cx("min-h-0", selected ? "block" : "hidden lg:block")}>{children}</div>
    </div>
  );
}

/** The right pane before a conversation is picked. */
export function NoConversation() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <img src="/art/scenes/empty-inbox.png" alt="" width={140} height={140} className="h-[140px] w-[140px] object-contain" />
      <h2 className="mt-3 text-[18px] font-semibold">Your messages</h2>
      <p className="mt-1 max-w-[320px] text-[13px] leading-relaxed text-mute">Pick a chat, or message a trader from their profile.</p>
      <Link href="/u" className="sx-press mt-4 inline-flex h-10 items-center rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink hover:bg-btn-hover">
        Find people
      </Link>
    </div>
  );
}

