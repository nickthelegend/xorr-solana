"use client";
/**
 * Settings, `/settings` (2026-11-20, v10): grouped rows on black under headings, as the phone's You tab and Coinbase's
 * settings lay them out, the sections down the left. Account, wallet, agents and safety, trading, notifications,
 * appearance, help and legal, the session, and what this build is talking to.
 *
 * Every switch is wired to something real: whether your agents may trade (`/agents/stop` and `/agents/resume`), their
 * risk profile (`/agents/risk-profile`), each kind of phone notification (`/notifications/prefs`), the Quick Buy amounts
 * and the motion preference (this browser). A row whose source did not answer says so ("Unavailable"), never "None".
 * Signing out ends this browser's session only; the on-chain permission stays, and the row says so.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { SolGlyph } from "@/components/Shell";
import { VenueLogo } from "@/components/VenueLogo";
import { CopyButton, Skeleton, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { LEGAL } from "@/components/social/legal";
import { Page, PageHead, PersonAvatar, Pill, rise } from "@/components/social/parts";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { duration, shortAddress, units, usd } from "@/lib/format";
import { useMotionPref, setMotionPref } from "@/lib/prefs";
import { setQuickBuy, useQuickBuy } from "@/lib/quickBuy";
import { PERMISSION_LABEL, permissionState, personName, personSub, plural } from "@/lib/social";
import { prime, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

/** The settings routes this page writes (server/src/agents/routes.ts, server/src/routes/index.ts). */
type Stopped = { stopped: boolean; since: number | null };
type RiskRead = { active: string; settings: { maxTradeUsd: number; cooldownMinutes: number } & Record<string, unknown>; options: { profile: string; blurb: string }[] };
type NotifPref = { kind: string; label: string; detail: string; enabled: boolean };
const settingsApi = {
  stopped: () => api.get<Stopped>("/agents/stopped"),
  stop: () => api.post<Stopped>("/agents/stop", {}),
  resume: () => api.post<Stopped>("/agents/resume", {}),
  risk: () => api.get<RiskRead>("/agents/risk-profile"),
  setRisk: (profile: string) => api.post<{ active: string; settings: RiskRead["settings"] }>("/agents/risk-profile", { profile }),
  prefs: () => api.get<NotifPref[]>("/notifications/prefs"),
  setPref: (kind: string, enabled: boolean) => api.post<{ ok: true; kind: string; enabled: boolean }>("/notifications/prefs", { kind, enabled }),
};

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: "account", label: "Account", icon: "user" },
  { id: "wallet", label: "Wallet", icon: "wallet" },
  { id: "agents", label: "Agents and safety", icon: "robot" },
  { id: "trading", label: "Trading", icon: "bolt" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "appearance", label: "Appearance", icon: "sparkle" },
  { id: "legal", label: "Help and legal", icon: "info" },
  { id: "session", label: "Session", icon: "logout" },
];

/** An icon in a quiet round well, the row's leading mark. */
function Mark({ icon }: { icon: IconName }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raise text-ink-2">
      <Icon name={icon} size={16} />
    </span>
  );
}

/** A settings row: a mark, the label (and one line under it), the value or control on the right, a chevron when it opens something. */
function Row({ icon, mark, label, sub, value, href, onClick, tone, external }: { icon?: IconName; mark?: ReactNode; label: ReactNode; sub?: ReactNode; value?: ReactNode; href?: string; onClick?: () => void; tone?: "down"; external?: boolean }) {
  const body = (
    <>
      {mark ?? (icon ? <Mark icon={icon} /> : null)}
      <span className="min-w-0 flex-1">
        <span className={cx("block text-[14px] font-medium", tone === "down" && "text-down")}>{label}</span>
        {sub && <span className="mt-0.5 block text-[12px] leading-snug text-mute">{sub}</span>}
      </span>
      {value != null && <span className="min-w-0 max-w-[60%] shrink-0 text-right text-[13px] text-ink-2">{value}</span>}
      {(href || onClick) && <Icon name={external ? "external" : "chevronRight"} size={external ? 13 : 15} className="shrink-0 text-faint" />}
    </>
  );
  const cls = "flex min-h-[60px] w-full items-center gap-3 py-2.5 text-left";
  if (href)
    return external ? (
      <a href={href} target="_blank" rel="noreferrer" className={cx(cls, "-mx-2 px-2 transition-colors hover:bg-white/[0.03]")}>
        {body}
      </a>
    ) : (
      <Link href={href} className={cx(cls, "-mx-2 rounded-[10px] px-2 transition-colors hover:bg-white/[0.03]")}>
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cx(cls, "-mx-2 w-[calc(100%+16px)] rounded-[10px] px-2 transition-colors hover:bg-white/[0.03]")}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

/** A real on/off switch: white when on, a quiet track when off, busy while the server answers. */
function Switch({ on, onChange, label, busy, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; busy?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy || disabled}
      onClick={() => onChange(!on)}
      className={cx(
        "relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:cursor-not-allowed",
        on ? "bg-ink" : "bg-white/[0.14]",
        (busy || disabled) && "opacity-50",
      )}
    >
      <span className={cx("absolute left-[3px] h-5 w-5 rounded-full shadow transition-transform duration-200", on ? "translate-x-[18px] bg-black" : "translate-x-0 bg-ink")} />
    </button>
  );
}

