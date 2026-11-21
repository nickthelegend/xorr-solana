"use client";
/**
 * The message thread every chat shares (2026-11-21), Clashy's `chat-thread.tsx` arrangement on the web:
 *   - bubbles with a tail on the first of a run, the time and ticks tucked inside, day pills, the doodle wallpaper;
 *   - stickers and 1-3 emoji drawn big without a bubble, with a small time pill;
 *   - on hover a small bar beside the bubble (react, reply, pin); a right-click opens the menu at the pointer with six
 *     quick reactions over Reply, Copy text, Pin and the author's profile; reactions show as pills on the message;
 *   - a quoted message jumps back to the one it quotes; a button returns to the newest with a count of what arrived.
 * Rooms hand it rows (`ThreadMsg`), so a club and a direct conversation read the same.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { clock, dayLabel, jumboCount, placements } from "@/lib/crew";
import { useNow } from "@/lib/useNow";
import "./chat.css";
import { Glyph } from "./glyphs";
import { stickerSrc, type Sticker } from "./stickers";

export type Reaction = { emoji: string; count: number; mine: boolean };
export type ThreadMsg = {
  key: string;
  author: string;
  mine: boolean;
  at: number;
  kind: "text" | "call" | "system" | "sticker";
  text: string;
  /** A sticker message's art; null when this build has no art for its id. */
  sticker?: { id: string; art: Sticker | null } | null;
  /** A call's card, drawn by the room. */
  call?: ReactNode;
  quote?: { name: string; text: string; target?: string } | null;
  /** Null when the room carries no reactions. */
  reactions?: Reaction[] | null;
  ticks?: "pending" | "sent" | "read" | "failed" | null;
  /** Arrived while the chat was open, so it animates in. */
  fresh?: boolean;
  failed?: { reason: string; retry: () => void } | null;
};
export type Who = { name: string; href?: string; avatar: ReactNode; badge?: ReactNode; tag?: string | null };

export const QUICK_REACTIONS = ["❤️", "😂", "🔥", "😮", "😢", "👍"];

const THEIRS = "#1d1d21";
const MINE = "#f7f7f8";

type Menu = { m: ThreadMsg; x: number; y: number; more: boolean };

