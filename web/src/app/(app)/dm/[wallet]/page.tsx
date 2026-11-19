"use client";
/**
 * A direct conversation, `/dm/<wallet>` (2026-11-19): the phone's `app/dm/[wallet].tsx`. On a wide screen it opens in
 * the messenger beside your other conversations; on a phone it fills the page, with a way back to the inbox.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { Empty } from "@/components/ui";
import { Conversation, MessengerFrame } from "@/components/social/Messenger";
import { Page } from "@/components/social/parts";
import { useAuth } from "@/lib/auth";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function DirectThreadPage() {
  const { wallet: raw } = useParams<{ wallet: string }>();
  const wallet = decodeURIComponent(raw ?? "");
  const { address } = useAuth();
  if (!SOLANA_ADDRESS.test(wallet))
    return (
      <Page>
        <Empty art="search" title="That is not a Solana address" detail="A conversation is opened by the other person's wallet." action={{ label: "Back to the inbox", href: "/inbox" }} />
      </Page>
    );
  if (address && wallet === address)
    return (
      <Page>
        <Empty art="empty-inbox" title="This is your own wallet" detail="You can’t message yourself. Open someone else’s profile and press Message." action={{ label: "Back to the inbox", href: "/inbox" }} />
      </Page>
    );
  return (
    <Page width={1240}>
      <div className="mb-3 hidden min-h-[52px] items-center gap-2 lg:flex">
        <Link href="/inbox" className="text-[20px] font-semibold tracking-[-0.015em] hover:text-ink-2">
          Inbox
        </Link>
      </div>
      <MessengerFrame selected={wallet}>
        <Conversation key={wallet} wallet={wallet} compactBack />
      </MessengerFrame>
    </Page>
  );
}
