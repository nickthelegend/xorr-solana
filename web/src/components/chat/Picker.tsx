"use client";
/**
 * The emoji and sticker panel, Telegram Desktop's (2026-11-21): it opens above the composer's emoji key. Two tabs share
 * one frame. Emoji: a search box, recents, then every category in one scrolling grid, with a category strip at the foot
 * that lights up as you scroll and jumps on a click; a click inserts the emoji. Stickers: the same with recents and one
 * section per pack, the pack covers at the foot; a click sends. The emoji list loads only when the panel first opens.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { Glyph } from "./glyphs";
import { PACKS, recent, remember, searchStickers, stickerById, stickerSrc, type Sticker } from "./stickers";

type Group = { key: string; name: string; list: [string, string][] };
export type PickerTab = "emoji" | "stickers";

let emojiCache: Group[] | null = null;
function useEmoji(): Group[] | null {
  const [groups, setGroups] = useState<Group[] | null>(emojiCache);
  useEffect(() => {
    if (emojiCache) return;
    let alive = true;
    void import("./emoji.json").then((mod) => {
      emojiCache = (mod.default ?? mod) as unknown as Group[];
      if (alive) setGroups(emojiCache);
    });
    return () => {
      alive = false;
    };
  }, []);
  return groups;
}

export function Picker({
  tab,
  onTab,
  onEmoji,
  onSticker,
  onClose,
}: {
  tab: PickerTab;
  onTab: (t: PickerTab) => void;
  onEmoji: (e: string) => void;
  /** Absent where stickers cannot be sent: the panel then shows emoji alone. */
  onSticker?: (s: Sticker) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const t = onSticker ? tab : "emoji";
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (panel.current?.contains(target) || target.closest("[data-picker-key]")) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={t === "emoji" ? "Emoji" : "Stickers"}
      className="chat-menu-in absolute bottom-full right-0 z-40 mb-2 flex h-[420px] w-[372px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[18px] bg-[#141417] shadow-[0_16px_48px_rgba(0,0,0,0.6)]"
      style={{ ["--chat-origin" as string]: "bottom right" }}
    >
      {onSticker && (
        <div className="flex shrink-0 justify-center gap-1 px-3 pt-2.5">
          {(["emoji", "stickers"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={t === k}
              onClick={() => onTab(k)}
              className={cx("inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors", t === k ? "bg-white/[0.1] text-ink" : "text-mute hover:text-ink")}
            >
              <Glyph name={k === "emoji" ? "smile" : "sticker"} size={15} />
              {k === "emoji" ? "Emoji" : "Stickers"}
            </button>
          ))}
        </div>
      )}
      {t === "emoji" ? <EmojiTab onEmoji={onEmoji} /> : <StickerTab onSticker={onSticker!} />}
    </div>
  );
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="mx-3 mt-2.5 flex h-9 shrink-0 items-center gap-2 rounded-full bg-white/[0.06] px-3 text-mute focus-within:text-ink">
      <Icon name="search" size={14} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
      {value && (
        <button type="button" aria-label="Clear" onClick={() => onChange("")} className="text-mute hover:text-ink">
          <Icon name="close" size={13} />
        </button>
      )}
    </label>
  );
}

/** One scrolling grid of sections with a strip at the foot that tracks and jumps to them. */
function useSections(keys: string[]) {
  const body = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const onScroll = () => {
    const el = body.current;
    if (!el) return;
    let cur = keys[0] ?? null;
    for (const k of keys) {
      const h = el.querySelector<HTMLElement>(`[data-section="${k}"]`);
      if (h && h.offsetTop - el.scrollTop <= 24) cur = k;
    }
    setActive(cur);
  };
  const jump = (k: string) => {
    const el = body.current;
    const h = el?.querySelector<HTMLElement>(`[data-section="${k}"]`);
    if (el && h) el.scrollTo({ top: h.offsetTop - 4, behavior: "smooth" });
    setActive(k);
  };
  return { body, active: active ?? keys[0] ?? null, onScroll, jump };
}

