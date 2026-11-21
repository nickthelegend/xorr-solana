"use client";
/**
 * The chat list, Telegram Desktop's left column (2026-11-21): Chats with the new-club pencil, a search box, the folder
 * tabs All · Clubs · DMs · Agents with their unread counts, and one row per chat (avatar, name, the last message with
 * who sent it, the time, a lavender unread pill), the ones you pinned first. Typing searches your chats, public clubs
 * and people. Clubs come from `/crews?scope=mine`, conversations from `/social/dm`, agents from `/agents`.
 */
import { useEffect, useMemo, useState } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { useShell } from "@/components/Shell";
import { social } from "@/components/social/api";
import { PersonAvatar } from "@/components/social/parts";
import { Failure, Skeleton, cx } from "@/components/ui";
import { chatMatches, chatTime, clubUnread, orderChats, type ChatKey, type Folder } from "@/lib/crew";
import { describe } from "@/lib/errors";
import { personName, shortWallet } from "@/lib/social";
import { FACE_BG } from "@/lib/theme";
import type { Agent, CrewSummary } from "@/lib/types";
import { load, prime, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";
import { chat } from "./api";
import { Glyph } from "./glyphs";
import { seedReads, togglePin, usePins, useReads } from "./local";
import { usePeople } from "./people";
import { stickerById } from "./stickers";
import type { DmSummary } from "./types";

export type Selection = { kind: "club"; id: string } | { kind: "dm"; wallet: string } | null;

type Row = {
  key: ChatKey;
  at: number;
  name: string;
  avatar: React.ReactNode;
  preview: React.ReactNode;
  time: string | null;
  unread: number | "dot" | 0;
  open: () => void;
  folder: Exclude<Folder, "all">;
  search: (string | null | undefined)[];
};

const FOLDERS: { value: Folder; label: string }[] = [
  { value: "all", label: "All" },
  { value: "clubs", label: "Clubs" },
  { value: "dms", label: "DMs" },
  { value: "agents", label: "Agents" },
];

export function ChatList({
  me,
  selected,
  folder,
  onFolder,
  onSelect,
  onNew,
}: {
  me: string | null;
  selected: Selection;
  folder: Folder;
  onFolder: (f: Folder) => void;
  onSelect: (s: Selection) => void;
  onNew: (mode: "create" | "join") => void;
}) {
  const now = useNow();
  const clubs = useApi("crews:mine", () => xorr.crews("mine"), { refreshMs: 15_000, staleMs: 5_000 });
  const threads = useApi("social:threads", social.threads, { refreshMs: 15_000, staleMs: 5_000 });
  const agents = useApi("agents", xorr.agents, { staleMs: 60_000 });
  const pins = usePins();
  const reads = useReads();
  const { openChat } = useShell();
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState<{ key: ChatKey; x: number; y: number } | null>(null);
  const [newMenu, setNewMenu] = useState(false);
  const myShort = me ? shortWallet(me) : null;
  const dmWallets = useMemo(() => (threads.data?.threads ?? []).map((t) => t.with.wallet).filter((w): w is string => !!w), [threads.data]);
  const people = usePeople(dmWallets);

  // A club seen for the first time on this browser counts as read up to its last message.
  useEffect(() => {
    if (clubs.data) seedReads(clubs.data.crews.map((c) => ({ crew: c.id, at: c.lastMessage?.createdAt ?? c.createdAt })));
  }, [clubs.data]);

  useEffect(() => {
    if (!menu && !newMenu) return;
    const close = () => {
      setMenu(null);
      setNewMenu(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menu, newMenu]);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const c of clubs.data?.crews ?? []) {
      const l = c.lastMessage;
      const mine = !!l && !!myShort && l.author === myShort;
      out.push({
        key: `club:${c.id}`,
        at: Date.parse(l?.createdAt ?? c.createdAt),
        name: c.name,
        avatar: <CrewCrest name={c.name} size={50} />,
        preview: clubPreview(c, mine),
        time: now ? chatTime(Date.parse(l?.createdAt ?? c.createdAt), now) : null,
        unread: clubUnread(l, reads[c.id] ?? null, myShort) ? "dot" : 0,
        open: () => onSelect({ kind: "club", id: c.id }),
        folder: "clubs",
        search: [c.name, c.handle],
      });
    }
    for (const t of threads.data?.threads ?? []) {
      const w = t.with.wallet;
      if (!w) continue;
      const name = personName(t.with, w);
      out.push({
        key: `dm:${w}`,
        at: Date.parse(t.last.at),
        name,
        avatar: <PersonAvatar wallet={w} avatar={people.get(w)?.avatar ?? null} size={50} />,
        preview: (
          <>
            {t.last.fromMe && <span className="text-ink-2">You: </span>}
            {(t as DmSummary).last.kind === "sticker" ? <span className="text-ink-2">{stickerById(t.last.body)?.emoji ?? ""} Sticker</span> : t.last.body}
          </>
        ),
        time: now ? chatTime(Date.parse(t.last.at), now) : null,
        unread: t.unread,
        open: () => onSelect({ kind: "dm", wallet: w }),
        folder: "dms",
        search: [name, t.with.handle, w],
      });
    }
    for (const a of (agents.data ?? []).filter((x) => x.hired)) {
      out.push({
        key: `agent:${a.id}`,
        at: 0,
        name: a.name,
        avatar: <AgentOrb agent={a} size={50} />,
        preview: a.role,
        time: null,
        unread: 0,
        open: () => openChat(undefined, a.id),
        folder: "agents",
        search: [a.name, a.role],
      });
    }
    return out;
  }, [clubs.data, threads.data, agents.data, people, reads, myShort, now, onSelect, openChat]);

  const counts = useMemo(() => {
    const n = (f: Exclude<Folder, "all">) => rows.filter((r) => r.folder === f && r.unread).length;
    return { all: rows.filter((r) => r.unread).length, clubs: n("clubs"), dms: n("dms"), agents: 0 };
  }, [rows]);

  const shown = useMemo(
    () => orderChats(rows.filter((r) => (folder === "all" || r.folder === folder) && chatMatches(q, ...r.search)), pins),
    [rows, folder, q, pins],
  );
  const loading = (folder === "all" || folder === "clubs") && clubs.loading && !clubs.data;
  const activeKey: ChatKey | null = selected ? (selected.kind === "club" ? `club:${selected.id}` : `dm:${selected.wallet}`) : null;
  const searching = q.trim().length >= 2;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-[60px] shrink-0 items-center justify-between px-4">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Chats</h1>
        <span className="relative">
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setNewMenu((v) => !v)}
            aria-label="New club"
            aria-expanded={newMenu}
            className="flex h-10 w-10 items-center justify-center rounded-full text-ink-2 hover:bg-white/[0.06] hover:text-ink"
          >
            <Glyph name="pencil" size={19} />
          </button>
          {newMenu && (
            <span onMouseDown={(e) => e.stopPropagation()} className="chat-menu-in absolute right-0 top-full z-40 mt-1 w-[210px] overflow-hidden rounded-[14px] bg-[#1d1d21] py-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]" style={{ ["--chat-origin" as string]: "top right" }}>
              {(
                [
                  ["create", "users", "New club"],
                  ["join", "link", "Join with a code"],
                ] as const
              ).map(([mode, icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setNewMenu(false);
                    onNew(mode);
                  }}
                  className="flex h-11 w-full items-center gap-3 px-3.5 text-left text-[14px] hover:bg-white/[0.06]"
                >
                  <Icon name={icon} size={16} className="text-ink-2" />
                  {label}
                </button>
              ))}
            </span>
          )}
        </span>
      </div>
      <label className="mx-3 flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#1d1d21] px-3.5 text-mute focus-within:text-ink">
        <Icon name="search" size={15} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search chats, clubs and people" className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint" />
        {q && (
          <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="text-mute hover:text-ink">
            <Icon name="close" size={14} />
          </button>
        )}
      </label>
      <div role="tablist" aria-label="Folders" className="mt-2 flex shrink-0 gap-1 border-b border-line px-2">
        {FOLDERS.map((f) => {
          const on = folder === f.value;
          const n = counts[f.value];
          return (
            <button
              key={f.value}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => onFolder(f.value)}
              className={cx("relative flex h-10 items-center gap-1.5 px-2.5 text-[13.5px] font-medium transition-colors", on ? "text-ink" : "text-mute hover:text-ink")}
            >
              {f.label}
              {n > 0 && <span className="num flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white/[0.14] px-1 text-[11px] font-semibold text-ink">{n}</span>}
              {on && <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-t-full bg-ink" />}
            </button>
          );
        })}
      </div>

      <div className="scroll min-h-0 flex-1 overflow-y-auto py-1">
        {clubs.error && !clubs.data && (folder === "all" || folder === "clubs") ? (
          <Failure error={clubs.error} compact className="m-3" onRetry={clubs.reload} />
        ) : loading ? (
          <div className="space-y-1 px-2 pt-1">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-2">
                <Skeleton className="h-[50px] w-[50px] rounded-full" />
                <span className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-3/4" />
                </span>
              </div>
            ))}
          </div>
        ) : (
          <>
            {shown.length === 0 && !searching && <FolderEmpty folder={folder} onNew={onNew} agentsError={agents.error} />}
            <ul>
              {shown.map((r) => (
                <li key={r.key}>
                  <ChatRow
                    r={r}
                    active={activeKey === r.key}
                    pinned={pins.includes(r.key)}
                    onMenu={(e) => {
                      e.preventDefault();
                      setMenu({ key: r.key, x: e.clientX, y: e.clientY });
                    }}
                  />
                </li>
              ))}
            </ul>
            {searching ? (
              <GlobalResults q={q} mine={clubs.data?.crews ?? []} known={dmWallets} me={me} onSelect={onSelect} />
            ) : (
              (folder === "clubs" || (folder === "all" && (clubs.data?.crews.length ?? 0) === 0)) && <PublicClubs mine={clubs.data?.crews ?? []} onSelect={onSelect} />
            )}
          </>
        )}
      </div>

      {menu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="chat-menu-in fixed z-[70] w-[200px] overflow-hidden rounded-[14px] bg-[#1d1d21] py-1 shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
          style={{ left: Math.min(menu.x, window.innerWidth - 210), top: Math.min(menu.y, window.innerHeight - 60) }}
        >
          <button
            type="button"
            onClick={() => {
              togglePin(menu.key);
              setMenu(null);
            }}
            className="flex h-11 w-full items-center gap-3 px-3.5 text-left text-[14px] hover:bg-white/[0.06]"
          >
            <Icon name="pin" size={16} className="text-ink-2" />
            {pins.includes(menu.key) ? "Unpin" : "Pin to top"}
          </button>
        </div>
      )}
    </div>
  );
}