function Group({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: ReactNode }) {
  const enter = rise(Math.max(0, SECTIONS.findIndex((s) => s.id === id)));
  return (
    <section id={id} style={enter.style} className={cx("scroll-mt-[120px]", enter.className)}>
      <h2 className="pb-1 text-[12px] font-medium uppercase tracking-[0.07em] text-faint">{title}</h2>
      <div className="divide-y divide-line border-y border-line">{children}</div>
      {note && <p className="mt-2 text-[11px] leading-relaxed text-faint">{note}</p>}
    </section>
  );
}

const reading = <Skeleton className="ml-auto h-3.5 w-20" />;

export default function SettingsPage() {
  const auth = useAuth();
  const router = useRouter();
  const now = useNow();
  const profile = useApi("profile:me", xorr.profile, { staleMs: 60_000 });
  const wallet = useApi("wallet", xorr.wallet, { staleMs: 60_000 });
  const wallets = useApi("wallets", xorr.wallets, { staleMs: 60_000 });
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const health = useApi("social:health", social.health, { staleMs: 60_000 });
  const delegation = useApi("social:delegation", social.delegation, { staleMs: 15_000 });
  const allow = useApi("social:allowlist", social.allowlist, { staleMs: 60_000 });
  const alerts = useApi("social:alerts", social.alerts, { staleMs: 60_000 });
  const threads = useApi("social:threads", social.threads, { staleMs: 15_000 });
  const requests = useApi("social:requests", social.requests, { staleMs: 30_000 });
  const stopped = useApi("settings:stopped", settingsApi.stopped, { staleMs: 15_000 });
  const risk = useApi("settings:risk", settingsApi.risk, { staleMs: 60_000 });
  const prefs = useApi("settings:prefs", settingsApi.prefs, { staleMs: 60_000 });
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const quick = useQuickBuy();
  const motion = useMotionPref();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ where: string; text: string } | null>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [outError, setOutError] = useState<string | null>(null);
  const [active, setActive] = useState<string>("account");

  // The section in view lights in the left column.
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const p = profile.data;
  const address = auth.address ?? p?.wallet ?? null;
  const state = permissionState(delegation.data, { error: delegation.error, now: now || undefined });
  const sol = bal.data?.holdings?.find((h) => h.symbol === "SOL")?.units;
  const usdc = bal.data?.holdings?.find((h) => h.symbol === "USDC")?.units;
  const chain = wallet.data?.chain ?? wallet.data?.cluster ?? health.data?.chain ?? null;
  const amounts = quick.amounts ?? (presets.data?.buySol.slice(0, 3) as [string, string, string] | undefined);

  /** Run one write, keep its row busy, and say the server's refusal beside that row. */
  async function write(where: string, fn: () => Promise<void>) {
    setBusy(where);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem({ where, text: describe(e).detail });
    } finally {
      setBusy(null);
    }
  }
  const said = (where: string) => (problem?.where === where ? <span className="block text-[12px] text-down">{problem.text}</span> : null);

  async function signOut() {
    if (!confirmOut) {
      setConfirmOut(true);
      return;
    }
    setOutError(null);
    try {
      await auth.logout();
      router.replace("/login");
    } catch (e) {
      setConfirmOut(false);
      setOutError(describe(e).detail);
    }
  }

  return (
    <Page width={1080}>
      <PageHead title="Settings" />
      <div className="mt-2 grid grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-[72px] space-y-0.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={cx("flex h-10 items-center gap-2.5 rounded-[12px] px-2.5 text-[13px] transition-colors", active === s.id ? "bg-white/[0.07] font-medium text-ink" : "text-mute hover:bg-white/[0.04] hover:text-ink")}
                >
                  <Icon name={s.icon} size={15} className={active === s.id ? "text-ink" : "text-faint"} />
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 max-w-[720px] space-y-9">
          <Group id="account" title="Account">
            <Row
              href="/profile/edit"
              mark={address ? <PersonAvatar wallet={address} avatar={p?.avatar} size={44} /> : <span className="skeleton block h-11 w-11 rounded-full" />}
              label={profile.loading && !p ? <Skeleton className="h-4 w-32" /> : personName(p, address)}
              sub={address ? personSub(p, address) : undefined}
              value="Edit profile"
            />
            <Row icon="lock" label="Signed in with" value={auth.mode === "dev" ? "Developer sign-in" : auth.email ?? "Privy"} sub={auth.mode === "dev" ? "Can’t sign trades" : undefined} />
            {address && <Row icon="star" label="Your public profile" href={`/u/${address}`} value="View" />}
          </Group>

          <Group id="wallet" title="Wallet">
            <Row
              mark={<VenueLogo venue="solana" size={36} round />}
              label="Address"
              sub={address ? <span className="num break-all">{address}</span> : undefined}
              value={
                address ? (
                  <span className="inline-flex items-center gap-1">
                    <CopyButton value={address} label="Copy address" className="h-8 w-8 justify-center rounded-full hover:bg-white/5" />
                    <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" aria-label="Open on Solscan" className="hit inline-flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
                      <Icon name="external" size={13} />
                    </a>
                  </span>
                ) : wallet.error ? (
                  "Unavailable"
                ) : (
                  reading
                )
              }
            />
            <Row
              icon="wallet"
              label="Balance"
              value={
                bal.data ? (
                  <span className="num inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <SolGlyph size={10} />
                      {units(sol ?? 0, 4)}
                    </span>
                    <span className="text-faint">·</span>
                    <span>{units(usdc ?? 0, 2)} USDC</span>
                  </span>
                ) : bal.error ? (
                  "Unavailable"
                ) : (
                  reading
                )
              }
            />
            <Row icon="layers" label="Wallets on this account" value={wallets.data ? plural(wallets.data.length, "wallet") : wallets.error ? "Unavailable" : reading} sub={wallet.data ? `Trading from the ${wallet.data.kind} wallet` : undefined} />
            <Row mark={<VenueLogo venue="solana" size={36} round />} label="Network" value={chain ?? (wallet.error && health.error ? "Unavailable" : reading)} />
          </Group>

          <Group id="agents" title="Agents and safety" note="The on-chain permission is the stop that does not depend on this server: revoke it in Safety.">
            <Row
              icon="robot"
              label="Agents may trade"
              sub={
                <>
                  {stopped.data ? (stopped.data.stopped ? `Stopped${stopped.data.since ? ` ${new Date(stopped.data.since).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}` : "Running inside your limits") : stopped.error ? describe(stopped.error).detail : "Reading"}
                  {said("stop")}
                </>
              }
              value={
                stopped.data ? (
                  <Switch
                    label="Agents may trade"
                    on={!stopped.data.stopped}
                    busy={busy === "stop"}
                    onChange={(on) => void write("stop", async () => prime("settings:stopped", on ? await settingsApi.resume() : await settingsApi.stop()))}
                  />
                ) : stopped.error ? (
                  "Unavailable"
                ) : (
                  reading
                )
              }
            />
            <div className="py-3">
              <div className="flex items-center gap-3">
                <Mark icon="target" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">Risk profile</span>
                  <span className="mt-0.5 block text-[12px] text-mute">
                    {risk.data ? `Entries up to ${usd(risk.data.settings.maxTradeUsd)} · ${risk.data.settings.cooldownMinutes} min between entries` : risk.error ? describe(risk.error).detail : "Reading"}
                  </span>
                  {said("risk")}
                </span>
              </div>
              {risk.data && (
                <div role="radiogroup" aria-label="Risk profile" className="ml-12 mt-3 grid grid-cols-3 gap-1 rounded-full bg-white/[0.05] p-1 sm:max-w-[420px]">
                  {risk.data.options.map((o) => (
                    <button
                      key={o.profile}
                      type="button"
                      role="radio"
                      aria-checked={risk.data!.active === o.profile}
                      title={o.blurb}
                      disabled={busy === "risk"}
                      onClick={() =>
                        void write("risk", async () => {
                          const r = await settingsApi.setRisk(o.profile);
                          prime("settings:risk", { ...risk.data!, active: r.active, settings: r.settings });
                        })
                      }
                      className={cx(
                        "h-8 rounded-full text-[12px] font-semibold capitalize transition-colors",
                        risk.data!.active === o.profile ? "bg-ink text-black" : "text-mute hover:text-ink",
                      )}
                    >
                      {o.profile}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Row
              icon="lock"
              label="Agent permission"
              href="/safety"
              value={
                state === "asking" ? (
                  reading
                ) : (
                  <span className={cx("inline-flex items-center gap-1.5", state === "expired" || state === "disconnected" ? "text-down" : "text-ink-2")}>
                    <span className={cx("h-2 w-2 rounded-full", state === "live" ? "bg-up" : state === "expired" || state === "disconnected" ? "bg-down" : "bg-white/25")} aria-hidden />
                    {PERMISSION_LABEL[state]}
                  </span>
                )
              }
            />
            <Row icon="coins" label="Daily cap" value={delegation.data ? `${usd(delegation.data.dailyCapUsd)} a day` : delegation.data === null ? "None signed" : delegation.error ? "Unavailable" : reading} />
            <Row icon="link" label="Withdrawal allowlist" href="/safety" sub={allow.data ? `New addresses wait ${allow.data.coolingOffHours}h` : undefined} value={allow.data ? plural(allow.data.addresses.length, "address", "addresses") : allow.error ? "Unavailable" : reading} />
            <Row icon="bell" label="Price alerts" href="/settings/alerts" value={alerts.data ? plural(alerts.data.length, "alert") : alerts.error ? "Unavailable" : reading} />
          </Group>

          <Group id="trading" title="Trading" note="Quick Buy amounts are kept in this browser.">
            <div className="flex flex-wrap items-center gap-3 py-3">
              <Mark icon="bolt" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">Quick Buy amounts</span>
                <span className="mt-0.5 block text-[12px] text-mute">SOL spent by each Buy chip, preset {quick.preset + 1} active</span>
              </span>
              <div className="flex items-center gap-1.5">
                {(["P1", "P2", "P3"] as const).map((label, i) => (
                  <label key={label} className={cx("flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px]", quick.preset === i ? "bg-select" : "bg-white/[0.05]")}>
                    <button type="button" onClick={() => setQuickBuy({ preset: i as 0 | 1 | 2 })} className={cx("font-semibold", quick.preset === i ? "text-ink" : "text-mute")} aria-pressed={quick.preset === i}>
                      {label}
                    </button>
                    <input
                      aria-label={`Quick Buy ${label} in SOL`}
                      inputMode="decimal"
                      disabled={!amounts}
                      value={amounts?.[i] ?? ""}
                      placeholder={presets.error ? "—" : "0.0"}
                      onChange={(e) => {
                        if (!amounts) return;
                        const next = [...amounts] as [string, string, string];
                        next[i] = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 10);
                        setQuickBuy({ amounts: next });
                      }}
                      className="num w-12 bg-transparent text-ink outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
            <Row icon="refresh" label="Reset to the server's amounts" sub={presets.data ? presets.data.buySol.slice(0, 3).join(" · ") + " SOL" : undefined} onClick={() => setQuickBuy({ amounts: null })} />
          </Group>

          <Group id="notifications" title="Notifications" note="Sent to the XORR phone app on this account.">
            {prefs.error && !prefs.data ? (
              <Row icon="bell" label="Phone notifications" value="Unavailable" sub={describe(prefs.error).detail} />
            ) : !prefs.data ? (
              <div className="space-y-2 py-3">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : (
              prefs.data.map((n) => (
                <Row
                  key={n.kind}
                  icon={n.kind === "strategy-blocked" ? "alert" : n.kind === "alert-fired" ? "bell" : n.kind === "proposal-awaiting" ? "robot" : n.kind === "panic-flatten" ? "flame" : "check"}
                  label={n.label}
                  sub={
                    <>
                      {n.detail}
                      {said(`pref:${n.kind}`)}
                    </>
                  }
                  value={
                    <Switch
                      label={n.label}
                      on={n.enabled}
                      busy={busy === `pref:${n.kind}`}
                      onChange={(on) =>
                        void write(`pref:${n.kind}`, async () => {
                          await settingsApi.setPref(n.kind, on);
                          prime("settings:prefs", prefs.data!.map((x) => (x.kind === n.kind ? { ...x, enabled: on } : x)));
                        })
                      }
                    />
                  }
                />
              ))
            )}
            <Row icon="chat" label="Messages" href="/inbox" value={threads.data ? (threads.data.unread ? `${threads.data.unread} unread` : "All read") : threads.error ? "Unavailable" : reading} />
            <Row icon="users" label="Follow requests" href="/inbox?tab=requests" value={requests.data ? (requests.data.requests.length ? plural(requests.data.requests.length, "waiting", "waiting") : "None") : requests.error ? "Unavailable" : reading} />
          </Group>

          <Group id="appearance" title="Appearance">
            <Row icon="sparkle" label="Theme" value="Dark" sub="XORR is black and white with a little lavender" />
            <Row
              icon="pulse"
              label="Reduce motion"
              sub={motion === "system" ? "Following your system setting" : "On in this browser"}
              value={<Switch label="Reduce motion" on={motion === "reduced"} onChange={(on) => setMotionPref(on ? "reduced" : "system")} />}
            />
          </Group>

          <Group id="legal" title="Help and legal" note="Draft · not legal advice">
            <Row icon="info" label="How XORR works" href="/help" />
            {(["terms", "privacy", "risk"] as const).map((k) => (
              <Row key={k} icon={k === "terms" ? "list" : k === "privacy" ? "lock" : "alert"} label={LEGAL[k]!.title} sub={LEGAL[k]!.updated} onClick={() => setDoc(k)} />
            ))}
            <Row
              icon="pulse"
              label="XORR server"
              sub={health.data ? `Up ${duration((health.data.uptimeSec ?? 0) * 1000)}${health.data.version ? ` · ${health.data.version}` : ""}` : undefined}
              value={
                health.data ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cx("h-2 w-2 rounded-full", health.data.status === "ok" ? "bg-up" : health.data.ok ? "bg-warn" : "bg-down")} aria-hidden />
                    <span className="capitalize">{health.data.status}</span>
                  </span>
                ) : health.error ? (
                  "Unreachable"
                ) : (
                  reading
                )
              }
            />
            <Row icon="grid" label="Agent permission contract" value={health.data?.delegation ? <span className="num">{shortAddress(health.data.delegation, 4)}</span> : health.error ? "Unavailable" : reading} />
          </Group>

          <Group id="session" title="Session">
            <Row
              icon="logout"
              label={confirmOut ? "Press again to sign out" : "Sign out"}
              tone="down"
              sub={confirmOut ? "Your agent and money stay as they are" : "Your agent keeps running"}
              onClick={() => void signOut()}
            />
            {confirmOut && <Row icon="close" label="Keep me signed in" onClick={() => setConfirmOut(false)} />}
            {outError && <p className="py-2.5 text-[12px] text-down">{outError}</p>}
          </Group>
        </div>
      </div>

      {doc && <LegalDialog doc={doc} onClose={() => setDoc(null)} />}
    </Page>
  );
}

function LegalDialog({ doc, onClose }: { doc: string; onClose: () => void }) {
  const d = LEGAL[doc];
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  if (!d) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={d.title} onMouseDown={(e) => e.stopPropagation()} className="sx-bubble flex max-h-[88dvh] w-full max-w-[680px] flex-col rounded-t-[22px] bg-panel sm:rounded-[22px]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold">{d.title}</h2>
            <p className="text-[12px] text-mute">{d.updated}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="scroll overflow-y-auto px-5 py-4">
          {d.sections.map((s) => (
            <section key={s.heading} className="mb-5">
              <h3 className="text-[14px] font-semibold">{s.heading}</h3>
              {s.paragraphs.map((t, i) => (
                <p key={i} className="mt-2 text-[13px] leading-relaxed text-ink-2">
                  {t}
                </p>
              ))}
            </section>
          ))}
          <p className="border-t border-line pt-3 text-[12px] leading-relaxed text-faint">{d.footer}</p>
        </div>
        <div className="border-t border-line px-5 py-3">
          <Pill kind="grey" onClick={onClose} className="w-full">
            Done
          </Pill>
        </div>
      </div>
    </div>
  );
}
