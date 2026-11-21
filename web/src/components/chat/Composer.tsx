"use client";
/**
 * The composer every chat shares (2026-11-21), Clashy's `chat-composer.tsx` on the web: a reply bar when you are
 * answering someone, then one rounded field with the paperclip (Share a trade), the message (Enter sends, Shift+Enter
 * breaks the line) and the emoji key, and a round button beside it that is the sticker key while the field is empty and
 * turns into the white paper plane once there is something to send.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { Glyph } from "./glyphs";
import { Picker, type PickerTab } from "./Picker";
import type { Sticker } from "./stickers";

export function Composer({
  placeholder,
  closed,
  max,
  onSend,
  onSticker,
  reply,
  onCancelReply,
  share,
  above,
  focusKey,
}: {
  placeholder: string;
  /** In place of the field when you cannot post here (join first, follow each other first). */
  closed?: ReactNode;
  max: number;
  onSend: (text: string) => Promise<boolean>;
  /** Absent until the room can carry stickers. */
  onSticker?: (s: Sticker) => void;
  reply?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  /** The paperclip's one item; absent hides the paperclip. */
  share?: { label: string; disabled?: string | null; onClick: () => void } | null;
  /** A panel over the field (the trade picker). */
  above?: ReactNode;
  /** Focus the field when this changes (a new reply). */
  focusKey?: string | null;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [picker, setPicker] = useState<PickerTab | null>(null);
  const [attach, setAttach] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = draft.trim();
  const over = draft.length > max;

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  }, [draft]);
  useEffect(() => {
    if (focusKey) field.current?.focus();
  }, [focusKey]);
  useEffect(() => {
    if (!attach) return;
    const close = () => setAttach(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [attach]);

  async function send() {
    if (!text || sending || over) return;
    setSending(true);
    const ok = await onSend(text);
    setSending(false);
    if (ok) setDraft("");
    field.current?.focus();
  }

  function insert(e: string) {
    const el = field.current;
    if (!el) return setDraft((d) => d + e);
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + e + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + e.length, start + e.length);
    });
  }

  if (closed) return <div className="shrink-0 px-3 pb-3 pt-2 sm:px-6">{closed}</div>;

  return (
    <div className="shrink-0 px-3 pb-3 pt-1.5 sm:px-6">
      <div className="mx-auto w-full max-w-[860px]">
        {above}
        {reply && (
          <div className="chat-rise mb-1.5 flex items-center gap-2.5 rounded-[14px] bg-[#141417] px-3 py-2">
            <Icon name="reply" size={16} className="shrink-0 text-lavender" />
            <span className="min-w-0 flex-1 border-l-2 border-lavender pl-2.5">
              <span className="block truncate text-[12.5px] font-semibold text-ink">Reply to {reply.name}</span>
              <span className="block truncate text-[12.5px] text-mute">{reply.text}</span>
            </span>
            <button type="button" onClick={onCancelReply} aria-label="Cancel reply" className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
              <Icon name="close" size={15} />
            </button>
          </div>
        )}
        <div className="relative flex items-end gap-2">
          <div className="flex min-h-[46px] min-w-0 flex-1 items-end rounded-[23px] bg-[#1d1d21] pl-1.5 pr-1.5">
            {share && (
              <span className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setAttach((a) => !a)}
                  aria-label="Attach"
                  aria-expanded={attach}
                  className={cx("flex h-[46px] w-10 items-center justify-center text-mute transition-colors hover:text-ink", attach && "text-ink")}
                >
                  <Glyph name="clip" size={21} />
                </button>
                {attach && (
                  <span onMouseDown={(e) => e.stopPropagation()} className="chat-menu-in absolute bottom-full left-0 z-30 mb-2 w-[230px] overflow-hidden rounded-[14px] bg-[#1d1d21] py-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]" style={{ ["--chat-origin" as string]: "bottom left" }}>
                    <button
                      type="button"
                      disabled={!!share.disabled}
                      onClick={() => {
                        setAttach(false);
                        share.onClick();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-up/15 text-up">
                        <Glyph name="trade" size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className={cx("block text-[14px] font-medium", share.disabled ? "text-mute" : "text-ink")}>{share.label}</span>
                        {share.disabled && <span className="block text-[11.5px] text-faint">{share.disabled}</span>}
                      </span>
                    </button>
                  </span>
                )}
              </span>
            )}
            <textarea
              ref={field}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={placeholder}
              aria-label={placeholder}
              className={cx("chat-scroll max-h-[160px] min-w-0 flex-1 resize-none bg-transparent py-[13px] text-[14.5px] leading-[20px] text-ink outline-none placeholder:text-faint", !share && "pl-2.5")}
            />
            {over && <span className="num self-center pr-1 text-[11px] text-down">{max - draft.length}</span>}
            <button
              type="button"
              data-picker-key
              onClick={() => setPicker((p) => (p === "emoji" ? null : "emoji"))}
              aria-label="Emoji"
              aria-expanded={picker != null}
              className={cx("flex h-[46px] w-10 items-center justify-center transition-colors hover:text-ink", picker ? "text-ink" : "text-mute")}
            >
              <Glyph name="smile" size={21} />
            </button>
          </div>
          {text ? (
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || over}
              aria-label="Send"
              className="chat-pop flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-btn text-btn-ink transition-colors hover:bg-btn-hover disabled:opacity-50"
            >
              <Glyph name="plane" size={20} strokeWidth={2} />
            </button>
          ) : (
            <button
              type="button"
              data-picker-key
              disabled={!onSticker}
              onClick={() => setPicker((p) => (p === "stickers" ? null : "stickers"))}
              aria-label="Stickers"
              title={onSticker ? "Stickers" : undefined}
              className={cx("flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[#1d1d21] transition-colors hover:text-ink disabled:opacity-40", picker === "stickers" ? "text-ink" : "text-mute")}
            >
              <Glyph name="sticker" size={21} />
            </button>
          )}
          {picker && (
            <Picker
              tab={picker}
              onTab={setPicker}
              onEmoji={insert}
              onSticker={
                onSticker &&
                ((s) => {
                  setPicker(null);
                  onSticker(s);
                })
              }
              onClose={() => setPicker(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