function clubPreview(c: CrewSummary, mine: boolean): React.ReactNode {
  const l = c.lastMessage;
  if (!l) return <span className="text-faint">@{c.handle}</span>;
  if (l.kind === "system") return <span className="text-faint">{l.text}</span>;
  const who = mine ? "You" : l.author;
  const sticker = (l.kind as string) === "sticker" ? stickerById(l.text) : null;
  const body =
    l.kind === "call" ? <span className="text-ink-2">Call</span> : (l.kind as string) === "sticker" ? <span className="text-ink-2">{sticker ? `${sticker.emoji} Sticker` : "Sticker"}</span> : l.text;
  return (
    <>
      <span className="text-ink-2">{who}: </span>
      {body}
    </>
  );
}

function ChatRow({ r, active, pinned, onMenu }: { r: Row; active: boolean; pinned: boolean; onMenu: (e: React.MouseEvent) => void }) {
  return (
    <button
      type="button"
      onClick={r.open}
      onContextMenu={onMenu}
      aria-current={active ? "true" : undefined}
      className={cx("mx-1.5 flex w-[calc(100%-12px)] items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors", active ? "bg-white/[0.09]" : "hover:bg-white/[0.04]")}
    >
      <span className="shrink-0">{r.avatar}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ink">{r.name}</span>
          {r.time && <span className={cx("num shrink-0 text-[12px]", r.unread ? "text-ink" : "text-mute")}>{r.time}</span>}
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="line-clamp-1 min-w-0 flex-1 break-all text-[13px] leading-[18px] text-mute">{r.preview}</span>
          {r.unread === "dot" ? (
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-lavender" aria-label="New messages" />
          ) : r.unread ? (
            <span className="num flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-lavender px-1.5 text-[11.5px] font-bold text-[#160F33]">{r.unread > 99 ? "99+" : r.unread}</span>
          ) : pinned ? (
            <Icon name="pin" size={13} className="shrink-0 text-faint" aria-label="Pinned" />
          ) : null}
        </span>
      </span>
    </button>
  );
}

