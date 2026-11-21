"use client";
/**
 * Chats (2026-11-21): clubs, direct conversations and agents in Telegram Desktop's three panes (`components/chat`).
 * The open chat is in the address: `?c=<club>` (and `&code=` from an invite link), `?dm=<wallet>`, `?f=<folder>`.
 */
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ChatsScreen, asFolder } from "@/components/chat/ChatsScreen";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function Chats() {
  const search = useSearchParams();
  const club = search.get("c");
  const dm = search.get("dm");
  const selected = club ? ({ kind: "club", id: club } as const) : dm && SOLANA_ADDRESS.test(dm) ? ({ kind: "dm", wallet: dm } as const) : null;
  return <ChatsScreen selected={selected} code={search.get("code")} folder={asFolder(search.get("f"))} />;
}

export default function ChatsPage() {
  return (
    <Suspense>
      <Chats />
    </Suspense>
  );
}
