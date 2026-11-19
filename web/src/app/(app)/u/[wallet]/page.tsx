"use client";
/**
 * A trader's profile, `/u/<wallet>` (2026-11-19): the phone's `app/u/[wallet].tsx`, the same `ProfileView` for anyone,
 * and your own page (with Edit profile) when the wallet is yours.
 */
import { useParams } from "next/navigation";
import { Lost, Page } from "@/components/social/parts";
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
        <Lost title="That’s not a wallet address" detail="Check the link and try again." action={{ label: "Find people", href: "/u" }} />
      </Page>
    );
  return (
    <Page>
      <ProfileView key={wallet} wallet={wallet} isMe={!!address && address === wallet} />
    </Page>
  );
}
