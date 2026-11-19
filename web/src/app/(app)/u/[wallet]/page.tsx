"use client";
/**
 * A trader's profile, `/u/<wallet>` (2026-11-19): the phone's `app/u/[wallet].tsx`, the same `ProfileView` for anyone,
 * and your own page (with Edit profile) when the wallet is yours.
 */
import { useParams } from "next/navigation";
import { Empty } from "@/components/ui";
import { Page } from "@/components/social/parts";
import { ProfileView } from "@/components/social/ProfileView";
import { useAuth } from "@/lib/auth";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function TraderPage() {
  const { wallet: raw } = useParams<{ wallet: string }>();
  const wallet = decodeURIComponent(raw ?? "");
  const { address } = useAuth();
  if (!SOLANA_ADDRESS.test(wallet))
    return (
      <Page>
        <Empty art="search" title="That is not a Solana address" detail={`“${wallet.slice(0, 60)}” can’t name a wallet, so there is no profile to show.`} action={{ label: "Top callers", href: "/leaderboard" }} />
      </Page>
    );
  return (
    <Page>
      <ProfileView key={wallet} wallet={wallet} isMe={!!address && address === wallet} />
    </Page>
  );
}
