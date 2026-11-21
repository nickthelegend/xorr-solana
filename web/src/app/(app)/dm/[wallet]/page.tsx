"use client";
/**
 * A direct conversation, `/dm/<wallet>` (2026-11-21): the chats screen with that conversation open, in the same thread
 * as a club.
 */
import { useParams } from "next/navigation";
import { ChatsScreen } from "@/components/chat/ChatsScreen";
import { Lost, Page } from "@/components/social/parts";
import { Empty } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function DirectThreadPage() {
  const { wallet: raw } = useParams<{ wallet: string }>();
  const wallet = decodeURIComponent(raw ?? "");
  const { address } = useAuth();
  if (!SOLANA_ADDRESS.test(wallet))
    return (
      <Page>
        <Lost title="That’s not a wallet address" action={{ label: "Back to chats", href: "/crews?f=dms" }} />
      </Page>
    );
  if (address && wallet === address)
    return (
      <Page>
        <Empty art="empty-inbox" title="This is your own wallet" action={{ label: "Back to chats", href: "/crews?f=dms" }} />
      </Page>
    );
  return <ChatsScreen selected={{ kind: "dm", wallet }} folder="dms" />;
}
