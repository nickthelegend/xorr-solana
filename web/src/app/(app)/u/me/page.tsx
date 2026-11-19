"use client";
/** `/u/me`: your own profile, under the wallet you are signed in with. */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Page } from "@/components/social/parts";
import { Empty, Skeleton } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function MyProfile() {
  const { address, ready } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (address) router.replace(`/u/${address}`);
  }, [address, router]);
  return (
    <Page>
      {ready && !address ? (
        <Empty icon="wallet" art="deposit" title="Your wallet is still being made" detail="Your profile lives under your Solana wallet. It appears here as soon as the wallet is ready." />
      ) : (
        <div className="space-y-3" aria-busy="true" aria-label="Opening your profile">
          <Skeleton className="h-[184px] w-full rounded-panel" />
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-36" />
        </div>
      )}
    </Page>
  );
}
