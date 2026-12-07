"use client";
/**
 * The signed-in frame: top nav, an optional icon sub-toolbar, the page, and a fixed status bar with the Chat hub.
 *
 * It also keeps the session honest: a signed-out visitor goes to /login, a closed-beta refusal goes to /invite, and the
 * signed-in wallet is registered with the executor (`GET /wallet`, then `POST /wallet/connect` when it differs), as the
 * Expo app does in `src/wallet/useHydrateWallet.ts`.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { onBetaRequired, onSignedOut } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/env";
import { describe } from "@/lib/errors";
import { age, price as fmtPrice, shortAddress, units } from "@/lib/format";
import { applyMotionPref } from "@/lib/prefs";
import { activeAmount, setQuickBuy, useQuickBuy } from "@/lib/quickBuy";
import { load, useApi } from "@/lib/useApi";
import { usePriceLookup } from "@/lib/useMarkets";
import { xorr } from "@/lib/xorr";
import { Icon, type IconName } from "./Icon";
import { VenueLogo } from "./VenueLogo";
import { CopyButton, Empty, Failure, InfoTip, Mark, Skeleton, Wordmark, cx } from "./ui";

// The Chat hub and the search dialog load when first opened, not with every page.
const ChatHub = dynamic(() => import("./ChatHub").then((m) => m.ChatHub), { ssr: false });
const SearchDialog = dynamic(() => import("./SearchDialog").then((m) => m.SearchDialog), { ssr: false });

type ShellCtx = { openChat: (seed?: string, agent?: string) => void; openDeposit: () => void };
const Ctx = createContext<ShellCtx>({ openChat: () => {}, openDeposit: () => {} });
export const useShell = () => useContext(Ctx);

const NAV = [
  { href: "/", label: "Discover" },
  { href: "/trenches", label: "Trenches" },
  { href: "/radar", label: "Radar" },
  { href: "/predict", label: "Predict" },
  { href: "/strategies", label: "Strategies" },
  { href: "/crews", label: "Chats" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/rewards", label: "Rewards" },
] as const;

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

/** The registered wallet, kept in step with the signed-in one. */
function useWalletSync() {
  const { authenticated, address } = useAuth();
  const [problem, setProblem] = useState<unknown>(null);
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!authenticated || !address || done.current === address) return;
    let alive = true;
    void (async () => {
      try {
        const w = await xorr.wallet();
        if (!w || w.address !== address) await xorr.connectWallet(address);
        done.current = address;
        if (alive) setProblem(null);
        void load("wallet:balance", xorr.balance);
      } catch (e) {
        if (alive) setProblem(e);
      }
    })();
    return () => {
      alive = false;
    };
  }, [authenticated, address]);
  return problem;
}

/**
 * What waits for you in the inbox: unread direct messages (`GET /social/dm`, its `unread` total) plus follow requests
 * (`GET /social/requests`). Null until both have answered, so a badge never shows a guess.
 */
export function useInboxCount(): number | null {
  const dm = useApi("inbox:summary", xorr.inboxSummary, { refreshMs: 60_000, staleMs: 30_000 });
  const req = useApi("inbox:requests", xorr.followRequests, { refreshMs: 120_000, staleMs: 60_000 });
  if (!dm.data && !req.data) return null;
  return (dm.data?.unread ?? 0) + (req.data?.requests.length ?? 0);
}