/** An agent's orb: the app's one neutral grey ground with its initials (the server's own colours are not drawn). */
export function AgentOrb({ agent, size }: { agent: Pick<Agent, "name">; size: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: Math.round(size * 0.36), background: FACE_BG }} aria-hidden>
      {agent.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    </span>
  );
}

function FolderEmpty({ folder, onNew, agentsError }: { folder: Folder; onNew: (m: "create" | "join") => void; agentsError?: unknown }) {
  if (folder === "agents")
    return agentsError ? (
      <p className="px-5 py-6 text-center text-[12.5px] text-down">{describe(agentsError).detail}</p>
    ) : (
      <EmptyNote art="agent-thinking" title="No agents yet" action={{ label: "Hire an agent", href: "/agents" }} />
    );
  if (folder === "dms") return <EmptyNote art="empty-inbox" title="No messages yet" action={{ label: "Find people", href: "/u" }} />;
  return <EmptyNote art="crew" title="No clubs yet" action={{ label: "New club", onClick: () => onNew("create") }} />;
}

function EmptyNote({ art, title, action }: { art: string; title: string; action: { label: string; href?: string; onClick?: () => void } }) {
  return (
    <div className="flex flex-col items-center px-6 pb-2 pt-8 text-center">
      <img src={`/art/scenes/${art}.png`} alt="" width={88} height={88} className="float h-[88px] w-[88px] object-contain" />
      <p className="mt-2 text-[14px] font-semibold">{title}</p>
      {action.href ? (
        <a href={action.href} className="mt-2.5 inline-flex h-9 items-center rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink hover:bg-btn-hover">
          {action.label}
        </a>
      ) : (
        <button type="button" onClick={action.onClick} className="mt-2.5 inline-flex h-9 items-center rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink hover:bg-btn-hover">
          {action.label}
        </button>
      )}
    </div>
  );
}

