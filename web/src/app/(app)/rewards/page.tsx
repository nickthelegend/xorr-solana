"use client";
/**
 * Rewards: what XORR actually has, which is closed-beta invites (`/beta/me`). Your codes, how many people joined from
 * them, and a share link that opens the invite page with the code filled in. No tiers, points or cashback: XORR has none.
 */
import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { Badge, Button, CopyButton, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { duration } from "@/lib/format";
import type { BetaInviteCode } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

function useOrigin() {
  return useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
}

function shareLink(origin: string, code: string) {
  return `${origin}/invite?code=${encodeURIComponent(code)}`;
}

function status(c: BetaInviteCode, now: number) {
  if (c.revoked) return { label: "Revoked", tone: "down" as const };
  if (c.expiresAt && Date.parse(c.expiresAt) < now) return { label: "Expired", tone: "mute" as const };
  if (c.left <= 0) return { label: "Used up", tone: "mute" as const };
  return { label: `${c.left} left`, tone: "up" as const };
}

export default function RewardsPage() {
  const me = useApi("beta:me", xorr.betaMe);
  const origin = useOrigin();
  const [shared, setShared] = useState<string | null>(null);
  const now = useNow();
  const live = (me.data?.codes ?? []).find((c) => status(c, now).tone === "up");

  async function share(code: string) {
    const url = shareLink(origin, code);
    try {
      const canShare = "share" in navigator;
      if (canShare) await navigator.share({ title: "Join me on XORR", text: "An invite to XORR's closed beta.", url });
      else await navigator.clipboard.writeText(url);
      setShared(canShare ? "Shared" : "Link copied");
    } catch {
      // The person closed the share sheet; nothing to say.
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-3 py-5 lg:px-5">
      <section className="relative flex flex-col items-center overflow-hidden rounded-panel bg-panel px-4 pb-8 pt-10 text-center">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-6 h-48 w-48 -translate-x-1/2 rounded-full bg-blue/25 blur-3xl" />
        {/* Two agents waving at each other (2026-11-19 art), for bringing a friend in. */}
        <img src="/art/scenes/follow.png" alt="" width={150} height={150} className="relative h-[150px] w-[150px] object-contain" />
        {me.error && !me.data ? (
          <Failure error={me.error} onRetry={me.reload} />
        ) : !me.data ? (
          <Skeleton className="mt-6 h-10 w-56" />
        ) : (
          <>
            <p className="relative mt-6 text-[13px] text-mute">{me.data.member ? `Member since ${new Date(me.data.joinedAt!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : me.data.gate ? "Closed beta" : "Open access on this server"}</p>
            <h1 className="relative mt-1 text-[30px] font-semibold tracking-[-0.02em]">
              <span className="num">{me.data.joinedFromMyCodes}</span> <span className="text-mute">joined from your invites</span>
            </h1>
            <p className="relative mt-2 text-[13px] text-mute">
              Each member can bring in <span className="num text-ink">{me.data.invitesPerMember}</span> people while XORR is invite-only.
            </p>
            <div className="relative mt-5 flex gap-2">
              {live ? (
                <>
                  <Button icon="share" onClick={() => void share(live.code)}>
                    Share invite
                  </Button>
                  <span className="flex h-8 items-center gap-2 rounded-md border border-line-strong px-3 text-[12px]">
                    <span className="num font-semibold">{live.display}</span>
                    <CopyButton value={live.display} label="Copy code" />
                  </span>
                </>
              ) : (
                <p className="text-[12px] text-faint">{me.data.codes.length ? "All your codes are used or expired." : "Your invite codes appear here once you are a member."}</p>
              )}
            </div>
            {shared && <p className="relative mt-2 text-[12px] text-up">{shared}</p>}
          </>
        )}
      </section>

      {/* How it works, in three steps: only what the beta gate actually does. */}
      <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {[
          { glass: "gem", title: "Share your code", detail: "Send the link or the code. The link opens XORR's invite page with it filled in." },
          { glass: "key", title: "They redeem it", detail: "A friend signs in and redeems the code; each use counts against its limit." },
          { glass: "star", title: "They are in", detail: "They join the beta with their own wallet, and show in your joined count." },
        ].map((st, i) => (
          <li key={st.title} className="flex items-start gap-3 rounded-panel bg-panel p-4">
            <img src={`/art/icons/${st.glass}.png`} alt="" width={32} height={32} className="h-8 w-8 shrink-0" />
            <div>
              <p className="text-[13px] font-semibold">
                <span className="num mr-1.5 text-faint">{i + 1}</span>
                {st.title}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-mute">{st.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="mt-3 overflow-hidden rounded-panel bg-panel">
        <header className="flex h-11 items-center justify-between border-b border-line px-4">
          <h2 className="text-[13px] font-semibold">Your invite codes</h2>
          <span className="text-[11px] text-faint">A code works until its uses run out or it expires</span>
        </header>
        {!me.data ? (
          <div className="p-4">
            <Skeleton className="h-10" />
          </div>
        ) : me.data.codes.length === 0 ? (
          <Empty icon="gift" art="follow" title="No invite codes yet" detail={me.data.gate ? "Codes are issued to members." : "This server has the beta gate off, so nobody needs a code to join."} />
        ) : (
          <>
          {/* Phones get one card per code instead of a table that scrolls sideways. */}
          <ul className="sm:hidden">
            {me.data.codes.map((c) => {
              const s = status(c, now);
              return (
                <li key={c.code} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="num flex items-center gap-2 text-[14px] font-semibold">
                      {c.display} <CopyButton value={c.display} label="Copy code" />
                    </div>
                    <div className="num mt-0.5 text-[11px] text-mute">
                      {c.uses}/{c.maxUses} used · {c.joined} joined · {c.expiresAt ? (Date.parse(c.expiresAt) > now ? `expires in ${duration(Date.parse(c.expiresAt) - now)}` : "expired") : "never expires"}
                    </div>
                  </div>
                  <Badge tone={s.tone}>{s.label}</Badge>
                  <button type="button" aria-label={`Share ${c.display}`} disabled={s.tone !== "up"} onClick={() => void share(c.code)} className={cx("flex h-11 w-11 items-center justify-center rounded-full", s.tone === "up" ? "bg-raise text-peri" : "text-faint")}>
                    <Icon name="share" size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="scroll hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[640px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-9 border-b border-line">
                  <th className="px-4 font-normal">Code</th>
                  <th className="px-4 font-normal">Used</th>
                  <th className="px-4 font-normal">Joined</th>
                  <th className="px-4 font-normal">Expires</th>
                  <th className="px-4 font-normal">Status</th>
                  <th className="px-4 text-right font-normal">Share</th>
                </tr>
              </thead>
              <tbody>
                {me.data.codes.map((c) => {
                  const s = status(c, now);
                  return (
                    <tr key={c.code} className="h-12 border-b border-line">
                      <td className="px-4">
                        <span className="num flex items-center gap-2 font-semibold">
                          {c.display} <CopyButton value={c.display} label="Copy code" />
                        </span>
                      </td>
                      <td className="num px-4">
                        {c.uses}/{c.maxUses}
                      </td>
                      <td className="num px-4">{c.joined}</td>
                      <td className="px-4 text-mute">{c.expiresAt ? (Date.parse(c.expiresAt) > now ? `in ${duration(Date.parse(c.expiresAt) - now)}` : "expired") : "Never"}</td>
                      <td className="px-4">
                        <Badge tone={s.tone}>{s.label}</Badge>
                      </td>
                      <td className="px-4 text-right">
                        <button type="button" disabled={s.tone !== "up"} onClick={() => void share(c.code)} className={cx("inline-flex items-center gap-1 text-[12px]", s.tone === "up" ? "text-peri hover:underline" : "text-faint")}>
                          <Icon name="share" size={12} /> Link
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
