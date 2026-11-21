"use client";
/**
 * Chats (2026-11-21): XORR's clubs and conversations in Telegram Desktop's layout. The chat list on the left, the open
 * room in the middle on the doodle wallpaper, and the club's (or person's) info on the right, which stays open beside
 * the room from 1280 px and slides over it below. The open chat lives in the address: `/crews?c=<club>` (with `&code=`
 * from an invite link) and `/crews?dm=<wallet>`; `/dm/<wallet>` opens the same screen. Below 1024 px the list and the
 * room take turns.
 */
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Folder } from "@/lib/crew";
import { load, prime } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import "./chat.css";
import { ChatList, type Selection } from "./ChatList";
import { ClubRoom } from "./ClubRoom";
import { DmRoom } from "./DmRoom";
import { NewClub } from "./NewClub";

const FOLDERS: Folder[] = ["all", "clubs", "dms", "agents"];
export const asFolder = (v: string | null): Folder => (FOLDERS.includes(v as Folder) ? (v as Folder) : "all");

export function ChatsScreen({
  selected,
  code,
  folder: initialFolder = "all",
  className = "h-[calc(100dvh-52px-var(--bar-h))]",
}: {
  selected: Selection;
  code?: string | null;
  folder?: Folder;
  /** The screen's height; the inbox sets its own under its tabs. */
  className?: string;
}) {
  const router = useRouter();
  const { address } = useAuth();
  const [folder, setFolder] = useState<Folder>(initialFolder);
  const [info, setInfo] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1280);
  const [dialog, setDialog] = useState<"create" | "join" | null>(null);

  const select = useCallback(
    (s: Selection) => {
      if (!s) return router.replace(`/crews${folder !== "all" ? `?f=${folder}` : ""}`, { scroll: false });
      const f = folder !== "all" ? `&f=${folder}` : "";
      router.replace(s.kind === "club" ? `/crews?c=${encodeURIComponent(s.id)}${f}` : `/crews?dm=${encodeURIComponent(s.wallet)}${f}`, { scroll: false });
    },
    [router, folder],
  );
  const pickFolder = (f: Folder) => {
    setFolder(f);
    const q = new URLSearchParams(window.location.search);
    if (f === "all") q.delete("f");
    else q.set("f", f);
    router.replace(`${window.location.pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
  };

  const back = (
    <button type="button" onClick={() => select(null)} aria-label="Back to chats" className="-ml-1 flex h-10 w-8 shrink-0 items-center justify-center text-ink-2 hover:text-ink lg:hidden">
      <Icon name="chevronLeft" size={22} strokeWidth={2.2} />
    </button>
  );

  return (
    <div className={cx("grid min-h-[560px] grid-cols-1 overflow-hidden lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]", className)}>
      <aside className={cx("min-h-0 border-r border-line bg-bg", selected ? "hidden lg:block" : "block")}>
        <ChatList me={address} selected={selected} folder={folder} onFolder={pickFolder} onSelect={select} onNew={setDialog} />
      </aside>
      <main className={cx("min-h-0 min-w-0", selected ? "block" : "hidden lg:block")}>
        {selected?.kind === "club" ? (
          <ClubRoom key={selected.id} crew={selected.id} code={code ?? null} info={info} onInfo={setInfo} back={back} />
        ) : selected?.kind === "dm" ? (
          <DmRoom key={selected.wallet} wallet={selected.wallet} me={address} info={info} onInfo={setInfo} back={back} />
        ) : (
          <div className="chat-wall flex h-full items-center justify-center">
            <span className="rounded-full bg-black/55 px-3.5 py-1.5 text-[13px] text-ink-2 backdrop-blur">Select a chat</span>
          </div>
        )}
      </main>
      {dialog && (
        <NewClub
          start={dialog}
          onClose={() => setDialog(null)}
          onDone={(d) => {
            setDialog(null);
            prime(`crew:${d.crew.id}`, d);
            void load("crews:mine", () => xorr.crews("mine"));
            select({ kind: "club", id: d.crew.id });
          }}
        />
      )}
    </div>
  );
}