export function Thread({
  msgs,
  group,
  who,
  state,
  top,
  label,
  onReply,
  onReact,
  pin,
  wallpaper = true,
}: {
  msgs: ThreadMsg[];
  group: boolean;
  who: (m: ThreadMsg) => Who;
  /** Drawn instead of the messages: loading, a failure, an empty room. */
  state?: ReactNode;
  /** Drawn above the first message (a direct conversation's who-it-is). */
  top?: ReactNode;
  label: string;
  onReply?: (m: ThreadMsg) => void;
  onReact?: (m: ThreadMsg, emoji: string, on: boolean) => void;
  pin?: { pinned: string | null; toggle: (m: ThreadMsg) => void };
  wallpaper?: boolean;
}) {
  const now = useNow();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastKey = useRef<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [down, setDown] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const places = useMemo(() => placements(msgs.map((m) => ({ author: m.author, at: m.at, plain: m.kind === "text" || m.kind === "sticker" }))), [msgs]);

  // New messages: follow them when you are at the bottom (always for your own), otherwise count them on the button.
  useLayoutEffect(() => {
    const el = box.current;
    const last = msgs[msgs.length - 1];
    if (!el || !last) return;
    if (lastKey.current === null) {
      el.scrollTop = el.scrollHeight;
    } else if (last.key !== lastKey.current) {
      if (last.mine || atBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      else {
        const from = msgs.findIndex((m) => m.key === lastKey.current);
        setUnseen((u) => u + (from >= 0 ? msgs.length - 1 - from : 1));
      }
    }
    lastKey.current = last.key;
  }, [msgs]);

  const jump = useCallback((key: string) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(key)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlash(key);
    setTimeout(() => setFlash((f) => (f === key ? null : f)), 1400);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      setMenu(null);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const openMenu = (m: ThreadMsg, e: React.MouseEvent) => {
    if (m.kind === "system" || m.ticks === "pending") return;
    e.preventDefault();
    setPicking(null);
    setMenu({ m, x: e.clientX, y: e.clientY, more: false });
  };

  return (
    <div className={cx("relative flex min-h-0 flex-1 flex-col", wallpaper && "chat-wall")}>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
          atBottom.current = dist < 120;
          setDown(dist > 360);
          if (atBottom.current) setUnseen(0);
          if (menu) setMenu(null);
        }}
        className="scroll min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-2 sm:px-6"
        role="log"
        aria-live="polite"
        aria-label={label}
      >
        <div className="mx-auto flex min-h-full w-full max-w-[860px] flex-col justify-end">
          {top}
          {state ??
            msgs.map((m, i) => {
              const p = places[i]!;
              const w = group && !m.mine ? who(m) : null;
              return (
                <div key={m.key} data-msg={m.key}>
                  {p.newDay && (
                    <div className="sticky top-1 z-10 flex justify-center py-2">
                      <span className="rounded-full bg-[#1d1d21]/90 px-3 py-1 text-[12px] font-medium text-ink-2 backdrop-blur">{now ? dayLabel(m.at, now) : " "}</span>
                    </div>
                  )}
                  {m.kind === "system" ? (
                    <p className="my-1.5 flex justify-center">
                      <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[12px] text-mute backdrop-blur">{m.text}</span>
                    </p>
                  ) : (
                    <Row
                      m={m}
                      w={w}
                      group={group}
                      first={p.firstOfRun}
                      last={p.lastOfRun}
                      flash={flash === m.key}
                      picking={picking === m.key}
                      pinned={pin?.pinned === m.key}
                      onMenu={(e) => openMenu(m, e)}
                      onQuote={() => m.quote?.target && jump(m.quote.target)}
                      onReply={onReply && (() => onReply(m))}
                      onPick={onReact ? () => setPicking((k) => (k === m.key ? null : m.key)) : undefined}
                      onReact={onReact && ((emoji, on) => { setPicking(null); onReact(m, emoji, on); })}
                      onPin={pin && (() => pin.toggle(m))}
                    />
                  )}
                </div>
              );
            })}
        </div>
      </div>
      {(down || unseen > 0) && !state && (
        <button
          type="button"
          onClick={() => {
            box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
            setUnseen(0);
          }}
          aria-label={unseen ? `${unseen} new messages` : "Newest messages"}
          className="chat-rise absolute bottom-4 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-[#1d1d21] text-ink shadow-[0_6px_18px_rgba(0,0,0,0.5)] hover:bg-[#26262b]"
        >
          <Icon name="chevronDown" size={20} />
          {unseen > 0 && (
            <span className="num absolute -right-1 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-lavender px-1 text-[11px] font-bold text-[#160F33]">{unseen > 99 ? "99+" : unseen}</span>
          )}
        </button>
      )}
      {menu && (
        <MessageMenu
          menu={menu}
          who={who(menu.m)}
          onClose={() => setMenu(null)}
          onMore={() => setMenu({ ...menu, more: !menu.more })}
          onReply={onReply && (() => { setMenu(null); onReply(menu.m); })}
          onReact={onReact && ((emoji) => {
            const had = menu.m.reactions?.find((r) => r.emoji === emoji)?.mine ?? false;
            setMenu(null);
            onReact(menu.m, emoji, !had);
          })}
          onPin={pin && (() => { setMenu(null); pin.toggle(menu.m); })}
          pinned={pin?.pinned === menu.m.key}
        />
      )}
    </div>
  );
}

/* ───────── one message ───────── */

