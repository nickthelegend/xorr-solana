"use client";
/**
 * Inbox, `/inbox` (2026-11-19): the phone's Instagram inbox for traders. Messages (2026-11-21: the chats screen on its
 * DMs folder, so a conversation opens in the same thread as a club); Notifications (club calls, alerts that went off,
 * the agent's asks); and Follow requests to accept or decline. `?tab=` keeps the tab in the address.
 */
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { social } from "@/components/social/api";
import { FollowRequests, InboxRail, Notifications } from "@/components/social/InboxParts";
import { ChatsScreen } from "@/components/chat/ChatsScreen";
import { Page, PageHead, RoundIcon, SlideTabs } from "@/components/social/parts";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";

type Tab = "messages" | "notifications" | "requests";
const TABS: readonly Tab[] = ["messages", "notifications", "requests"];

function InboxInner() {
  const search = useSearchParams();
  const { address } = useAuth();
  const router = useRouter();
  const raw = search.get("tab");
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : "messages";
  const threads = useApi("social:threads", social.threads, { refreshMs: 15_000, staleMs: 5_000 });
  const requests = useApi("social:requests", social.requests, { refreshMs: 30_000 });
  const unread = threads.data?.unread ?? 0;
  const asks = requests.data?.requests.length ?? 0;
  const go = (t: Tab) => router.replace(t === "messages" ? "/inbox" : `/inbox?tab=${t}`, { scroll: false });

  const tabs = (
    <div className="scroll overflow-x-auto">
      <SlideTabs
        value={tab}
        onChange={go}
        items={[
          { value: "messages", label: <span className="inline-flex items-center gap-1.5">Messages{unread ? <Count n={unread} /> : null}</span> },
          { value: "notifications", label: "Notifications" },
          { value: "requests", label: <span className="inline-flex items-center gap-1.5">Requests{asks ? <Count n={asks} /> : null}</span> },
        ]}
      />
    </div>
  );

  return (
    <Page width={1240}>
      <PageHead title="Inbox" actions={<RoundIcon icon="search" label="Find people" href="/u" />} />
      <div className="mb-3 border-b border-line">{tabs}</div>
      {tab === "messages" ? (
        <div key="messages" className="overflow-hidden rounded-panel">
          <ChatsScreen selected={null} folder="dms" className="h-[min(780px,calc(100dvh-52px-var(--bar-h)-180px))]" />
        </div>
      ) : (
        <div key={tab} className="sx-fade grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 self-start overflow-hidden rounded-panel bg-panel">{tab === "notifications" ? <Notifications /> : <FollowRequests />}</div>
          <InboxRail me={address} />
        </div>
      )}
    </Page>
  );
}

function Count({ n }: { n: number }) {
  return <span className="num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-btn px-1 text-[10px] font-bold text-btn-ink">{n > 99 ? "99+" : n}</span>;
}

export default function InboxPage() {
  return (
    <Suspense>
      <InboxInner />
    </Suspense>
  );
}