/** Public clubs you are not in, the biggest first, each a tap from joining. */
function PublicClubs({ mine, onSelect }: { mine: CrewSummary[]; onSelect: (s: Selection) => void }) {
  const discover = useApi("chat:discover:", () => chat.discover(""), { staleMs: 60_000 });
  const list = (discover.data?.crews ?? []).filter((c) => !mine.some((m) => m.id === c.id));
  if (discover.error && !discover.data) return <Failure error={discover.error} compact className="m-3" onRetry={discover.reload} />;
  if (!list.length) return null;
  return (
    <Group title="Public clubs">
      {list.map((c) => (
        <ClubResult key={c.id} c={c} onSelect={onSelect} />
      ))}
    </Group>
  );
}

function ClubResult({ c, onSelect }: { c: CrewSummary; onSelect: (s: Selection) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function join() {
    setBusy(true);
    setProblem(null);
    try {
      const d = await xorr.joinCrew(c.id);
      prime(`crew:${c.id}`, d);
      await load("crews:mine", () => xorr.crews("mine"));
      onSelect({ kind: "club", id: c.id });
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="mx-1.5 flex items-center gap-3 rounded-[14px] px-2.5 py-2 hover:bg-white/[0.04]">
      <button type="button" onClick={() => onSelect({ kind: "club", id: c.id })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <CrewCrest name={c.name} size={44} />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold">{c.name}</span>
          <span className="num block truncate text-[12.5px] text-mute">
            {c.memberCount} {c.memberCount === 1 ? "member" : "members"} · {c.callCount} {c.callCount === 1 ? "call" : "calls"}
          </span>
          {problem && <span className="block text-[12px] text-down">{problem}</span>}
        </span>
      </button>
      {c.myRole ? null : c.privacy === "public" ? (
        <button type="button" disabled={busy} onClick={() => void join()} className="h-8 shrink-0 rounded-full bg-btn px-3.5 text-[12.5px] font-semibold text-btn-ink hover:bg-btn-hover disabled:opacity-50">
          {busy ? "…" : "Join"}
        </button>
      ) : null}
    </li>
  );
}

/** What a search finds beyond your own chats: public clubs by name or handle, and people by name, handle or wallet. */
function GlobalResults({ q, mine, known, me, onSelect }: { q: string; mine: CrewSummary[]; known: string[]; me: string | null; onSelect: (s: Selection) => void }) {
  const [term, setTerm] = useState(q.trim());
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const clubs = useApi(term.length >= 2 ? `chat:discover:${term}` : null, () => chat.discover(term), { staleMs: 30_000 });
  const found = useApi(term.length >= 2 ? `chat:people:${term}` : null, () => social.search(term), { staleMs: 30_000 });
  const clubList = (clubs.data?.crews ?? []).filter((c) => !mine.some((m) => m.id === c.id));
  const peopleList = (found.data?.people ?? []).filter((p) => p.wallet && p.wallet !== me && !known.includes(p.wallet));
  const busy = (clubs.loading && !clubs.data) || (found.loading && !found.data);
  return (
    <>
      {clubList.length > 0 && (
        <Group title="Public clubs">
          {clubList.map((c) => (
            <ClubResult key={c.id} c={c} onSelect={onSelect} />
          ))}
        </Group>
      )}
      {peopleList.length > 0 && (
        <Group title="People">
          {peopleList.map((p) => (
            <li key={p.wallet}>
              <button type="button" onClick={() => onSelect({ kind: "dm", wallet: p.wallet! })} className="mx-1.5 flex w-[calc(100%-12px)] items-center gap-3 rounded-[14px] px-2.5 py-2 text-left hover:bg-white/[0.04]">
                <PersonAvatar wallet={p.wallet!} avatar={p.avatar ?? null} size={44} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{personName(p, p.wallet)}</span>
                  <span className="num block truncate text-[12.5px] text-mute">{p.handle ? `@${p.handle}` : shortWallet(p.wallet)}</span>
                </span>
              </button>
            </li>
          ))}
        </Group>
      )}
      {busy && <p className="px-5 py-3 text-[12.5px] text-mute">Searching…</p>}
      {!busy && clubList.length === 0 && peopleList.length === 0 && <p className="px-5 py-4 text-[13px] text-mute">Nothing else matches “{term}”</p>}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-2">
      <h3 className="px-4 pb-1 pt-2 text-[12px] font-semibold text-mute">{title}</h3>
      <ul>{children}</ul>
    </section>
  );
}