function EmojiTab({ onEmoji }: { onEmoji: (e: string) => void }) {
  const groups = useEmoji();
  const [q, setQ] = useState("");
  const [recents, setRecents] = useState<string[]>(() => recent("emoji"));
  const sections = useMemo(() => {
    const all = groups ?? [];
    return [...(recents.length ? [{ key: "recent", name: "Recently used", list: recents.map((e) => [e, e] as [string, string]) }] : []), ...all];
  }, [groups, recents]);
  const { body, active, onScroll, jump } = useSections(sections.map((s) => s.key));
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s || !groups) return null;
    return groups.flatMap((g) => g.list.filter(([, name]) => name.includes(s)).map(([e]) => e)).slice(0, 200);
  }, [q, groups]);
  const pick = (e: string) => {
    remember("emoji", e);
    setRecents(recent("emoji"));
    onEmoji(e);
  };

  return (
    <>
      <Search value={q} onChange={setQ} placeholder="Search emoji" />
      <div ref={body} onScroll={onScroll} className="chat-scroll relative min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {!groups ? (
          <div className="grid grid-cols-9 gap-1 p-1 pt-3">
            {Array.from({ length: 45 }, (_, i) => (
              <span key={i} className="skeleton h-8 w-8 rounded-full" />
            ))}
          </div>
        ) : found ? (
          found.length ? (
            <div className="grid grid-cols-9 pt-2">
              {found.map((e) => (
                <EmojiKey key={e} e={e} onPick={pick} />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-[13px] text-mute">No emoji found</p>
          )
        ) : (
          sections.map((g) => (
            <section key={g.key}>
              <h3 data-section={g.key} className="sticky top-0 z-10 bg-[#141417]/95 px-1.5 pb-1 pt-2.5 text-[12px] font-semibold text-mute backdrop-blur">
                {g.name}
              </h3>
              <div className="grid grid-cols-9">
                {g.list.map(([e]) => (
                  <EmojiKey key={`${g.key}${e}`} e={e} onPick={pick} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      {groups && !found && (
        <div className="flex h-11 shrink-0 items-center justify-between gap-0.5 border-t border-white/[0.06] px-2">
          {sections.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => jump(g.key)}
              aria-label={g.name}
              title={g.name}
              className={cx("flex h-8 w-8 items-center justify-center rounded-full transition-colors", active === g.key ? "bg-white/[0.12]" : "opacity-60 hover:opacity-100")}
            >
              {g.key === "recent" ? <Icon name="history" size={15} /> : <span className="chat-emoji text-[17px]">{g.list[0]?.[0]}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function EmojiKey({ e, onPick }: { e: string; onPick: (e: string) => void }) {
  return (
    <button type="button" onClick={() => onPick(e)} aria-label={e} className="chat-emoji flex h-9 w-full items-center justify-center rounded-lg text-[24px] transition-transform hover:scale-110 hover:bg-white/[0.07]">
      {e}
    </button>
  );
}

function StickerTab({ onSticker }: { onSticker: (s: Sticker) => void }) {
  const [q, setQ] = useState("");
  const [recents] = useState(() => recent("stickers").map((id) => stickerById(id)).filter((s): s is Sticker => !!s));
  const sections = useMemo(
    () => [...(recents.length ? [{ id: "recent", name: "Recently used", cover: "", stickers: recents }] : []), ...PACKS],
    [recents],
  );
  const { body, active, onScroll, jump } = useSections(sections.map((s) => s.id));
  const found = q.trim() ? searchStickers(q) : null;
  const send = (s: Sticker) => {
    remember("stickers", s.id);
    onSticker(s);
  };

  if (!PACKS.length)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-mute">
        <Glyph name="sticker" size={28} />
        <p className="text-[13px]">No sticker packs yet</p>
      </div>
    );

  return (
    <>
      <Search value={q} onChange={setQ} placeholder="Search stickers" />
      <div ref={body} onScroll={onScroll} className="chat-scroll relative min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {found ? (
          found.length ? (
            <div className="grid grid-cols-4 gap-1 pt-2">
              {found.map((s) => (
                <StickerKey key={s.id} s={s} onPick={send} />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-[13px] text-mute">No stickers found</p>
          )
        ) : (
          sections.map((p) => (
            <section key={p.id}>
              <h3 data-section={p.id} className="sticky top-0 z-10 bg-[#141417]/95 px-1.5 pb-1 pt-2.5 text-[12px] font-semibold text-mute backdrop-blur">
                {p.name}
              </h3>
              <div className="grid grid-cols-4 gap-1">
                {p.stickers.map((s) => (
                  <StickerKey key={`${p.id}${s.id}`} s={s} onPick={send} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      {!found && (
        <div className="chat-scroll flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-t border-white/[0.06] px-2">
          {sections.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => jump(p.id)}
              aria-label={p.name}
              title={p.name}
              className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] transition-colors", active === p.id ? "bg-white/[0.12]" : "opacity-70 hover:opacity-100")}
            >
              {p.id === "recent" ? (
                <Icon name="history" size={16} />
              ) : (
                <img src={stickerSrc(p.cover)} alt="" width={28} height={28} loading="lazy" className="h-7 w-7 object-contain" draggable={false} />
              )}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function StickerKey({ s, onPick }: { s: Sticker; onPick: (s: Sticker) => void }) {
  return (
    <button type="button" onClick={() => onPick(s)} aria-label={`Send ${s.word} sticker`} title={s.word} className="flex aspect-square items-center justify-center rounded-[12px] p-1 transition-transform hover:scale-105 hover:bg-white/[0.06] active:scale-95">
      <img src={stickerSrc(s.id)} alt="" width={80} height={80} loading="lazy" className="h-full w-full object-contain" draggable={false} />
    </button>
  );
}
