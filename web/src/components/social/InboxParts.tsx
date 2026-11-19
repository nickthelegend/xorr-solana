"use client";
/**
 * The inbox's other two tabs (2026-11-19), the phone's `app/inbox.tsx` Notifications side and `src/social/InboxParts.tsx`
 * FollowRequests: what wanted your attention, newest first (calls from your crews, alerts that went off, and what your
 * agent did that would have pushed a notification), and the requests to follow you, with Accept and Decline for real.
 */
import Link from "next/link";
import { useState } from "react";
import { CrewCrest } from "@/components/CrewCrest";
import { Icon } from "@/components/Icon";
import { VenueLogo } from "@/components/VenueLogo";
import { Empty, Failure, Tabs, cx } from "@/components/ui";
import { callTitle } from "@/lib/crew";
import { describe } from "@/lib/errors";
import { price } from "@/lib/format";
import { chatTime, noticeHref, notices, personName, personSub, type NoticeKind, type NoticeTab, type Profile } from "@/lib/social";
import { load, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";
import { social } from "./api";
import { FollowButtons, PersonAvatar, Pill, RowsSkeleton, relKey, rise } from "./parts";

const BUYS = ["long", "buy", "yes"];

const AGENT_ICON: Record<NoticeKind, string> = {
  "proposal-awaiting": "warning",
  "strategy-blocked": "lock",
  "panic-flatten": "shield",
  "dca-executed": "pulse",
  "allowlist-changed": "key",
  "alert-fired": "bell",
};

export function Notifications() {
  const [tab, setTab] = useState<NoticeTab>("all");
  const calls = useApi("social:feed", social.feed, { refreshMs: 30_000 });
  const alerts = useApi("social:alerts", social.alerts, { refreshMs: 60_000 });
  const activity = useApi("activity", xorr.activity, { refreshMs: 30_000 });
  const now = useNow();
  const items = notices({ calls: calls.data?.calls, alerts: alerts.data, activity: activity.data }, tab);
  const loading = (calls.loading && !calls.data) || (alerts.loading && !alerts.data) || (activity.loading && !activity.data);
  const failed = [
    calls.error && !calls.data && (tab === "all" || tab === "calls") ? { label: "Crew calls", e: calls.error, retry: calls.reload } : null,
    alerts.error && !alerts.data && (tab === "all" || tab === "alerts") ? { label: "Alerts", e: alerts.error, retry: alerts.reload } : null,
    activity.error && !activity.data && (tab === "all" || tab === "agent") ? { label: "Agent", e: activity.error, retry: activity.reload } : null,
  ].filter(Boolean) as { label: string; e: unknown; retry: () => void }[];
  const count = (t: NoticeTab) => notices({ calls: calls.data?.calls, alerts: alerts.data, activity: activity.data }, t).length;

  return (
    <div>
      <div className="scroll flex items-center gap-2 overflow-x-auto px-4 pb-1 pt-3">
        <Tabs
          kind="pill"
          value={tab}
          onChange={setTab}
          items={[
            { value: "all", label: "All" },
            { value: "calls", label: `Calls${calls.data ? ` ${count("calls")}` : ""}` },
            { value: "alerts", label: `Alerts${alerts.data ? ` ${count("alerts")}` : ""}` },
            { value: "agent", label: `Agent${activity.data ? ` ${count("agent")}` : ""}` },
          ]}
        />
      </div>
      {failed.map((f) => (
        <div key={f.label} className="px-4 pt-2">
          <Failure error={f.e} onRetry={f.retry} compact />
        </div>
      ))}
      {loading ? (
        <RowsSkeleton rows={5} />
      ) : items.length === 0 ? (
        <Empty
          art={tab === "calls" ? "call-megaphone" : "alerts-empty"}
          title={tab === "calls" ? "No calls yet" : tab === "alerts" ? "No alert has gone off" : tab === "agent" ? "Your agent hasn’t needed you" : "Nothing needs you"}
          detail={
            tab === "calls"
              ? "Calls from your crews land here."
              : tab === "alerts"
                ? "Set alerts in the phone app."
                : tab === "agent"
                  ? "Trades and questions from your agent show here."
                  : "Crew calls, alerts and your agent show up here."
          }
          action={tab === "agent" ? { label: "Your agents", href: "/agents" } : { label: "Find a crew", href: "/crews" }}
        />
      ) : (
        <ul key={tab} className="divide-y divide-line">
          {items.map((it, i) =>
            it.type === "call" ? (
              <li key={it.key} {...rise(i)}>
                <Link href={`/crews?crew=${encodeURIComponent(it.call.crew.id)}`} className="flex min-h-[68px] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                  <CrewCrest name={it.call.crew.name} size={42} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-bold uppercase", BUYS.includes(it.call.call!.side) ? "bg-up/10 text-up" : "bg-down/10 text-down")}>{it.call.call!.side}</span>
                      <span className="truncate text-[14px] font-semibold">{callTitle(it.call.call!).replace(/^\S+\s/, "")}</span>
                      {it.call.call!.venue && <VenueLogo venue={it.call.call!.venue} size={14} round />}
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-mute">
                      {it.call.crew.name} · {it.call.author.walletShort} · entry {price(it.call.call!.entryPrice)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] text-faint">{chatTime(it.call.createdAt, now || undefined)}</span>
                    {it.call.copiedByMe ? <span className="rounded bg-peri-tint px-1.5 py-0.5 text-[10px] font-semibold text-peri">Copied</span> : null}
                  </span>
                </Link>
              </li>
            ) : it.type === "alert" ? (
              <li key={it.key} style={rise(i).style} className={cx("flex min-h-[68px] items-center gap-3 px-4 py-3", rise(i).className)}>
                <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-raise">
                  <img src="/art/icons/bell.png" alt="" width={26} height={26} className="h-[26px] w-[26px] object-contain" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{it.alert.name}</span>
                  <span className="block truncate text-[12px] text-mute">
                    {it.alert.fireCount && it.alert.fireCount > 1 ? `Went off ${it.alert.fireCount} times` : "Went off"}
                    {it.alert.armed === false ? " · quiet until it clears" : " · watching again"}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-faint">{chatTime(it.alert.lastFiredAt!, now || undefined)}</span>
              </li>
            ) : (
              <li key={it.key} {...rise(i)}>
                <Link href={noticeHref(it.kind)} className="flex min-h-[68px] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                  <span className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-raise">
                    <img src={`/art/icons/${AGENT_ICON[it.kind]}.png`} alt="" width={26} height={26} className="h-[26px] w-[26px] object-contain" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{it.event.action}</span>
                    <span className="block truncate text-[12px] text-mute">
                      {it.event.agent === "xorr" ? "XORR" : it.event.agent} · {it.event.detail}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-faint">{it.at ? chatTime(new Date(it.at).toISOString(), now || undefined) : it.event.t}</span>
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function RequestRow({ r, onDone, i }: { i: number; r: { wallet: string; displayName: string | null; handle: string | null; at: string }; onDone: (w: string, what: "accepted" | "declined") => void }) {
  const p = useApi<Profile | null>(`social:person:${r.wallet}`, () => social.person(r.wallet), { staleMs: 300_000 });
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const now = useNow();
  const name = personName(r);

  async function decide(accept: boolean) {
    if (busy) return;
    setBusy(accept ? "accept" : "decline");
    setProblem(null);
    try {
      const rel = accept ? await social.accept(r.wallet) : await social.decline(r.wallet);
      void load(relKey(r.wallet), async () => ({ ...rel, isMe: false }));
      onDone(r.wallet, accept ? "accepted" : "declined");
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(null);
    }
  }

  return (
    <li style={rise(i).style} className={cx("px-4 py-3", rise(i).className)}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/u/${r.wallet}`} className="flex min-w-0 flex-1 basis-[220px] items-center gap-3 rounded-[12px] transition-colors hover:bg-white/[0.02]">
          <PersonAvatar wallet={r.wallet} avatar={p.data?.avatar} size={48} />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-semibold">{name}</span>
            <span className="num block truncate text-[12px] text-mute">
              {personSub(r, r.wallet)} · asked {chatTime(r.at, now || undefined)}
              {chatTime(r.at, now || undefined).match(/^\d+[mh]$/) ? " ago" : ""}
            </span>
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Pill onClick={() => void decide(true)} disabled={!!busy} className="min-w-[92px]">
            {busy === "accept" ? "Accepting…" : "Accept"}
          </Pill>
          <Pill kind="grey" onClick={() => void decide(false)} disabled={!!busy} className="min-w-[92px]">
            {busy === "decline" ? "Declining…" : "Decline"}
          </Pill>
        </div>
      </div>
      {problem && <p className="mt-2 text-right text-[12px] text-down">{problem}</p>}
    </li>
  );
}

export function FollowRequests() {
  const req = useApi("social:requests", social.requests, { refreshMs: 30_000 });
  const [done, setDone] = useState<Record<string, "accepted" | "declined">>({});
  const all = (req.data?.requests ?? []).filter((r): r is typeof r & { wallet: string } => !!r.wallet);
  const rows = all.filter((r) => !done[r.wallet]);
  const decided = Object.entries(done);
  if (req.error && !req.data) return <Failure error={req.error} onRetry={req.reload} />;
  if (!req.data) return <RowsSkeleton rows={3} mark={48} />;
  return (
    <div>
      {rows.length ? (
        <>
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <img src="/art/scenes/follow.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" />
            <div>
              <div className="text-[14px] font-semibold">{rows.length === 1 ? "1 person wants to follow you" : `${rows.length} people want to follow you`}</div>
              <div className="text-[12px] text-mute">Accept to let them message you.</div>
            </div>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <RequestRow key={r.wallet} i={rows.indexOf(r)} r={r} onDone={(w, what) => setDone((d) => ({ ...d, [w]: what }))} />
            ))}
          </ul>
        </>
      ) : (
        <Empty art="follow" title="No follow requests" detail="New requests to follow you show up here." />
      )}
      {decided.length > 0 && (
        <ul className="border-t border-line px-4 py-2">
          {decided.map(([w, what]) => {
            const r = all.find((x) => x.wallet === w);
            return (
              <li key={w} className="flex items-center gap-2 py-1.5 text-[12px] text-mute">
                <Icon name={what === "accepted" ? "check" : "close"} size={13} className={what === "accepted" ? "text-peri" : "text-faint"} />
                {what === "accepted" ? "Accepted" : "Declined"} {personName(r ?? null, w)}
                {what === "accepted" && (
                  <Link href={`/dm/${w}`} className="ml-auto font-semibold text-peri hover:underline">
                    Message
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Beside Notifications and Requests on a wide screen: callers worth following, from the real board, and where notices come from. */
export function InboxRail({ me }: { me: string | null }) {
  const leaders = useApi("social:leaders", social.leaders, { staleMs: 60_000 });
  const top = (leaders.data?.leaders ?? []).filter((l) => l.wallet !== me).slice(0, 4);
  return (
    <aside className="min-w-0 space-y-3">
      <section className="rounded-panel bg-panel p-1.5">
        <div className="flex items-center justify-between px-2.5 pb-1 pt-2.5">
          <h2 className="text-[13px] font-semibold">Top callers to follow</h2>
          <Link href="/leaderboard" className="text-[12px] font-medium text-peri hover:underline">
            See all
          </Link>
        </div>
        {leaders.error && !leaders.data ? (
          <Failure error={leaders.error} onRetry={leaders.reload} compact className="m-2" />
        ) : !leaders.data ? (
          <RowsSkeleton rows={3} mark={36} />
        ) : top.length ? (
          top.map((l, i) => <RailCaller key={l.userId} i={i} wallet={l.wallet} copies={l.copies} calls={l.calls} />)
        ) : (
          <p className="px-2.5 pb-3 pt-1 text-[12px] text-mute">No one is ranked yet.</p>
        )}
      </section>
      <section className="rounded-panel bg-panel p-4">
        <h2 className="text-[13px] font-semibold">What lands here</h2>
        <ul className="mt-2 space-y-2.5 text-[12px] leading-relaxed text-mute">
          <li className="flex gap-2.5">
            <img src="/art/icons/chat.png" alt="" width={20} height={20} className="h-5 w-5 shrink-0 object-contain" />
            Calls posted in your crews, newest first.
          </li>
          <li className="flex gap-2.5">
            <img src="/art/icons/bell.png" alt="" width={20} height={20} className="h-5 w-5 shrink-0 object-contain" />
            Price alerts when they go off.
          </li>
          <li className="flex gap-2.5">
            <img src="/art/icons/pulse.png" alt="" width={20} height={20} className="h-5 w-5 shrink-0 object-contain" />
            Your agent’s trades and questions.
          </li>
        </ul>
      </section>
    </aside>
  );
}

function RailCaller({ wallet, copies, calls, i }: { wallet: string; copies: number; calls: number; i: number }) {
  const p = useApi<Profile | null>(`social:person:${wallet}`, () => social.person(wallet), { staleMs: 300_000 });
  return (
    <div style={rise(i).style} className={cx("flex min-h-[56px] items-center gap-3 rounded-[12px] px-2.5 py-2", rise(i).className)}>
      <Link href={`/u/${wallet}`} className="flex min-w-0 flex-1 items-center gap-3">
        <PersonAvatar wallet={wallet} avatar={p.data?.avatar} size={36} />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{personName(p.data, wallet)}</span>
          <span className="num block truncate text-[11px] text-mute">
            {copies} {copies === 1 ? "copy" : "copies"} · {calls} {calls === 1 ? "call" : "calls"}
          </span>
        </span>
      </Link>
      <FollowButtons wallet={wallet} message={false} size="sm" />
    </div>
  );
}