function Row({
  m,
  w,
  group,
  first,
  last,
  flash,
  picking,
  pinned,
  onMenu,
  onQuote,
  onReply,
  onPick,
  onReact,
  onPin,
}: {
  m: ThreadMsg;
  w: Who | null;
  group: boolean;
  first: boolean;
  last: boolean;
  flash: boolean;
  picking: boolean;
  pinned: boolean;
  onMenu: (e: React.MouseEvent) => void;
  onQuote: () => void;
  onReply?: () => void;
  onPick?: () => void;
  onReact?: (emoji: string, on: boolean) => void;
  onPin?: () => void;
}) {
  const jumbo = m.kind === "text" ? jumboCount(m.text) : 0;
  const bare = m.kind === "sticker" || jumbo > 0;
  const tools = m.ticks !== "pending" && m.ticks !== "failed" && (onReply || onPick || onPin) && (
    <span className={cx("relative flex shrink-0 items-center gap-0.5 self-center opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100", picking && "opacity-100", m.mine ? "order-first" : "")}>
      {onPick && <ToolButton icon="smile" label="React" onClick={onPick} />}
      {onReply && <ToolButton icon="reply" label="Reply" onClick={onReply} />}
      {onPin && <ToolButton icon="pin" label={pinned ? "Unpin" : "Pin"} onClick={onPin} />}
      {picking && onReact && (
        <span className={cx("chat-menu-in absolute bottom-full z-20 mb-1 flex items-center gap-0.5 rounded-full bg-[#1d1d21] p-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]", m.mine ? "right-0" : "left-0")}>
          {QUICK_REACTIONS.map((e) => {
            const had = m.reactions?.find((r) => r.emoji === e)?.mine ?? false;
            return (
              <button key={e} type="button" onClick={() => onReact(e, !had)} aria-label={`React ${e}`} className={cx("chat-emoji flex h-9 w-9 items-center justify-center rounded-full text-[20px] transition-transform hover:scale-125", had && "bg-white/15")}>
                {e}
              </button>
            );
          })}
        </span>
      )}
    </span>
  );

  const avatarCol = group && !m.mine && (
    <span className="w-9 shrink-0 self-end">
      {last && w ? (
        w.href ? (
          <Link href={w.href} aria-label={`${w.name}'s profile`} className="block rounded-full hover:opacity-90">
            {w.avatar}
          </Link>
        ) : (
          w.avatar
        )
      ) : null}
    </span>
  );

  const name = w && first && (
    <span className="mb-0.5 flex min-w-0 items-center gap-1.5 text-[13px]">
      {w.href ? (
        <Link href={w.href} className="truncate font-semibold text-ink hover:underline">
          {w.name}
        </Link>
      ) : (
        <span className="truncate font-semibold text-ink">{w.name}</span>
      )}
      {w.badge}
      {w.tag && <span className="ml-auto shrink-0 pl-3 text-[11px] capitalize text-faint">{w.tag}</span>}
    </span>
  );

  const reacts = m.reactions && m.reactions.length > 0 && (
    <span className={cx("flex flex-wrap gap-1", bare ? "mt-1" : "mt-1.5")}>
      {m.reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          disabled={!onReact}
          onClick={() => onReact?.(r.emoji, !r.mine)}
          aria-label={`${r.emoji} ${r.count}${r.mine ? ", yours" : ""}`}
          aria-pressed={r.mine}
          className={cx(
            "chat-pop inline-flex h-7 items-center gap-1 rounded-full px-2 text-[12px] font-semibold transition-colors",
            m.mine && !bare
              ? r.mine
                ? "bg-black text-white"
                : "bg-black/[0.08] text-black hover:bg-black/[0.14]"
              : r.mine
                ? "bg-lavender/25 text-ink ring-1 ring-lavender/60"
                : "bg-white/[0.08] text-ink hover:bg-white/[0.14]",
          )}
        >
          <span className="chat-emoji text-[15px]">{r.emoji}</span>
          <span className="num">{r.count}</span>
        </button>
      ))}
    </span>
  );

  const time = (
    <Meta at={m.at} ticks={m.ticks} tone={bare ? "pill" : m.mine && m.kind !== "call" ? "mine" : "theirs"} />
  );

  let body: ReactNode;
  if (bare) {
    body = (
      <span className={cx("flex flex-col", m.mine ? "items-end" : "items-start")}>
        {name}
        {m.quote && <Quote q={m.quote} mine={false} onClick={onQuote} boxed />}
        <span className="relative inline-block">
          {m.kind === "sticker" ? (
            m.sticker?.art ? (
              <img
                src={stickerSrc(m.sticker.art.id)}
                alt={`${m.sticker.art.word} sticker`}
                width={168}
                height={168}
                draggable={false}
                className={cx("h-[168px] w-[168px] select-none object-contain", m.fresh && "chat-pop")}
                style={{ ["--chat-tilt" as string]: m.mine ? "10deg" : "-10deg" }}
              />
            ) : (
              <span className="flex h-[120px] w-[120px] flex-col items-center justify-center gap-1 rounded-[18px] bg-[#1d1d21] text-[12px] text-mute">
                <Glyph name="sticker" size={22} />
                Sticker
              </span>
            )
          ) : (
            <span className={cx("chat-emoji block select-text px-1", m.fresh && "chat-pop", jumbo === 1 ? "text-[64px]" : jumbo === 2 ? "text-[52px]" : "text-[42px]")}>{m.text.trim()}</span>
          )}
          <span className="absolute bottom-1 right-1">{time}</span>
        </span>
        {reacts}
      </span>
    );
  } else {
    const mineBubble = m.mine && m.kind !== "call";
    body = (
      <span
        className={cx(
          "relative block min-w-[88px] rounded-[18px] px-3 py-[7px]",
          m.kind === "call" && "w-[min(400px,100%)] px-2 pb-2 pt-2",
          first && (m.mine ? "rounded-tr-[6px]" : "rounded-tl-[6px]"),
          mineBubble ? "text-black" : "text-ink",
          m.fresh && "chat-rise",
        )}
        style={{ background: mineBubble ? MINE : THEIRS }}
      >
        {first && <Tail mine={m.mine} fill={mineBubble ? MINE : THEIRS} />}
        {name && <span className={cx("block", m.kind === "call" && "px-1")}>{name}</span>}
        {m.quote && <Quote q={m.quote} mine={mineBubble} onClick={onQuote} />}
        {m.kind === "call" ? (
          <>
            {m.call}
            {m.text && <span className="mt-1.5 block whitespace-pre-wrap break-words px-1 text-[14px] leading-[1.4]">{m.text}</span>}
            <span className="mt-1 flex items-end justify-between gap-2 px-1">
              {reacts || <span />}
              {time}
            </span>
          </>
        ) : (
          <>
            <span className="block whitespace-pre-wrap break-words text-[14.5px] leading-[1.42]">
              {m.text}
              {/* Room for the time and ticks at the end of the last line, as Telegram leaves it. */}
              <span aria-hidden className="inline-block w-[64px]" style={{ width: m.mine ? 70 : 56 }} />
            </span>
            {reacts}
            <span className="absolute bottom-[5px] right-2.5">{time}</span>
          </>
        )}
      </span>
    );
  }

  return (
    <div
      className={cx("group -mx-2 flex gap-2 rounded-[12px] px-2", first ? "mt-2" : "mt-[3px]", flash && "chat-flash", m.mine ? "justify-end" : "justify-start")}
      onContextMenu={onMenu}
    >
      {avatarCol}
      {m.mine && tools}
      <div className={cx("flex min-w-0 max-w-[min(560px,78%)] flex-col", m.mine ? "items-end" : "items-start")}>
        {body}
        {m.failed && (
          <span className="mt-1 flex items-center gap-1.5 text-[12px] text-down">
            <Icon name="alert" size={12} /> {m.failed.reason}
            <button type="button" onClick={m.failed.retry} className="font-semibold text-ink underline-offset-2 hover:underline">
              Retry
            </button>
          </span>
        )}
      </div>
      {!m.mine && tools}
    </div>
  );
}

