"use client";
/**
 * Safety, `/safety` (2026-11-19): the phone's kill switch (`app/safety.tsx`, `src/wallet/useKillSwitch.ts`) on the web.
 *
 * The state, a title and one line, all from the permission the chain holds (`GET /delegation`); today's cap used and the
 * time left; the two parties; what is scheduled against it; the withdrawal allowlist; and the stop. The stop is held, not
 * clicked, and SIGNS AN ON-CHAIN REVOKE from your own wallet (`./revoke.ts`), so it needs no server to reach every
 * device. A developer session holds no key, so it says so instead of offering a button that could only fail.
 *
 * "Unknown" outranks everything: a read that failed is never shown as "Not granted".
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Failure, Skeleton, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { Glass, Page, PageHead, PillLink, SceneArt, rise } from "@/components/social/parts";
import { stopOnSolana } from "@/components/social/revoke";
import { useAuth } from "@/lib/auth";
import { SOLANA_RPC } from "@/lib/env";
import { describe } from "@/lib/errors";
import { age, shortAddress, usd } from "@/lib/format";
import { PERMISSION_LABEL, capUsed, permissionLine, permissionState, permissionTitle, plural, termLeft, timeLeft, type PermissionState } from "@/lib/social";
import { load, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

const HOLD_MS = 1400;

function Ring({ fraction, value, label, title }: { fraction: number | undefined; value: string; label: string; title: string }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const f = fraction == null ? 0 : Math.min(1, Math.max(0, fraction));
  return (
    <figure className="flex flex-col items-center gap-2" aria-label={title}>
      <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden>
        <circle cx="56" cy="56" r={r} fill="none" stroke="rgb(247 247 248 / 0.07)" strokeWidth="9" />
        {fraction != null && <circle cx="56" cy="56" r={r} fill="none" stroke="var(--color-peri)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 56 56)" />}
        <text x="56" y="61" textAnchor="middle" className="num" fill="var(--color-ink)" fontSize="20" fontWeight="600">
          {value}
        </text>
      </svg>
      <figcaption className="text-[12px] text-mute">{label}</figcaption>
    </figure>
  );
}

/**
 * Held, not clicked (the phone's HoldButton): a round switch whose ring fills for 1.4s and commits when it closes, with
 * a small settle as it does. Enter or Space commits at once, for a keyboard or a screen reader.
 */
function HoldButton({ label, disabled, busy, onCommit }: { label: string; disabled?: boolean; busy?: boolean; onCommit: () => void }) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [settled, setSettled] = useState(0);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    if (!holding) return;
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / HOLD_MS);
      setProgress(p);
      if (p >= 1) {
        setHolding(false);
        setSettled((n) => n + 1);
        commit.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setProgress(0);
    };
  }, [holding]);
  const stop = () => setHolding(false);
  const R = 62;
  const C = 2 * Math.PI * R;
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        disabled={disabled || busy}
        onPointerDown={(e) => {
          if (disabled || busy || e.button !== 0) return;
          setHolding(true);
        }}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled && !busy) {
            e.preventDefault();
            setSettled((n) => n + 1);
            onCommit();
          }
        }}
        aria-label={`${label}. Hold to confirm, or press Enter.`}
        className="sx-press relative flex h-[148px] w-[148px] touch-none select-none items-center justify-center rounded-full bg-down/10 text-down hover:bg-down/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-down/50 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <svg key={settled} viewBox="0 0 148 148" className={cx("pointer-events-none absolute inset-0", settled > 0 && "sx-commit")} aria-hidden>
          <circle cx="74" cy="74" r={R} fill="none" stroke="rgb(255 69 58 / 0.16)" strokeWidth="7" />
          <circle cx="74" cy="74" r={R} fill="none" stroke="var(--color-down)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${C}`} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 74 74)" opacity={progress > 0 ? 1 : 0} />
        </svg>
        <span className="relative flex flex-col items-center gap-1.5">
          <Icon name="lock" size={30} />
          <span className="text-[13px] font-semibold">{busy ? "Stopping…" : progress > 0 ? "Keep holding" : "Hold"}</span>
        </span>
      </button>
      <span className="text-[15px] font-semibold text-ink">{label}</span>
    </div>
  );
}

