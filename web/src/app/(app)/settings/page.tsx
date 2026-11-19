"use client";
/**
 * Settings, `/settings` (2026-11-19): the phone's `app/settings.tsx` laid out as Coinbase lays out its settings on a wide
 * screen, the sections down the left and one panel each on the right. Account, wallet, network, the agent's permission,
 * notifications, help and legal, the session, and what this build is talking to.
 *
 * Every value is read: a row whose source did not answer says so ("Unavailable") rather than "None", which would be a
 * claim about the account. Signing out ends this browser's session only; the on-chain permission stays as it is, and
 * the row says so, so nobody reads it as the kill switch.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { SolGlyph } from "@/components/Shell";
import { VenueLogo } from "@/components/VenueLogo";
import { CopyButton, Skeleton, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { LEGAL } from "@/components/social/legal";
import { Glass, Page, PageHead, PersonAvatar, Pill } from "@/components/social/parts";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { duration, shortAddress, units, usd } from "@/lib/format";
import { PERMISSION_LABEL, permissionState, personName, personSub, plural } from "@/lib/social";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

const SECTIONS = [
  { id: "account", label: "Account", glass: "tab-home" },
  { id: "wallet", label: "Wallet", glass: "wallet" },
  { id: "network", label: "Network", glass: "compass" },
  { id: "permission", label: "Agent permission", glass: "shield" },
  { id: "notifications", label: "Notifications", glass: "bell" },
  { id: "help", label: "Help and legal", glass: "book" },
  { id: "session", label: "Session", glass: "door" },
  { id: "about", label: "About", glass: "gauge" },
] as const;

/** A settings row: a glass mark, the label (and a line under it), the value on the right, a chevron when it opens something. */
function Row({ glass, mark, label, sub, value, href, onClick, tone, external }: { glass?: string; mark?: ReactNode; label: ReactNode; sub?: ReactNode; value?: ReactNode; href?: string; onClick?: () => void; tone?: "down" | "mute"; external?: boolean }) {
  const body = (
    <>
      {mark ?? (glass ? <Glass name={glass} size={28} /> : null)}
      <span className="min-w-0 flex-1">
        <span className={cx("block text-[14px] font-medium", tone === "down" && "text-down")}>{label}</span>
        {sub && <span className="mt-0.5 block text-[12px] leading-snug text-mute">{sub}</span>}
      </span>
      {value != null && <span className="min-w-0 max-w-[55%] shrink-0 truncate text-right text-[13px] text-ink-2">{value}</span>}
      {(href || onClick) && <Icon name={external ? "external" : "chevronRight"} size={external ? 13 : 15} className="shrink-0 text-faint" />}
    </>
  );
  const cls = "flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left";
  if (href)
    return external ? (
      <a href={href} target="_blank" rel="noreferrer" className={cx(cls, "transition-colors hover:bg-white/[0.03]")}>
        {body}
      </a>
    ) : (
      <Link href={href} className={cx(cls, "transition-colors hover:bg-white/[0.03]")}>
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cx(cls, "transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-peri/50")}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

function Group({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-[120px]">
      <h2 className="mb-2 px-1 text-[13px] font-semibold text-ink-2">{title}</h2>
      <div className="divide-y divide-line overflow-hidden rounded-panel bg-panel">{children}</div>
      {note && <p className="mt-2 px-1 text-[11px] leading-relaxed text-faint">{note}</p>}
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
      <PageHead title="Settings" sub={address ? `Signed in as ${personName(p, address)}` : undefined} />
      <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-[72px] space-y-0.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={cx("flex h-10 items-center gap-2.5 rounded-[12px] px-2.5 text-[13px] transition-colors", active === s.id ? "bg-white/[0.07] font-medium text-ink" : "text-mute hover:bg-white/[0.04] hover:text-ink")}
                >
                  <Glass name={s.glass} size={20} />
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          <Group id="account" title="Account" note="Your name, handle, bio and avatar are public to anyone signed in. Nothing else about your account is.">
            <Row
              href="/profile/edit"
              mark={address ? <PersonAvatar wallet={address} avatar={p?.avatar} size={44} /> : <span className="skeleton block h-11 w-11 rounded-full" />}
              label={profile.loading && !p ? <Skeleton className="h-4 w-32" /> : personName(p, address)}
              sub={address ? personSub(p, address) : undefined}
              value="Edit profile"
            />
            <Row glass="key" label="Signed in with" value={auth.mode === "dev" ? "Developer sign-in" : auth.email ?? "Privy"} sub={auth.mode === "dev" ? "A local session. It holds no key, so it can’t sign trades or the kill switch." : "Email, Google or a wallet, through Privy"} />
            {address && <Row glass="star" label="Your public profile" href={`/u/${address}`} value="View" />}
          </Group>

          <Group id="wallet" title="Wallet" note="Every trade is signed from this address. XORR never holds the key.">
            <Row
              mark={<VenueLogo venue="solana" size={28} round />}
              label="Address"
              sub={address ? <span className="num break-all">{address}</span> : undefined}
              value={
                address ? (
                  <span className="inline-flex items-center gap-2">
                    <CopyButton value={address} label="Copy address" className="h-8 w-8 justify-center rounded-full hover:bg-white/5" />
                    <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" aria-label="Open on Solscan" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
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
              glass="wallet"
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
              sub={bal.data ? `${usd(bal.data.usd)} in all` : undefined}
            />
            <Row glass="grid" label="Wallets on this account" value={wallets.data ? plural(wallets.data.length, "wallet") : wallets.error ? "Unavailable" : reading} sub={wallet.data ? `Trading from the ${wallet.data.kind} wallet` : undefined} />
          </Group>

          <Group id="network" title="Network">
            <Row
              mark={<VenueLogo venue="solana" size={28} round />}
              label="Solana"
              sub={chain ? `This server settles on ${chain}` : undefined}
              value={chain ?? (wallet.error && health.error ? "Unavailable" : reading)}
            />
            <Row
              glass="pulse"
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
          </Group>

          <Group id="permission" title="Agent permission" note="The limits your agent trades inside, as the chain holds them. Stop it from Safety.">
            <Row
              glass="shield"
              label="Status"
              href="/safety"
              value={
                state === "asking" ? (
                  reading
                ) : (
                  <span className={cx("inline-flex items-center gap-1.5", state === "live" ? "text-up" : state === "expired" || state === "disconnected" ? "text-down" : "text-mute")}>
                    <span className={cx("h-2 w-2 rounded-full", state === "live" ? "bg-peri" : state === "expired" || state === "disconnected" ? "bg-down" : "bg-white/25")} aria-hidden />
                    {PERMISSION_LABEL[state]}
                  </span>
                )
              }
            />
            <Row glass="gauge" label="Daily cap" value={delegation.data ? `${usd(delegation.data.dailyCapUsd)}/day` : delegation.data === null ? "None signed" : delegation.error ? "Unavailable" : reading} />
            <Row
              glass="key"
              label="Withdrawal allowlist"
              sub={allow.data ? `A new address unlocks after ${allow.data.coolingOffHours} hours` : undefined}
              value={allow.data ? plural(allow.data.addresses.length, "address", "addresses") : allow.error ? "Unavailable" : reading}
            />
          </Group>

          <Group id="notifications" title="Notifications">
            <Row glass="chat" label="Messages" href="/inbox" value={threads.data ? (threads.data.unread ? `${threads.data.unread} unread` : "All read") : threads.error ? "Unavailable" : reading} />
            <Row glass="star" label="Follow requests" href="/inbox?tab=requests" value={requests.data ? (requests.data.requests.length ? plural(requests.data.requests.length, "waiting", "waiting") : "None") : requests.error ? "Unavailable" : reading} />
            <Row
              glass="bell"
              label="Price alerts"
              href="/inbox?tab=notifications"
              sub="Set with the bell on any stock or perp in the phone app; they go off on the server and show in your inbox."
              value={alerts.data ? plural(alerts.data.length, "alert") : alerts.error ? "Unavailable" : reading}
            />
          </Group>

          <Group id="help" title="Help and legal" note="These documents are a first draft written to be specific about what XORR does. They are not legal advice.">
            <Row glass="book" label="How XORR works" href="/help" />
            {(["terms", "privacy", "risk"] as const).map((k) => (
              <Row key={k} glass={k === "terms" ? "document" : k === "privacy" ? "lock" : "warning"} label={LEGAL[k]!.title} sub={`Updated ${LEGAL[k]!.updated}`} onClick={() => setDoc(k)} />
            ))}
          </Group>

          <Group id="session" title="Session">
            <Row
              glass="door"
              label={confirmOut ? "Press again to sign out" : "Sign out"}
              tone="down"
              sub={confirmOut ? "This browser forgets your session. Your permission and funds are untouched." : "Your permission stays on. Stop it in Safety."}
              onClick={() => void signOut()}
            />
            {confirmOut && (
              <Row
                mark={
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-raise text-mute">
                    <Icon name="close" size={14} />
                  </span>
                }
                label="Keep me signed in"
                onClick={() => setConfirmOut(false)}
              />
            )}
            {outError && <p className="px-4 py-2.5 text-[12px] text-down">{outError}</p>}
          </Group>

          <Group id="about" title="About">
            <Row glass="gauge" label="XORR web" sub="The trading terminal for the same account as the phone app." value={health.data?.version ?? "Development build"} />
            <Row glass="compass" label="Agent permission contract" sub={health.data?.delegation ? <span className="num break-all">{health.data.delegation}</span> : undefined} value={health.data?.delegation ? shortAddress(health.data.delegation, 4) : health.error ? "Unavailable" : reading} />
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
      <div role="dialog" aria-modal="true" aria-label={d.title} onMouseDown={(e) => e.stopPropagation()} className="flex max-h-[88dvh] w-full max-w-[680px] flex-col rounded-t-[22px] bg-panel sm:rounded-[22px]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold">{d.title}</h2>
            <p className="text-[12px] text-mute">Updated {d.updated}</p>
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