function ToolButton({ icon, label, onClick }: { icon: "smile" | "reply" | "pin"; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-ink-2 backdrop-blur hover:bg-[#26262b] hover:text-ink">
      {icon === "smile" ? <Glyph name="smile" size={16} /> : <Icon name={icon} size={15} />}
    </button>
  );
}

/** The little curl on the first bubble of a run, pointing at its sender's side. */
function Tail({ mine, fill }: { mine: boolean; fill: string }) {
  return (
    <svg width="9" height="13" viewBox="0 0 9 13" aria-hidden className={cx("absolute top-0", mine ? "-right-[7px]" : "-left-[7px]")}>
      <path d={mine ? "M0 0h9L1.6 9.4C1 10.2 0 9.8 0 8.8z" : "M9 0H0l7.4 9.4c.6.8 1.6.4 1.6-.6z"} fill={fill} />
    </svg>
  );
}

/** The time and, on your own messages, the ticks: a clock while sending, one tick sent, two once read. */
function Meta({ at, ticks, tone }: { at: number; ticks?: ThreadMsg["ticks"]; tone: "mine" | "theirs" | "pill" }) {
  const color = tone === "mine" ? "text-black/55" : tone === "pill" ? "text-white/85" : "text-mute";
  return (
    <span
      className={cx("num inline-flex items-center gap-1 whitespace-nowrap text-[11px] leading-none", color, tone === "pill" && "rounded-full bg-black/60 px-1.5 py-[3px] backdrop-blur")}
      title={new Date(at).toLocaleString("en-US")}
    >
      {clock(at)}
      {ticks === "pending" && <Icon name="history" size={11} aria-label="Sending" />}
      {(ticks === "sent" || ticks === "read") && <Ticks double={ticks === "read"} />}
    </span>
  );
}

function Ticks({ double }: { double: boolean }) {
  return (
    <svg width={double ? 16 : 11} height="11" viewBox={double ? "0 0 16 11" : "0 0 11 11"} aria-label={double ? "Read" : "Sent"} role="img">
      <path d="M1 6.2 3.8 9 10 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {double && <path d="M7.4 8.4 8 9l6.2-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

function Quote({ q, mine, onClick, boxed }: { q: NonNullable<ThreadMsg["quote"]>; mine: boolean; onClick: () => void; boxed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!q.target}
      className={cx(
        "mb-1 flex w-full min-w-0 max-w-[320px] flex-col rounded-[8px] border-l-[3px] py-1 pl-2 pr-2 text-left",
        mine ? "border-black/70 bg-black/[0.07] hover:bg-black/[0.1]" : "border-lavender bg-white/[0.06] hover:bg-white/[0.09]",
        boxed && "bg-[#1d1d21]",
      )}
    >
      <span className={cx("truncate text-[12.5px] font-semibold", mine ? "text-black" : "text-ink")}>{q.name}</span>
      <span className={cx("line-clamp-1 text-[12.5px]", mine ? "text-black/65" : "text-mute")}>{q.text}</span>
    </button>
  );
}

/* ───────── the right-click menu ───────── */

function MessageMenu({
  menu,
  who,
  onClose,
  onMore,
  onReply,
  onReact,
  onPin,
  pinned,
}: {
  menu: Menu;
  who: Who;
  onClose: () => void;
  onMore: () => void;
  onReply?: () => void;
  onReact?: (emoji: string) => void;
  onPin?: () => void;
  pinned: boolean;
}) {
  const { m } = menu;
  const router = useRouter();
  const [emoji, setEmoji] = useState<{ list: string[] } | null>(null);
  useEffect(() => {
    if (!menu.more || emoji) return;
    let alive = true;
    void import("./emoji.json").then((mod) => {
      const groups = (mod.default ?? mod) as unknown as { list: [string, string][] }[];
      if (alive) setEmoji({ list: groups.slice(0, 3).flatMap((g) => g.list.map((x) => x[0])).slice(0, 120) });
    });
    return () => {
      alive = false;
    };
  }, [menu.more, emoji]);

  const items: { label: string; icon: "reply" | "copy" | "pin" | "user"; on: () => void }[] = [];
  if (onReply) items.push({ label: "Reply", icon: "reply", on: onReply });
  if (m.text && m.kind !== "sticker")
    items.push({
      label: "Copy text",
      icon: "copy",
      on: () => {
        void navigator.clipboard?.writeText(m.text).catch(() => {});
        onClose();
      },
    });
  if (onPin) items.push({ label: pinned ? "Unpin" : "Pin", icon: "pin", on: onPin });
  if (!m.mine && who.href) items.push({ label: `${who.name}'s profile`, icon: "user", on: () => { onClose(); router.push(who.href!); } });

  // Keep the menu on screen: open left or up from the pointer near the right or bottom edge.
  const W = 300;
  const H = (onReact ? 58 : 0) + items.length * 44 + 12 + (menu.more ? 220 : 0);
  const left = Math.min(menu.x, window.innerWidth - W - 8);
  const top = Math.min(menu.y, window.innerHeight - H - 8);
  const mineReactions = new Set(m.reactions?.filter((r) => r.mine).map((r) => r.emoji));

  return (
    <div className="fixed inset-0 z-[70]" onMouseDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div
        role="menu"
        onMouseDown={(e) => e.stopPropagation()}
        className="chat-menu-in absolute flex w-[300px] flex-col gap-1.5"
        style={{ left, top, ["--chat-origin" as string]: "top left" }}
      >
        {onReact && (
          <div className="flex items-center gap-0.5 self-start rounded-full bg-[#1d1d21] p-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
            {QUICK_REACTIONS.map((e) => (
              <button key={e} type="button" role="menuitem" onClick={() => onReact(e)} aria-label={`React ${e}`} className={cx("chat-emoji flex h-10 w-10 items-center justify-center rounded-full text-[22px] transition-transform hover:scale-125", mineReactions.has(e) && "bg-white/15")}>
                {e}
              </button>
            ))}
            <button type="button" onClick={onMore} aria-label={menu.more ? "Fewer reactions" : "More reactions"} className="ml-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-ink-2 hover:text-ink">
              <Icon name={menu.more ? "chevronDown" : "plus"} size={16} />
            </button>
          </div>
        )}
        {menu.more && onReact && (
          <div className="chat-scroll grid h-[210px] grid-cols-8 content-start gap-0.5 overflow-y-auto rounded-[14px] bg-[#1d1d21] p-2 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
            {(emoji?.list ?? []).map((e) => (
              <button key={e} type="button" onClick={() => onReact(e)} aria-label={`React ${e}`} className={cx("chat-emoji flex h-8 w-8 items-center justify-center rounded-md text-[20px] hover:bg-white/10", mineReactions.has(e) && "bg-white/15")}>
                {e}
              </button>
            ))}
          </div>
        )}
        {items.length > 0 && (
          <div className="overflow-hidden rounded-[14px] bg-[#1d1d21] py-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
            {items.map((it) => (
              <button key={it.label} type="button" role="menuitem" onClick={it.on} className="flex h-11 w-full items-center gap-3 px-3.5 text-left text-[14px] text-ink hover:bg-white/[0.06]">
                <Icon name={it.icon} size={16} className="text-ink-2" />
                <span className="truncate">{it.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