const DOT: Record<PermissionState, string> = {
  asking: "bg-white/30",
  unknown: "bg-white/30",
  none: "bg-white/30",
  stopped: "bg-white/30",
  live: "bg-peri live-dot",
  expired: "bg-down",
  disconnected: "bg-down",
};

export default function SafetyPage() {
  const auth = useAuth();
  const now = useNow();
  const delegation = useApi("social:delegation", social.delegation, { refreshMs: 30_000, staleMs: 10_000 });
  const agents = useApi("agents", xorr.agents, { staleMs: 30_000 });
  const strategies = useApi("social:strategies", social.strategies, { staleMs: 30_000 });
  const allow = useApi("social:allowlist", social.allowlist, { staleMs: 60_000 });
  const activity = useApi("activity", xorr.activity, { refreshMs: 30_000 });
  const [stage, setStage] = useState<"reading" | "signing" | "landing" | "recording" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);

  const d = delegation.data;
  const state = permissionState(d, { error: delegation.error, now: now || undefined });
  const running =
    agents.data && strategies.data ? { agents: agents.data.filter((a) => a.hired).length, strategies: strategies.data.filter((s) => s.state === "live").length } : undefined;
  const live = state === "live";
  const spent = capUsed(d);
  const term = termLeft(d, now);
  const left = timeLeft(d?.expiresAt, now);
  const events = (activity.data ?? []).filter((e) => e.kind === "risk" || e.kind === "block").slice(0, 5);

  async function stop() {
    setProblem(null);
    if (auth.cannotSign) {
      setProblem(auth.cannotSign);
      return;
    }
    if (!auth.address) {
      setProblem("Your wallet is not ready yet.");
      return;
    }
    try {
      const sig = await stopOnSolana({ owner: auth.address, rpcUrl: SOLANA_RPC, sign: auth.signPrepared, onStage: setStage });
      setStopped(sig);
      void load("social:delegation", social.delegation);
      void load("activity", xorr.activity);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setStage(null);
    }
  }

  return (
    <Page width={1080}>
      <PageHead title="Safety" sub="What your agent may do, and how to stop it" />
      <div className="mt-2 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* The state and the stop */}
        <section className="sx-fade flex flex-col items-center rounded-panel bg-panel px-5 pb-6 pt-6 text-center sm:px-8">
          <SceneArt key={stopped || state === "stopped" ? "paused" : "security"} name={stopped || state === "stopped" ? "agent-paused" : "l-security"} size={156} className={cx("transition-opacity", live || stopped || state === "stopped" ? "opacity-100" : "opacity-80")} />
          <span className="mt-3 inline-flex h-7 items-center gap-2 rounded-full bg-raise px-3 text-[12px] font-semibold">
            <span className={cx("h-[7px] w-[7px] rounded-full", DOT[state])} aria-hidden />
            <span className={state === "live" ? "text-up" : state === "expired" || state === "disconnected" ? "text-down" : "text-mute"}>{PERMISSION_LABEL[state]}</span>
          </span>
          {state === "asking" ? (
            <Skeleton className="mt-4 h-7 w-56" />
          ) : (
            <h2 className="mt-3 text-[24px] font-semibold tracking-[-0.02em]">{stopped ? "Trading is stopped" : permissionTitle(state)}</h2>
          )}
          <p className="mt-1.5 max-w-[420px] text-[14px] leading-relaxed text-mute">
            {stopped ? "Signed by you and confirmed on Solana. Your agent can’t move anything now." : permissionLine(state, running)}
          </p>

          {live && !stopped ? (
            <div className="mt-6 flex w-full max-w-[360px] justify-around">
              <Ring fraction={spent} value={spent == null ? "—" : `${Math.floor(spent * 100 + 1e-9)}%`} label="Cap used today" title={`Cap used today, ${spent == null ? "unknown" : `${Math.floor(spent * 100)}%`}`} />
              <Ring fraction={term} value={left.figure} label="Time left" title={`Time left, ${left.words}`} />
            </div>
          ) : null}

          <div className="mt-6 w-full max-w-[420px]">
            {state === "unknown" ? (
              <Failure error={delegation.error} onRetry={delegation.reload} compact />
            ) : stopped ? (
              <a href={`https://solscan.io/tx/${stopped}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-chip px-4 text-[13px] font-semibold text-ink hover:bg-[#26272a]">
                The stop on Solscan <Icon name="external" size={13} />
              </a>
            ) : live ? (
              <>
                <HoldButton label="Stop all trading" disabled={!!auth.cannotSign} busy={stage !== null} onCommit={() => void stop()} />
                <p className="mt-3 text-[12px] leading-relaxed text-mute">
                  {stage
                    ? { reading: "Reading which accounts name the agent…", signing: "Sign the stop in your wallet…", landing: "Landing it on Solana…", recording: "Confirmed. Telling XORR…" }[stage]
                    : auth.cannotSign
                      ? auth.cannotSign
                      : "Stops all trading, stop-losses too. Your money stays put."}
                </p>
              </>
            ) : state === "asking" ? (
              <Skeleton className="mx-auto h-14 w-full rounded-full" />
            ) : (
              <div className="rounded-[14px] bg-raise px-4 py-3 text-left text-[12px] leading-relaxed text-mute">
                {state === "none"
                  ? "Nothing to stop. Set your agent’s limits in the XORR phone app."
                  : state === "stopped"
                    ? "Resume it from the XORR phone app. Your limits stay the same."
                    : state === "expired"
                      ? "Sign a new one in the XORR phone app. Your money is safe."
                      : "The agent key changed. Reconnect in the XORR phone app. Your money is safe."}
              </div>
            )}
            {problem && (
              <p role="alert" className="mt-3 rounded-[12px] bg-down/10 px-3 py-2 text-[12px] text-down">
                {problem}
              </p>
            )}
          </div>

          {/* How the permission works, in three lines. */}
          <ul className="mt-auto w-full max-w-[420px] space-y-2 pt-8 text-left">
            {[
              { glass: "gauge", title: "A daily cap", line: "The most your agent can spend in a day." },
              { glass: "clock", title: "A run time", line: "It stops by itself when the time is up." },
              { glass: "shield", title: "A kill switch", line: "Hold it here to stop everything at once." },
            ].map((x, i) => (
              <li key={x.title} {...rise(i + 2, "sx-lift flex items-center gap-3 rounded-[14px] bg-raise/60 px-3.5 py-3")}>
                <Glass name={x.glass} size={28} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold">{x.title}</span>
                  <span className="block text-[12px] text-mute">{x.line}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="min-w-0 space-y-4">
          {/* The parties */}
          <section className="rounded-panel bg-panel">
            <div className="flex items-center gap-3 px-4 pt-4">
              <Glass name="key" size={30} />
              <div>
                <h2 className="text-[14px] font-semibold">Permission</h2>
                <p className="text-[12px] text-mute">As the chain holds it</p>
              </div>
            </div>
            {d === undefined && delegation.error ? (
              <p className="px-4 pb-1 pt-3 text-[13px] leading-relaxed text-mute">Couldn’t read it right now. Anything you signed still holds.</p>
            ) : d === undefined ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : d === null ? (
              <p className="px-4 pb-4 pt-3 text-[13px] leading-relaxed text-mute">You haven’t signed one, so no agent can touch your wallet.</p>
            ) : (
              <dl className="mt-2 divide-y divide-line text-[13px]">
                {[
                  ["Your wallet", d.ownerPubkey ? <Addr key="o" a={d.ownerPubkey} /> : "—"],
                  ["Agent key", d.delegatePubkey ? <Addr key="d" a={d.delegatePubkey} /> : "—"],
                  ["Daily cap", `${usd(d.dailyCapUsd)}/day`],
                  ["Left today", d.remainingTodayUsd != null ? usd(d.remainingTodayUsd) : "—"],
                  ["Still approved on-chain", d.allowanceUsd != null ? usd(d.allowanceUsd) : "—"],
                  ["Ends", d.expiresAt ? new Date(d.expiresAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—"],
                ].map(([k, v]) => (
                  <div key={String(k)} className="flex min-h-[44px] items-center justify-between gap-3 px-4 py-2">
                    <dt className="text-mute">{k}</dt>
                    <dd className="num min-w-0 truncate text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="px-4 pb-4 pt-2 text-[11px] leading-relaxed text-faint">The agent can spend approved USDC and sell your stocks. Nothing else.</p>
          </section>

          {/* What can trade, and where money may go */}
          <section className="divide-y divide-line overflow-hidden rounded-panel bg-panel">
            <Line glass="tab-agents" label="Agents hired" value={agents.data ? String(agents.data.filter((a) => a.hired).length) : agents.error ? "Unavailable" : null} href="/agents" />
            <Line glass="pulse" label="Live strategies" value={strategies.data ? String(strategies.data.filter((s) => s.state === "live").length) : strategies.error ? "Unavailable" : null} href="/strategies" />
            <Line
              glass="lock"
              label="Withdrawal allowlist"
              sub={allow.data ? `Money can only go here. New ones wait ${allow.data.coolingOffHours} hours.` : undefined}
              value={allow.data ? plural(allow.data.addresses.length, "address", "addresses") : allow.error ? "Unavailable" : null}
            />
          </section>

          {/* Recent safety events */}
          <section className="rounded-panel bg-panel">
            <h2 className="px-4 pt-4 text-[14px] font-semibold">Recent safety events</h2>
            {activity.error && !activity.data ? (
              <Failure error={activity.error} onRetry={activity.reload} compact className="m-4" />
            ) : !activity.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ) : events.length === 0 ? (
              <p className="px-4 pb-4 pt-2 text-[12px] text-mute">Nothing yet. Grants, stops and blocked trades show here.</p>
            ) : (
              <ul className="mt-1 divide-y divide-line">
                {events.map((e, i) => (
                  <li key={e.id} style={rise(i).style} className={cx("flex items-start gap-3 px-4 py-3", rise(i).className)}>
                    <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", e.kind === "block" ? "bg-down" : "bg-peri")} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">{e.action}</span>
                      <span className="block text-[12px] leading-snug text-mute">{e.detail}</span>
                    </span>
                    <span className="num shrink-0 text-[11px] text-faint">{e.at ? `${age(e.at)} ago` : e.t}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <PillLink href="/help" kind="grey" className="w-full">
            How the permission works
          </PillLink>
        </div>
      </div>
    </Page>
  );
}

function Addr({ a }: { a: string }) {
  return (
    <a href={`https://solscan.io/account/${a}`} target="_blank" rel="noreferrer" className="hover:text-peri" title={a}>
      {shortAddress(a, 6)}
    </a>
  );
}

function Line({ glass, label, sub, value, href }: { glass: string; label: string; sub?: string; value: string | null; href?: string }) {
  const body = (
    <>
      <Glass name={glass} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{label}</span>
        {sub && <span className="block text-[12px] leading-snug text-mute">{sub}</span>}
      </span>
      <span className="num shrink-0 text-[13px] text-ink-2">{value ?? <Skeleton className="h-3.5 w-10" />}</span>
      {href && <Icon name="chevronRight" size={15} className="shrink-0 text-faint" />}
    </>
  );
  return href ? (
    <Link href={href} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.03]">
      {body}
    </Link>
  ) : (
    <div className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">{body}</div>
  );
}
