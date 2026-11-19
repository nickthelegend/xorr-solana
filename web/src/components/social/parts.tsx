"use client";
/**
 * The people pages' small parts (2026-11-19): a wallet's face, a person's avatar, the page head with its back button,
 * stat tiles, Follow / Message, row skeletons and the live prices a call is measured against. Built on the terminal's
 * tokens (globals.css) and `@/components/ui`; nothing here adds a colour, a font or an outlined card.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { avatarUrl, followAction, followHint, walletField, type Relationship } from "@/lib/social";
import { THEME } from "@/lib/theme";
import { load, prime, useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import type { CrewCall } from "@/lib/types";
import { social } from "./api";
import "./motion.css";

/* ───────── faces ───────── */

/** A wallet's own face: the phone's mirrored 5×5 field, drawn in white on the raised grey. */
export function WalletMark({ address, size = 36, className }: { address: string; size?: number; className?: string }) {
  const field = useMemo(() => walletField(address), [address]);
  const cell = 100 / 8.4;
  const pad = (100 - cell * 5) / 2;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={cx("shrink-0 rounded-full", className)} aria-hidden>
      <rect width="100" height="100" fill={THEME.raise} />
      {field.flatMap((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={pad + cell * c}
              y={pad + cell * r}
              width={cell + 0.4}
              height={cell + 0.4}
              rx={2.2}
              fill={THEME.ink}
              opacity={(r + c) % 3 === 0 ? 0.5 : 0.86}
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

/** The mascot they picked, else their wallet's face; round, with an optional ring in the ground colour. */
export function PersonAvatar({
  wallet,
  avatar,
  size = 40,
  ring,
  className,
}: {
  wallet: string;
  avatar?: string | null;
  size?: number;
  /** A ring this wide in the page ground, for an avatar that sits over a banner. */
  ring?: number;
  className?: string;
}) {
  const src = avatarUrl(avatar);
  const style = { width: size, height: size, boxShadow: ring ? `0 0 0 ${ring}px ${THEME.bg}` : undefined };
  return src ? (
    <img src={src} alt="" width={size} height={size} className={cx("shrink-0 rounded-full bg-raise object-cover", className)} style={style} draggable={false} />
  ) : (
    <span className={cx("inline-flex shrink-0 overflow-hidden rounded-full", className)} style={style}>
      <WalletMark address={wallet} size={size} />
    </span>
  );
}

/** A glass icon from public/art/icons (the phone's GlassIcon). */
export function Glass({ name, size = 22, className }: { name: string; size?: number; className?: string }) {
  return (
    <img src={`/art/icons/${name}.png`} alt="" width={size} height={size} className={cx("shrink-0 select-none object-contain", className)} style={{ width: size, height: size }} draggable={false} />
  );
}

/* ───────── page frame ───────── */

/** Back: the previous page when there is one in this tab, else `fallback`. A 44px target. */
export function BackButton({ fallback = "/", label = "Back" }: { fallback?: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => (typeof window !== "undefined" && window.history.length > 1 ? router.back() : router.push(fallback))}
      className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60"
    >
      <Icon name="chevronLeft" size={20} />
    </button>
  );
}

/** The page's title row: back, the title (and a line under it), then the page's own actions on the right. */
export function PageHead({ title, sub, back, actions, className }: { title: ReactNode; sub?: ReactNode; back?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex min-h-[52px] items-center gap-2", className)}>
      {back != null && <BackButton fallback={back} />}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[20px] font-semibold tracking-[-0.015em]">{title}</h1>
        {sub && <p className="truncate text-[12px] text-mute">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A section's small title over its panel, as Coinbase's settings and Hyperliquid's tables head theirs. */
export function SectionTitle({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-2 flex items-end justify-between gap-3 px-1", className)}>
      <h2 className="text-[13px] font-semibold text-ink-2">{children}</h2>
      {aside && <div className="text-[12px] text-mute">{aside}</div>}
    </div>
  );
}

/* ───────── figures ───────── */

export function StatTile({
  label,
  value,
  sub,
  tone = "ink",
  art,
  loading,
  title,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "ink" | "up" | "down" | "mute";
  art?: string;
  loading?: boolean;
  title?: string;
}) {
  return (
    <div className="sx-lift relative h-full min-w-0 overflow-hidden rounded-panel bg-panel px-4 py-3.5" title={title}>
      {art && <img src={art} alt="" width={44} height={44} className="pointer-events-none absolute right-2 top-2 h-11 w-11 object-contain opacity-95" />}
      <div className="text-[12px] text-mute">{label}</div>
      <div
        className={cx(
          "num mt-1 truncate text-[20px] font-semibold leading-tight tracking-[-0.02em] lg:text-[22px]",
          tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "mute" ? "text-mute" : "text-ink",
        )}
      >
        {loading ? <Skeleton className="mt-1 h-6 w-16" /> : value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-faint">{sub}</div>}
    </div>
  );
}

/** Rows of skeleton shaped like the rows that will replace them: a round mark, two lines, a figure. */
export function RowsSkeleton({ rows = 4, mark = 40, className }: { rows?: number; mark?: number; className?: string }) {
  return (
    <div className={cx("divide-y divide-line", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <span className="skeleton block shrink-0 rounded-full" style={{ width: mark, height: mark }} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

/* ───────── buttons ───────── */

type PillKind = "primary" | "grey" | "ghost" | "danger";
const PILL: Record<PillKind, string> = {
  primary: "bg-btn text-btn-ink hover:bg-btn-hover",
  grey: "bg-chip text-ink hover:bg-[#28282d]",
  ghost: "text-ink-2 hover:bg-white/5 hover:text-ink",
  danger: "bg-down/12 text-down hover:bg-down/20",
};
export const pillClass = (kind: PillKind = "primary", className?: string) =>
  cx(
    "sx-press inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold sm:h-10",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60 disabled:cursor-not-allowed disabled:opacity-45",
    PILL[kind],
    className,
  );

export function Pill({ kind = "primary", icon, className, children, ...rest }: { kind?: PillKind; icon?: IconName } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={pillClass(kind, className)} {...rest}>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </button>
  );
}

export function PillLink({ href, kind = "primary", icon, className, children, ...rest }: { href: string; kind?: PillKind; icon?: IconName; className?: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={pillClass(kind, className)} {...rest}>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </Link>
  );
}

export function RoundIcon({ icon, label, onClick, href, className }: { icon: IconName; label: string; onClick?: () => void; href?: string; className?: string }) {
  const cls = cx(
    "sx-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-chip text-ink hover:bg-[#28282d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60 sm:h-10 sm:w-10",
    className,
  );
  return href ? (
    <Link href={href} aria-label={label} title={label} className={cls}>
      <Icon name={icon} size={17} />
    </Link>
  ) : (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cls}>
      <Icon name={icon} size={17} />
    </button>
  );
}

/* ───────── follow / message ───────── */

export const relKey = (wallet: string) => `social:rel:${wallet}`;

/**
 * Follow / Requested / Following / Follow back / Accept, and Message (Instagram's pair). A wallet with no XORR account
 * (the relationship read answers 404) gets nothing to press; a refusal says the server's own reason under the pills.
 */
export function FollowButtons({ wallet, message = true, size = "md" }: { wallet: string; message?: boolean; size?: "md" | "sm" }) {
  const rel = useApi(relKey(wallet), () => social.relationship(wallet), { staleMs: 10_000 });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const r = rel.data;
  if (rel.loading && !r) return <Skeleton className="h-10 w-28 rounded-full" />;
  if (!r || r.isMe) return null;
  const action = followAction(r);
  if (!action) return null;

  async function act() {
    if (busy || !action) return;
    setBusy(true);
    setProblem(null);
    try {
      const next: Relationship =
        action.run === "accept" ? await social.accept(wallet) : action.run === "unfollow" ? await social.unfollow(wallet) : await social.follow(wallet);
      prime(relKey(wallet), { ...next, isMe: false });
      void load("social:requests", social.requests);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  const small = size === "sm";
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void act()}
          disabled={busy}
          title={followHint(action)}
          aria-label={`${action.label}: ${followHint(action)}`}
          className={pillClass(action.primary ? "primary" : "grey", cx("min-w-[104px]", small && "h-9 min-w-[88px] px-3 sm:h-9"))}
        >
          {busy ? <span className="live-dot">·  ·  ·</span> : <span key={action.label} className="sx-swap">{action.label}</span>}
        </button>
        {message && <RoundIcon icon="chat" label="Message" href={`/dm/${wallet}`} className={small ? "h-9 w-9 sm:h-9 sm:w-9" : undefined} />}
      </div>
      {problem && <p className="max-w-[260px] text-right text-[11px] leading-snug text-down">{problem}</p>}
    </div>
  );
}

/* ───────── live prices ───────── */

/**
 * The live price a call is measured against (the phone's useCallPrices): every perp venue's mark, the xStocks' price
 * and the trending memes. A market none of them lists has no price, and its move reads as unknown rather than zero.
 */
export function useLivePrices() {
  const perps = useApi("perps:all", xorr.perps, { staleMs: 60_000 });
  const stocks = useApi("xstocks", xorr.xstocks, { staleMs: 60_000 });
  const memes = useApi("memes:trending", () => xorr.memeFeed("trending"), { staleMs: 60_000 });
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const { row } of perps.data?.rows ?? []) {
      if (row.markPrice == null) continue;
      map.set(`perps:${row.market}`, row.markPrice);
      map.set(`perps:${row.market.replace(/[-/].*$/, "").toUpperCase()}`, row.markPrice);
    }
    for (const r of stocks.data?.rows ?? []) if (r.price != null) map.set(`stocks:${r.symbol}`, r.price);
    for (const p of memes.data?.pools ?? []) if (p.priceUsd != null) map.set(`memes:${p.mint}`, p.priceUsd);
    return (call: Pick<CrewCall, "kind" | "market">) => map.get(`${call.kind}:${call.market}`) ?? null;
  }, [perps.data, stocks.data, memes.data]);
}

/** The page body's frame: centred, padded, with the status bar's height kept clear at the foot. */
export function Page({ children, width = 1120, className }: { children: ReactNode; width?: number; className?: string }) {
  return (
    <div className={cx("mx-auto w-full px-4 pb-10 pt-3 lg:px-6", className)} style={{ maxWidth: width }}>
      {children}
    </div>
  );
}

/* ───────── motion ───────── */

/** The stagger a list row enters with: the first twelve rise in turn, the rest are simply there. */
export function rise(i: number, className?: string): { className?: string; style?: CSSProperties } {
  if (i >= 12) return { className };
  return { className: cx("sx-rise", className), style: { ["--i" as string]: i } as CSSProperties };
}

/** Moves an element at a fraction of the page's scroll (the profile banner's art). Off under reduced motion. */
export function useParallax<T extends HTMLElement>(factor = 0.18): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const el = ref.current;
      if (el) el.style.transform = `translate3d(0, ${Math.min(80, window.scrollY * factor).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    apply();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [factor]);
  return ref;
}

/**
 * Text tabs whose underline slides from the old tab to the new one (transform only), the theme's underline tabs
 * otherwise: white when active, muted when not, a 2px bar under the active label.
 */
export function SlideTabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: readonly { value: T; label: ReactNode }[]; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrap.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!el) return;
      const x = el.offsetLeft + 8;
      const w = Math.max(0, el.offsetWidth - 16);
      // Only a real move sets state, so a re-render with a fresh items array never loops.
      setBar((b) => (b && b.x === x && b.w === w ? b : { x, w }));
    };
    measure();
    // Each tab is watched too: a count loading into a label ("Calls" → "Calls 3") moves the tabs after it.
    const ro = new ResizeObserver(measure);
    if (wrap.current) {
      ro.observe(wrap.current);
      wrap.current.querySelectorAll('[role="tab"]').forEach((el) => ro.observe(el));
    }
    return () => ro.disconnect();
  }, [value, items.length]);
  return (
    <div ref={wrap} role="tablist" className={cx("relative flex items-center gap-1", className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(it.value)}
            className={cx(
              "relative h-11 whitespace-nowrap px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender/50 sm:h-10",
              on ? "text-ink" : "text-mute hover:text-ink",
            )}
          >
            {it.label}
          </button>
        );
      })}
      {bar && (
        <span
          aria-hidden
          className="sx-ink pointer-events-none absolute bottom-0 left-0 h-[2px] w-[100px] rounded bg-ink"
          style={{ transform: `translateX(${bar.x}px) scaleX(${bar.w / 100})` }}
        />
      )}
    </div>
  );
}

/** A scene from public/art/scenes that pops in once and then floats slowly (both off under reduced motion). */
export function SceneArt({ name, size = 120, className }: { name: string; size?: number; className?: string }) {
  return (
    <span className={cx("sx-pop inline-flex", className)}>
      <img src={`/art/scenes/${name}.png`} alt="" width={size} height={size} className="sx-float object-contain" style={{ width: size, height: size }} draggable={false} />
    </span>
  );
}

/** Nothing found: the lost agent over a title, a line and an optional way on. */
export function Lost({ title, detail, action, className }: { title: string; detail?: ReactNode; action?: { label: string; href: string }; className?: string }) {
  return (
    <div className={cx("sx-fade flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      <SceneArt name="l-lost" size={132} />
      <p className="mt-1 text-[15px] font-semibold text-ink">{title}</p>
      {detail && <p className="max-w-sm text-[13px] leading-relaxed text-mute">{detail}</p>}
      {action && (
        <Link href={action.href} className={pillClass("primary", "mt-2")}>
          {action.label}
        </Link>
      )}
    </div>
  );
}