function CountBadge({ n, className }: { n: number | null; className?: string }) {
  if (!n) return null;
  return (
    <span
      className={cx(
        "num inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-btn px-1 text-[10px] font-bold leading-none text-btn-ink",
        className,
      )}
      aria-label={`${n} unread`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

function Popover({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // A press on the menu's own trigger (beside it in the same wrapper) is left to the trigger's toggle.
    const down = (e: MouseEvent) => {
      const home = ref.current?.parentElement;
      if (ref.current && !ref.current.contains(e.target as Node) && !(home?.contains(e.target as Node) && home !== document.body)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className={cx(
        "pop-open absolute right-0 top-[calc(100%+6px)] z-50 w-[320px] max-w-[calc(100vw-24px)] rounded-lg border border-line-strong bg-[#141414] shadow-2xl shadow-black/60",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The wallet selector: the account's wallets from `GET /wallets`, the trading one first, with its SOL and USDC. Every
 * route trades from that first wallet, so another one is shown with how to trade from it rather than a switch that
 * would only change this screen.
 */
function WalletMenu({ open, onToggle, onClose, onDeposit }: { open: boolean; onToggle: () => void; onClose: () => void; onDeposit: () => void }) {
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const wallets = useApi(open ? "wallets" : null, xorr.wallets, { staleMs: 60_000 });
  const sol = bal.data?.holdings?.find((h) => h.symbol === "SOL")?.units;
  const usdc = bal.data?.holdings?.find((h) => h.symbol === "USDC")?.units;
  return (
    <div className="relative hidden xl:block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        className="inline-flex h-8 items-center gap-2.5 rounded-md border border-line-strong px-2.5 text-[12px] transition-colors hover:bg-white/5"
        title="Wallets and balance"
      >
        <Icon name="wallet" size={14} className="text-mute" />
        {bal.data ? (
          <>
            <span className="num flex items-center gap-1">
              <SolGlyph />
              {units(sol ?? 0, 3)}
            </span>
            <span className="num flex items-center gap-1 text-ink-2">
              <span className="text-[10px] font-semibold text-mute">USDC</span>
              {units(usdc ?? 0, 2)}
            </span>
          </>
        ) : bal.error ? (
          <span className="text-mute">Balance unavailable</span>
        ) : (
          <Skeleton className="h-3 w-16" />
        )}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="text-mute">
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      <Popover open={open} onClose={onClose} className="w-[340px]">
        <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
          <span className="text-[12px] font-semibold">Wallets</span>
          <span className="text-[11px] text-mute">{wallets.data ? `${wallets.data.length} on this account` : ""}</span>
        </div>
        {wallets.error ? (
          <Failure error={wallets.error} compact onRetry={wallets.reload} className="m-3" />
        ) : !wallets.data ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-9" />
          </div>
        ) : wallets.data.length === 0 ? (
          <Empty icon="wallet" art="deposit" title="No wallet registered yet" />
        ) : (
          <ul>
            {wallets.data.map((w) => (
              <li key={w.id} className="border-b border-line px-3 py-2.5 last:border-0">
                <div className="flex items-center gap-2">
                  <span className={cx("h-2 w-2 shrink-0 rounded-full", w.active ? "bg-up" : "bg-white/20")} aria-hidden />
                  <span className="num text-[12px] font-medium">{shortAddress(w.address, 6)}</span>
                  <CopyButton value={w.address} label="Copy address" />
                  <a href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer" className="hit text-mute hover:text-ink" aria-label="Open on Solscan">
                    <Icon name="external" size={12} />
                  </a>
                  <span className="ml-auto text-[11px] capitalize text-mute">{w.kind}</span>
                </div>
                <p className="mt-1 pl-4 text-[11px] text-faint">
                  {w.active ? (
                    <>
                      Trading wallet
                      {bal.data ? (
                        <>
                          {" · "}
                          <span className="num text-ink-2">{units(sol ?? 0, 4)} SOL</span>
                          {" · "}
                          <span className="num text-ink-2">{units(usdc ?? 0, 2)} USDC</span>
                        </>
                      ) : null}
                    </>
                  ) : (
                    "Sign in with it to trade"
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 border-t border-line p-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onDeposit();
            }}
            className="h-8 flex-1 rounded-full bg-btn text-[12px] font-semibold text-btn-ink hover:bg-btn-hover"
          >
            Deposit
          </button>
          <Link href="/portfolio" onClick={onClose} className="flex h-8 flex-1 items-center justify-center rounded-md border border-line-strong text-[12px] text-ink-2 hover:bg-white/5 hover:text-ink">
            Portfolio
          </Link>
        </div>
      </Popover>
    </div>
  );
}

export function SolGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 10" aria-label="SOL" role="img">
      <path d="M2 0h10L10 2H0z" fill="#0dd87e" />
      <path d="M0 4h10l2 2H2z" fill="#b7a6ff" />
      <path d="M2 8h10l-2 2H0z" fill="#3d6bff" />
    </svg>
  );
}

function DepositDialog({ onClose }: { onClose: () => void }) {
  const { address } = useAuth();
  const wallet = useApi("wallet", xorr.wallet);
  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Deposit"
        className="pop-in w-full max-w-[420px] rounded-xl border border-line-strong bg-[#121212] p-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-1 text-[15px] font-semibold">
            Deposit
            <InfoTip label="About deposits" align="left">Send SOL or USDC on Solana to this address. You hold the key, not XORR.</InfoTip>
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="rounded-lg border border-line bg-panel p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] text-mute"><VenueLogo venue="solana" size={13} round />Your Solana address</div>
          <div className="flex items-center gap-2">
            <code className="num min-w-0 flex-1 break-all text-[12px] text-ink">{address ?? "—"}</code>
            {address && <CopyButton value={address} label="Copy address" />}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-md bg-panel p-2.5">
            <dt className="text-mute">Network</dt>
            <dd className="mt-0.5 flex items-center gap-1.5 font-medium"><VenueLogo venue="solana" size={14} round />{wallet.data?.chain ?? wallet.data?.cluster ?? "—"}</dd>
          </div>
          <div className="rounded-md bg-panel p-2.5">
            <dt className="text-mute">Wallet kind</dt>
            <dd className="mt-0.5 font-medium capitalize">{wallet.data?.kind ?? "—"}</dd>
          </div>
        </dl>
        {wallet.error ? <Failure error={wallet.error} compact className="mt-3" /> : null}
      </div>
    </div>
  );
}

function Notifications({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useApi(open ? "catchup" : null, xorr.catchup);
  return (
    <Popover open={open} onClose={onClose}>
      <div className="border-b border-line px-3 py-2.5 text-[12px] font-semibold">Since your last visit</div>
      <div className="scroll max-h-[360px] overflow-y-auto">
        {c.error ? (
          <Failure error={c.error} onRetry={c.reload} />
        ) : !c.data ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-4" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : c.data.entries.length === 0 ? (
          <Empty icon="bell" art="alerts-empty" title="Nothing new" />
        ) : (
          c.data.entries.map((e, i) => (
            <div key={`${e.at}-${i}`} className="border-b border-line px-3 py-2.5 last:border-0">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-medium">{e.action}</span>
                <span className="num shrink-0 text-[11px] text-mute">{age(e.at)}</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-mute">{e.detail}</p>
            </div>
          ))
        )}
      </div>
      <Link href="/inbox" onClick={onClose} className="flex items-center justify-between border-t border-line px-3 py-2.5 text-[12px] text-ink-2 hover:bg-white/5 hover:text-ink">
        Open inbox
        <Icon name="chevronRight" size={12} />
      </Link>
    </Popover>
  );
}

function Watchlist({ open, onClose }: { open: boolean; onClose: () => void }) {
  const w = useApi(open ? "watchlist" : null, xorr.watchlist);
  return (
    <Popover open={open} onClose={onClose}>
      <div className="border-b border-line px-3 py-2.5 text-[12px] font-semibold">Watchlist</div>
      {w.error ? (
        <Failure error={w.error} onRetry={w.reload} />
      ) : !w.data ? (
        <div className="p-3">
          <Skeleton className="h-4" />
        </div>
      ) : w.data.items.length === 0 ? (
        <Empty icon="star" art="watchlist-empty" title="Nothing starred yet" />
      ) : (
        w.data.items.map((it) => (
          <Link
            key={`${it.kind}:${it.market}`}
            href={`/m/${it.kind}/${encodeURIComponent(it.market)}`}
            onClick={onClose}
            className="flex items-center justify-between px-3 py-2 text-[12px] hover:bg-white/5"
          >
            <span className="font-medium">{it.name}</span>
            <span className="text-[11px] capitalize text-mute">{it.kind}</span>
          </Link>
        ))
      )}
    </Popover>
  );
}

/** The mascot avatar a profile picked (public/art/avatars), or null for none. */
const AVATAR_KEYS = new Set(["classic", "cap", "shades", "headphones", "crown", "beanie", "visor", "scarf"]);
export const avatarSrc = (key: string | null | undefined) => (key && AVATAR_KEYS.has(key) ? `/art/avatars/${key}.png` : null);

/** A small glass icon (public/art/icons, the phone's src/ui/GlassIcon.tsx). */
function Glass({ name, size = 18 }: { name: string; size?: number }) {
  return <img src={`/art/icons/${name}.png`} alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} />;
}

/** One row of the account menu: a glass icon, a label, and an optional count or hint on the right. */
function MenuLink({ href, glass, label, onClose, right, active }: { href: string; glass: string; label: string; onClose: () => void; right?: ReactNode; active?: boolean }) {
  return (
    <Link
      href={href}
      onClick={onClose}
      role="menuitem"
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-h-[40px] items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/[0.07] focus-visible:ring-1 focus-visible:ring-lavender/60",
        active && "text-ink",
      )}
    >
      <Glass name={glass} />
      <span className="flex-1">{label}</span>
      {right}
    </Link>
  );
}

function AccountMenu({ open, onClose, unread }: { open: boolean; onClose: () => void; unread: number | null }) {
  const { address, email, mode, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const profile = useApi(open ? "profile:me" : null, xorr.profile, { staleMs: 60_000 });
  const p = profile.data;
  const avatar = avatarSrc(p?.avatar);
  const at = (href: string) => isActive(path, href);
  return (
    <Popover open={open} onClose={onClose} className="w-[300px] overflow-hidden">
      {/* The phone's profile header (2026-11-19): the banner of XORR's glass objects, the avatar over its edge. */}
      <div className="relative h-[72px] bg-raise">
        <img src="/art/scenes/profile-banner.png" alt="" className="absolute inset-x-3 top-2 h-[60px] w-[calc(100%-24px)] object-contain" />
      </div>
      <div className="px-3 pb-3">
        <div className="relative z-10 -mt-6 mb-2 flex items-end justify-between">
          {avatar ? (
            <img src={avatar} alt="" width={48} height={48} className="h-12 w-12 rounded-full ring-4 ring-[#141414]" />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-bg ring-4 ring-[#141414]">
              <Mark size={26} />
            </span>
          )}
          <Link
            href="/u/me"
            onClick={onClose}
            className="inline-flex h-7 items-center rounded-full border border-line-strong px-2.5 text-[12px] font-medium text-ink-2 transition-colors hover:bg-white/5 hover:text-ink"
          >
            View profile
          </Link>
        </div>
        <div className="text-[13px] font-semibold">{p?.displayName ?? email ?? "Signed in"}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-mute">
          {p?.handle ? <span>@{p.handle} ·</span> : null}
          <span className="num">{shortAddress(address, 6)}</span>
          {address && <CopyButton value={address} label="Copy address" />}
        </div>
        {mode === "dev" && (
          <div className="mt-2 rounded bg-warn/10 px-2 py-1 text-[11px] text-warn">Developer session: cannot sign trades</div>
        )}
      </div>
      <nav role="menu" aria-label="Account" className="scroll max-h-[min(60dvh,420px)] overflow-y-auto px-1.5 pb-1.5">
        <MenuLink href="/u/me" glass="tab-home" label="Profile" onClose={onClose} active={path.startsWith("/u/")} />
        <MenuLink href="/inbox" glass="chat" label="Inbox" onClose={onClose} active={at("/inbox") || at("/dm")} right={<CountBadge n={unread} />} />
        <MenuLink href="/leaderboard" glass="star" label="Leaderboard" onClose={onClose} active={at("/leaderboard")} />
        <MenuLink href="/agents" glass="tab-agents" label="Your agents" onClose={onClose} active={at("/agents")} />
        <MenuLink href="/rewards" glass="gem" label="Invites and rewards" onClose={onClose} active={at("/rewards")} />
        <div className="mx-2 my-1 h-px bg-line" />
        <MenuLink href="/settings" glass="gear" label="Settings" onClose={onClose} active={at("/settings")} />
        <MenuLink href="/safety" glass="shield" label="Safety" onClose={onClose} active={at("/safety")} />
        <MenuLink href="/help" glass="lifebuoy" label="Help" onClose={onClose} active={at("/help")} />
        <div className="mx-2 my-1 h-px bg-line" />
        <button
          type="button"
          role="menuitem"
          onClick={async () => {
            onClose();
            await logout();
            router.replace("/login");
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] text-down outline-none hover:bg-white/5 focus-visible:bg-white/[0.07]"
        >
          <Glass name="door" /> Sign out
        </button>
      </nav>
    </Popover>
  );
}

function PresetSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const q = useQuickBuy();
  const list = q.amounts ?? (presets.data?.buySol.slice(0, 3) as [string, string, string] | undefined);
  return (
    <Popover open={open} onClose={onClose} className="left-0 right-auto origin-top-left">
      <div className="flex items-center gap-1 border-b border-line px-3 py-2.5 text-[12px] font-semibold">
        Quick Buy presets
        <InfoTip label="About presets" align="left">Starts from the server&apos;s presets; edits stay on this device.</InfoTip>
      </div>
      {presets.error ? (
        <Failure error={presets.error} compact className="m-3" />
      ) : !list ? (
        <div className="p-3">
          <Skeleton className="h-4" />
        </div>
      ) : (
        <div className="space-y-2 p-3">
          {list.map((v, i) => (
            <label key={i} className="flex items-center gap-2 text-[12px]">
              <span className="w-6 font-semibold text-ink">P{i + 1}</span>
              <input
                inputMode="decimal"
                value={v}
                disabled={presets.data?.editable === false}
                onChange={(e) => {
                  const next = [...list] as [string, string, string];
                  next[i] = e.target.value.replace(/[^0-9.]/g, "");
                  setQuickBuy({ amounts: next });
                }}
                className="num h-8 flex-1 rounded-md border border-line-strong bg-bg px-2 text-[12px] outline-none focus:border-lavender"
              />
              <span className="text-mute">SOL</span>
            </label>
          ))}
          {q.amounts && (
            <button type="button" className="text-[11px] text-ink hover:underline" onClick={() => setQuickBuy({ amounts: null })}>
              Reset to server presets
            </button>
          )}
        </div>
      )}
    </Popover>
  );
}

/** Axiom's watchlist strip: your starred markets with their live price, one tap from the terminal. */
function WatchStrip() {
  const w = useApi("watchlist", xorr.watchlist, { staleMs: 60_000 });
  const priceOf = usePriceLookup();
  const path = usePathname();
  const items = w.data?.items ?? [];
  if (!items.length) return null;
  return (
    <div className="scroll ml-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" aria-label="Watchlist">
      {items.map((it) => {
        const href = `/m/${it.kind}/${encodeURIComponent(it.market)}`;
        const p = priceOf(it.kind, it.market);
        return (
          <Link
            key={`${it.kind}:${it.market}`}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className={cx(
              "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] transition-colors",
              path === href ? "bg-select text-ink" : "text-ink-2 hover:bg-white/5 hover:text-ink",
            )}
          >
            <span className="font-semibold">{it.name}</span>
            {p != null && <span className="num text-mute">{fmtPrice(p)}</span>}
          </Link>
        );
      })}
    </div>
  );
}

/** The thin icon row under the nav, on Discover and the market terminal. */
export function SubToolbar() {
  const [open, setOpen] = useState<"presets" | "watch" | null>(null);
  const items: { icon: IconName; label: string; href?: string; onClick?: () => void }[] = [
    { icon: "settings", label: "Quick Buy presets", onClick: () => setOpen(open === "presets" ? null : "presets") },
    { icon: "star", label: "Watchlist", onClick: () => setOpen(open === "watch" ? null : "watch") },
    { icon: "chart", label: "P&L", href: "/portfolio" },
    { icon: "flame", label: "Trenches", href: "/trenches" },
    { icon: "history", label: "Activity", href: "/portfolio#activity" },
  ];
  return (
    <div className="relative flex h-11 items-center gap-0.5 border-b border-line px-2 sm:h-[30px] sm:px-3">
      {items.map((it) =>
        it.href ? (
          <Link key={it.label} href={it.href} title={it.label} aria-label={it.label} className="flex h-11 w-11 items-center justify-center rounded-lg text-mute hover:bg-white/5 hover:text-ink sm:h-6 sm:w-7 sm:rounded">
            <Icon name={it.icon} size={13} />
          </Link>
        ) : (
          <button key={it.label} type="button" title={it.label} aria-label={it.label} onClick={it.onClick} className="flex h-11 w-11 items-center justify-center rounded-lg text-mute hover:bg-white/5 hover:text-ink sm:h-6 sm:w-7 sm:rounded">
            <Icon name={it.icon} size={13} />
          </button>
        ),
      )}
      <span className="mx-1 h-3.5 w-px shrink-0 bg-line-strong" aria-hidden />
      <WatchStrip />
      <div className="absolute left-3 top-full">
        <PresetSettings open={open === "presets"} onClose={() => setOpen(null)} />
      </div>
      <div className="absolute left-12 top-full w-[320px]">
        <Watchlist open={open === "watch"} onClose={() => setOpen(null)} />
      </div>
    </div>
  );
}

function TopNav({ onSearch, onDeposit }: { onSearch: () => void; onDeposit: () => void }) {
  const path = usePathname();
  const [menu, setMenu] = useState<"bell" | "account" | "watch" | "wallet" | null>(null);
  // The avatar picked on the phone (onboarding or Edit profile), on the account button (2026-11-19).
  const me = useApi("profile:me", xorr.profile, { staleMs: 60_000 });
  const myAvatar = avatarSrc(me.data?.avatar);
  const unread = useInboxCount();
  // On a phone the nav is a scrolling row; keep the current page's tab in view.
  const mobileNav = useRef<HTMLElement>(null);
  useEffect(() => {
    mobileNav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
      <div className="flex h-14 items-center gap-2 px-3 sm:h-[52px] lg:px-5">
        <Link href="/" className="mr-3 flex h-11 shrink-0 items-center gap-2 sm:h-auto" aria-label="XORR home">
          <Wordmark height={17} />
        </Link>
        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(path, n.href) ? "page" : undefined}
              className={cx(
                "relative rounded-md px-2 py-1.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender/60 xl:px-2.5",
                isActive(path, n.href) ? "text-ink" : "text-mute hover:text-ink",
              )}
            >
              {n.label}
              {isActive(path, n.href) && <span aria-hidden className="absolute inset-x-2 -bottom-[11px] h-[2px] rounded-full bg-lavender xl:inset-x-2.5" />}
            </Link>
          ))}
          <Link
            href="/agents"
            className={cx(
              "ml-2 inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
              isActive(path, "/agents") ? "border-white/30 bg-select text-ink" : "border-line-strong text-ink-2 hover:bg-white/5 hover:text-ink",
            )}
          >
            <Icon name="sparkle" size={12} /> Trade with AI
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSearch}
            aria-label="Search markets, strategies and people"
            className="inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full border border-line-strong text-mute hover:bg-white/5 hover:text-ink sm:h-8 sm:w-auto sm:rounded-md sm:px-2 min-[1360px]:w-[240px] min-[1360px]:justify-start min-[1360px]:rounded-full min-[1360px]:border-0 min-[1360px]:bg-white/[0.06] min-[1360px]:px-3"
          >
            <Icon name="search" size={15} />
            <span className="hidden flex-1 text-left text-[12px] text-faint min-[1360px]:inline">Search</span>
            <kbd className="hidden rounded bg-white/[0.06] px-1 text-[10px] font-medium xl:inline">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={onDeposit}
            aria-label="Deposit"
            className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-full bg-btn text-[13px] font-semibold text-btn-ink hover:bg-btn-hover sm:h-8 sm:w-auto sm:px-3"
          >
            <Icon name="wallet" size={14} />
            {/* The label makes room for the eight nav items between 1024 and 1280px. */}
            <span className="hidden sm:inline lg:hidden xl:inline">Deposit</span>
          </button>
          <WalletMenu open={menu === "wallet"} onToggle={() => setMenu(menu === "wallet" ? null : "wallet")} onClose={() => setMenu(null)} onDeposit={onDeposit} />
          <div className="relative hidden xl:block">
            <button type="button" aria-label="Watchlist" aria-expanded={menu === "watch"} onClick={() => setMenu(menu === "watch" ? null : "watch")} className="flex h-8 w-8 items-center justify-center rounded-full bg-raise text-ink-2 hover:bg-hover hover:text-ink">
              <Icon name="star" size={15} />
            </button>
            <Watchlist open={menu === "watch"} onClose={() => setMenu(null)} />
          </div>
          <Link
            href="/inbox"
            aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"}
            title="Inbox"
            className={cx(
              "relative hidden h-8 w-8 items-center justify-center rounded-full bg-raise transition-colors hover:bg-hover hover:text-ink sm:flex",
              isActive(path, "/inbox") || isActive(path, "/dm") ? "text-ink" : "text-ink-2",
            )}
          >
            <Icon name="chat" size={15} />
            <CountBadge n={unread} className="absolute -right-1 -top-1 ring-2 ring-bg" />
          </Link>
          <div className="relative">
            <button type="button" aria-label="Notifications" aria-expanded={menu === "bell"} onClick={() => setMenu(menu === "bell" ? null : "bell")} className="flex h-11 w-11 items-center justify-center rounded-full bg-raise text-ink-2 hover:bg-hover hover:text-ink sm:h-8 sm:w-8">
              <Icon name="bell" size={15} />
            </button>
            <Notifications open={menu === "bell"} onClose={() => setMenu(null)} />
          </div>
          <div className="relative">
            <button
              type="button"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={menu === "account"}
              onClick={() => setMenu(menu === "account" ? null : "account")}
              className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-raise text-ink-2 ring-white/30 hover:text-ink aria-expanded:ring-2 sm:h-8 sm:w-8"
            >
              {myAvatar ? (
                <img src={myAvatar} alt="" width={44} height={44} className="h-11 w-11 sm:h-8 sm:w-8" />
              ) : (
                <Icon name="user" size={15} />
              )}
            </button>
            {/* On a phone the inbox lives in this menu, so its count shows on the avatar. */}
            {unread ? <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-ink ring-2 ring-bg sm:hidden" aria-hidden /> : null}
            <AccountMenu open={menu === "account"} onClose={() => setMenu(null)} unread={unread} />
          </div>
        </div>
      </div>
      {/* Below desktop width the nav becomes its own scrolling row, so the page itself never scrolls sideways. */}
      <nav ref={mobileNav} className="scroll flex items-center gap-1 overflow-x-auto border-t border-line px-3 py-1.5 lg:hidden" aria-label="Main">
        {[...NAV, { href: "/agents", label: "Trade with AI" }].map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={isActive(path, n.href) ? "page" : undefined}
            className={cx(
              "relative flex h-11 shrink-0 items-center rounded-lg px-3.5 text-[14px] font-medium",
              isActive(path, n.href) ? "bg-select text-ink" : "text-mute",
            )}
          >
            {n.label}
            {isActive(path, n.href) && <span aria-hidden className="absolute inset-x-3.5 bottom-1.5 h-[2px] rounded-full bg-lavender" />}
          </Link>
        ))}
      </nav>
    </header>
  );
}

function StatusBar({ onChat, onKeys }: { onChat: () => void; onKeys: () => void }) {
  const { address, mode } = useAuth();
  const presets = useApi("memes:presets", xorr.memePresets, { staleMs: 600_000 });
  const sol = useApi("price:SOL", () => xorr.price("SOL"), { refreshMs: 60_000 });
  const bal = useApi("wallet:balance", xorr.balance, { refreshMs: 30_000 });
  const q = useQuickBuy();
  const amount = activeAmount(q, presets.data?.buySol);
  const solUnits = bal.data?.holdings?.find((h) => h.symbol === "SOL")?.units;
  const links: { href: string; label: string; icon: IconName }[] = [
    { href: "/portfolio", label: "Wallet", icon: "wallet" },
    { href: "/", label: "Discover", icon: "globe" },
    { href: "/trenches", label: "Trenches", icon: "flame" },
    { href: "/portfolio", label: "PnL", icon: "chart" },
    { href: "/crews", label: "Chats", icon: "users" },
  ];
  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 flex h-[var(--bar-h)] items-center gap-2 border-t border-line bg-bg px-3 text-[12px]">
      <button
        type="button"
        onClick={() => setQuickBuy({ preset: ((q.preset + 1) % 3) as 0 | 1 | 2 })}
        title="Quick Buy preset (click to cycle)"
        className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-white/[0.04] px-3 text-[12px] font-semibold text-ink hover:bg-white/[0.08] sm:h-[22px] sm:rounded sm:px-1.5 sm:text-[11px]"
      >
        <Icon name="list" size={11} /> PRESET {q.preset + 1}
        {amount && <span className="num font-medium text-mute">· {amount}</span>}
      </button>
      <span className="hidden h-[22px] shrink-0 items-center gap-1.5 rounded border border-line-strong px-1.5 text-[11px] sm:inline-flex" title={address ?? ""}>
        <Icon name="wallet" size={11} className="text-mute" />
        <span className="num">{shortAddress(address, 4)}</span>
        <span className="num flex items-center gap-1 text-ink-2">
          <SolGlyph size={9} />
          {solUnits == null ? "—" : units(solUnits, 3)}
        </span>
        {mode === "dev" && <span className="text-warn">dev</span>}
      </span>
      <span className="mx-1 hidden h-4 w-px bg-line-strong md:block" />
      <nav className="hidden items-center gap-3 md:flex" aria-label="Quick links">
        {links.map((l) => (
          <Link key={l.label} href={l.href} className="inline-flex items-center gap-1 text-ink-2 hover:text-ink">
            <Icon name={l.icon} size={12} className="text-mute" />
            {l.label}
          </Link>
        ))}
      </nav>
      <span className="mx-1 hidden h-4 w-px bg-line-strong md:block" />
      <span className="num hidden items-center gap-1 text-mint sm:inline-flex" title={sol.data ? `SOL from ${sol.data.source}` : "SOL price"}>
        <SolGlyph size={9} />
        {sol.data ? fmtPrice(sol.data.price) : sol.error ? "—" : "…"}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <Link href="/agents" className="hidden items-center gap-1 text-ink-2 hover:text-ink lg:inline-flex">
          <Icon name="robot" size={12} className="text-mute" /> Trade with AI
        </Link>
        <button type="button" onClick={onKeys} className="hidden h-[22px] items-center rounded px-1.5 text-[11px] text-mute hover:bg-white/5 hover:text-ink lg:inline-flex" title="Keyboard shortcuts (?)">
          <kbd className="font-sans">?</kbd>&nbsp;Shortcuts
        </button>
        <a href="https://xorr.finance" target="_blank" rel="noreferrer" className="hidden text-mute hover:text-ink sm:inline-flex" aria-label="xorr.finance">
          <Icon name="globe" size={13} />
        </a>
        <button
          type="button"
          onClick={onChat}
          className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg bg-chip px-3.5 text-[13px] font-medium text-ink hover:bg-[#28282d] sm:h-[24px] sm:rounded-md sm:px-2 sm:text-[12px]"
        >
          <Icon name="chat" size={12} /> Chat hub
        </button>
      </div>
    </footer>
  );
}

/** "g" then a letter, from anywhere that is not a text field. */
const GO_KEYS = [
  { key: "d", href: "/", label: "Discover" },
  { key: "t", href: "/trenches", label: "Trenches" },
  { key: "p", href: "/predict", label: "Predict" },
  { key: "s", href: "/strategies", label: "Strategies" },
  { key: "c", href: "/crews", label: "Chats" },
  { key: "o", href: "/portfolio", label: "Portfolio" },
  { key: "a", href: "/agents", label: "Trade with AI" },
  { key: "i", href: "/inbox", label: "Inbox" },
  { key: "r", href: "/rewards", label: "Rewards" },
] as const;

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-white/[0.08] px-1.5 text-[11px] font-semibold text-ink">{children}</kbd>;
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="pop-in max-h-full w-full max-w-[420px] overflow-y-auto rounded-2xl border border-line-strong bg-[#121214] p-5" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Keyboard shortcuts</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink">
            <Icon name="close" size={16} />
          </button>
        </div>
        <ul className="space-y-2 text-[13px]">
          <li className="flex items-center justify-between">
            <span className="text-ink-2">Search markets and pages</span>
            <span className="flex gap-1">
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
              <span className="px-1 text-faint">or</span>
              <Kbd>/</Kbd>
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-ink-2">This list</span>
            <Kbd>?</Kbd>
          </li>
          {GO_KEYS.map((g) => (
            <li key={g.key} className="flex items-center justify-between">
              <span className="text-ink-2">Go to {g.label}</span>
              <span className="flex gap-1">
                <Kbd>G</Kbd>
                <Kbd>{g.key.toUpperCase()}</Kbd>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Reads the prediction listing a few seconds after any page opens, so Predict draws at once when visited. The server's
 * venue scan is kept only 15 minutes; the first read after that waits ~18 s for a fresh scan, and this takes that wait
 * off the person (the listing is then kept in this browser by useApi's persist).
 */
function WarmPredict() {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGo(true), 4_000);
    return () => clearTimeout(t);
  }, []);
  useApi(go ? "predict:markets" : null, () => xorr.predictMarkets(40), { staleMs: 5 * 60_000, refreshMs: 10 * 60_000, persist: 30 * 60_000 });
  return null;
}

function Splash({ text }: { text: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg">
      <div className="flex flex-col items-center gap-3 text-mute">
        <span className="live-dot">
          <Mark size={34} />
        </span>
        <span className="text-[12px]">{text}</span>
      </div>
    </div>
  );
}

/** Pages a signed-out visitor may open: public market reads only, no wallet, no account. */
const GUEST_PATHS = ["/radar"];

export function Shell({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [chat, setChat] = useState<{ open: boolean; seed?: string; agent?: string }>({ open: false });
  const [search, setSearch] = useState(false);
  const [deposit, setDeposit] = useState(false);
  const [keys, setKeys] = useState(false);
  const walletProblem = useWalletSync();
  const toolbar = path === "/" || path.startsWith("/m/");
  const guest = GUEST_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  useEffect(() => {
    if (auth.ready && !auth.authenticated && !guest) router.replace("/login");
  }, [auth.ready, auth.authenticated, guest, router]);
  // The browser's own Reduce motion choice from Settings, on top of the system's.
  useEffect(applyMotionPref, []);
  useEffect(() => onBetaRequired(() => router.replace(`/invite?from=${encodeURIComponent(path)}`)), [router, path]);
  useEffect(
    () =>
      onSignedOut(() => {
        void auth.logout().then(() => router.replace("/login"));
      }),
    [auth, router],
  );
  useEffect(() => {
    let pendingG = 0;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearch((open) => !open);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        setSearch(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setKeys((open) => !open);
      } else if (e.key === "g") {
        pendingG = Date.now();
      } else if (pendingG && Date.now() - pendingG < 1200) {
        // Linear-style "g then a letter" jumps between the main pages.
        const to = GO_KEYS.find((g) => g.key === e.key.toLowerCase());
        pendingG = 0;
        if (to) {
          e.preventDefault();
          router.push(to.href);
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [router]);

  if (!API_URL)
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-warn/30 bg-warn/5 p-5 text-center">
          <p className="font-semibold text-warn">Setup required</p>
          <p className="mt-1 text-[12px] text-ink-2">NEXT_PUBLIC_API_URL is not set, so this app has no XORR server to read from.</p>
        </div>
      </div>
    );
  if (!auth.ready) return <Splash text="Loading your session" />;
  if (!auth.authenticated)
    return guest ? (
      <div className="min-h-dvh bg-bg">
        <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-3 sm:h-[52px] lg:px-5">
            <Link href="/login" className="mr-3 flex h-11 shrink-0 items-center gap-2 sm:h-auto" aria-label="XORR">
              <Wordmark height={17} />
            </Link>
            <Link href="/login" className="press ml-auto inline-flex h-9 items-center rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink hover:brightness-110">
              Sign in
            </Link>
          </div>
        </header>
        <main className="fade-in">{children}</main>
      </div>
    ) : (
      <Splash text="Taking you to sign in" />
    );

  const walletFailure = walletProblem ? describe(walletProblem) : null;

  return (
    <Ctx.Provider value={{ openChat: (seed, agent) => setChat({ open: true, seed, agent }), openDeposit: () => setDeposit(true) }}>
      <div className="min-h-dvh bg-bg pb-[var(--bar-h)]">
        <TopNav onSearch={() => setSearch(true)} onDeposit={() => setDeposit(true)} />
        {toolbar && <SubToolbar />}
        {walletFailure && walletFailure.kind !== "beta" && (
          <div className="border-b border-down/20 bg-down/5 px-4 py-1.5 text-[12px] text-down">
            Wallet not registered with XORR: <span className="text-ink-2">{walletFailure.detail}</span>
          </div>
        )}
        {/* Pages cross-fade in on every route change (150ms; off under reduced motion). */}
        <main key={path} className="fade-in">
          {children}
        </main>
        <StatusBar onChat={() => setChat({ open: !chat.open })} onKeys={() => setKeys(true)} />
        {chat.open && <ChatHub key={`${chat.agent ?? ""}:${chat.seed ?? ""}`} seed={chat.seed} agent={chat.agent} onClose={() => setChat({ open: false })} />}
        {search && <SearchDialog onClose={() => setSearch(false)} />}
        {deposit && <DepositDialog onClose={() => setDeposit(false)} />}
        {keys && <ShortcutsDialog onClose={() => setKeys(false)} />}
        {!path.startsWith("/predict") && <WarmPredict />}
      </div>
    </Ctx.Provider>
  );
}
