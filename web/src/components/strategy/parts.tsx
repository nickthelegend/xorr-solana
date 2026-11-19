"use client";
/**
 * The Strategy Market's shared pieces on the web (2026-11-19), in XORR's theme: grey panels on black, hairlines between
 * rows, white for what is chosen or good, and green and red only on a return.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { VenueLogo } from "@/components/VenueLogo";
import { Badge, InfoTip, cx } from "@/components/ui";
import { MotionStyles } from "./motion";
import {
  RULE_GROUPS,
  VERDICT_ART,
  VERDICT_LABEL,
  instrumentSymbol,
  instrumentVenue,
  ruleChips,
  type InstrumentKind,
  type Rules,
  type Verdict,
} from "@/lib/strategies";

/** The page frame every Strategy Market route shares. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("mx-auto w-full max-w-[1400px] px-4 pb-10 pt-4 lg:px-6 lg:pt-5", className)}>
      <MotionStyles />
      {children}
    </div>
  );
}

const TINTS = ["#232327", "#1c1c20", "#2a2a2f", "#202024", "#26262b", "#18181b"];

/**
 * The mark for what a strategy trades: the share's or the coin's real logo (from `/market/logos`), with the venue its
 * orders go to in the corner. A symbol with no known logo shows its initial on a tint, never another asset's mark.
 */
export function InstrumentMark({
  label,
  kind,
  logos,
  size = 40,
  venue = true,
}: {
  label: string;
  kind: InstrumentKind;
  logos: Record<string, string | null>;
  size?: number;
  venue?: boolean;
}) {
  const symbol = instrumentSymbol(label, kind);
  const [broken, setBroken] = useState<string | null>(null);
  const src = logos[symbol] ?? null;
  const v = venue ? instrumentVenue(kind) : null;
  const tint = TINTS[[...symbol].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
  const badge = Math.max(12, Math.round(size * 0.42));
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full" style={{ background: tint }}>
        {src && broken !== src ? (
          <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setBroken(src)} />
        ) : (
          <span aria-hidden className="font-semibold text-white/85" style={{ fontSize: size * 0.38 }}>
            {symbol.slice(0, 1).toUpperCase()}
          </span>
        )}
      </span>
      {v && (
        <span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-panel" title={v === "phoenix" ? "Phoenix perps" : "xStocks"}>
          <VenueLogo venue={v} size={badge} round />
        </span>
      )}
    </span>
  );
}

const VERDICT_TONE: Record<Verdict, "ink" | "mute" | "warn"> = { robust: "ink", fragile: "mute", "likely luck": "warn" };

export function VerdictBadge({ verdict, className }: { verdict: Verdict | null | undefined; className?: string }) {
  if (!verdict) return <Badge className={cx("shrink-0 whitespace-nowrap", className)}>Unscored</Badge>;
  return (
    <Badge tone={VERDICT_TONE[verdict]} className={cx("shrink-0 whitespace-nowrap", className)}>
      {VERDICT_LABEL[verdict]}
    </Badge>
  );
}

/** The verdict as its glass medallion. It sits beside the verdict's words, never in place of them. */
export function VerdictMedal({ verdict, size = 40, className }: { verdict: Verdict; size?: number; className?: string }) {
  return <img src={VERDICT_ART[verdict]} alt="" width={size} height={size} className={cx("xs-pop shrink-0 select-none object-contain", className)} style={{ width: size, height: size }} />;
}

const MEDAL = { 1: "gold", 2: "silver", 3: "bronze" } as const;

/** Gold, silver and bronze for the first three; a plain number from fourth down. */
export function RankMark({ place, size = 28 }: { place: number; size?: number }) {
  if (place >= 1 && place <= 3)
    return (
      <img
        src={`/art/icons/medal-${MEDAL[place as 1 | 2 | 3]}.png`}
        alt={`Place ${place}`}
        width={size}
        height={size}
        className="xs-pop shrink-0 select-none object-contain"
        style={{ width: size, height: size, ["--xs-d" as string]: `${80 + place * 90}ms` }}
      />
    );
  return (
    <span className="num inline-flex shrink-0 items-center justify-center text-[12px] text-mute" style={{ width: size, height: size }}>
      {place}
    </span>
  );
}

/** A label and a figure on one line, a hairline under it. */
export function Fact({
  label,
  value,
  tone,
  hint,
  last,
  text,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "up" | "down" | "flat" | "ink" | "warn";
  hint?: string;
  last?: boolean;
  /** A value in words rather than a figure: no tabular digits. */
  text?: boolean;
}) {
  return (
    <div className={cx("flex min-h-[40px] items-center justify-between gap-4 py-2", !last && "border-b border-line")}>
      <span className="min-w-0 text-[13px] text-mute" title={hint}>
        {label}
      </span>
      <span
        className={cx(
          "shrink-0 text-right text-[13px] font-medium",
          !text && "num",
          tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "warn" ? "text-warn" : "text-ink",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/** A small headed tile: one figure, what it is, and where it comes from. */
export function StatTile({
  label,
  value,
  sub,
  tone,
  icon,
  art,
  tag,
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "up" | "down" | "flat";
  icon?: IconName;
  art?: string;
  /** Where the figure comes from ("live", "backtest"), as a small tag beside the label. */
  tag?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1 rounded-panel bg-panel p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-mute">
          {icon && <Icon name={icon} size={13} />}
          <span className="truncate">{label}</span>
        </span>
        {art && <img src={art} alt="" width={28} height={28} className="h-7 w-7 shrink-0 object-contain" />}
        {tag && <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.04em] text-mute">{tag}</span>}
      </div>
      <span className={cx("num truncate text-[24px] font-semibold leading-tight tracking-tight", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink")}>
        {value}
      </span>
      {sub && <span className="text-[12px] leading-snug text-mute">{sub}</span>}
      {children}
    </div>
  );
}

/** The rules as filled chips, grouped by what each one says. */
export function RuleChips({ rules }: { rules: Rules }) {
  const chips = ruleChips(rules);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {RULE_GROUPS.map((g) => {
        const these = chips.filter((c) => c.group === g.key);
        if (these.length === 0) return null;
        return (
          <div key={g.key} className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{g.label}</p>
            <div className="flex flex-wrap gap-1.5">
              {these.map((c) => (
                <span key={c.text} className="rounded-full bg-chip px-3 py-1.5 text-[12px] text-ink">
                  {c.text}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Filled chips that choose one value (filters, sorts, modes). Each is at least 44px tall to a finger: the chip is drawn
 * at 32px and its hit area reaches past it.
 */
export function Chips<T extends string>({
  value,
  onChange,
  items,
  label,
  className,
  nowrap,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly { value: T; label: ReactNode; title?: string }[];
  label: string;
  className?: string;
  /** One line that scrolls sideways (inside a scroller) instead of wrapping. */
  nowrap?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("flex items-center gap-1.5", nowrap ? "flex-nowrap" : "flex-wrap", className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={it.title}
            onClick={() => onChange(it.value)}
            className={cx(
              "xs-press relative inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60",
              on ? "bg-select text-ink" : "bg-chip text-ink-2 hover:bg-[#28282d] hover:text-ink",
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** A labelled amount field: filled, never outlined, its unit on the right and its caption under it. */
export function AmountField({
  label,
  value,
  onChange,
  placeholder,
  caption,
  tip,
  unit = "USDC",
  error,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  caption?: ReactNode;
  /** One short explanation behind an "i" beside the label. */
  tip?: ReactNode;
  unit?: string;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1">
          <label htmlFor={id} className="text-[13px] text-ink-2">
            {label}
          </label>
          {tip && <InfoTip label={`About ${label.toLowerCase()}`} align="left">{tip}</InfoTip>}
        </span>
        <span className="text-[11px] text-faint">{unit}</span>
      </div>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        placeholder={placeholder}
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        aria-invalid={!!error}
        aria-describedby={caption || error ? `${id}-c` : undefined}
        className={cx(
          "num h-11 w-full rounded-lg bg-raise px-3.5 text-[15px] text-ink outline-none transition-shadow placeholder:text-faint focus:ring-2",
          error ? "ring-1 ring-down/50 focus:ring-down/60" : "focus:ring-lavender/50",
        )}
      />
      {(error || caption) && (
        <p id={`${id}-c`} className={cx("text-[12px] leading-snug", error ? "text-down" : "text-mute")}>
          {error ?? caption}
        </p>
      )}
    </div>
  );
}

/**
 * A modal: centred on a desktop, a sheet from the bottom on a phone. Escape and the backdrop close it, focus moves into
 * it on open and back to where it was on close.
 */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input, button:not([data-close]), textarea, select, a[href]");
    (first ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>("input, button, textarea, select, a[href]")].filter((el) => !el.hasAttribute("disabled"));
      if (f.length === 0) return;
      const a = f[0]!;
      const z = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Close" data-close tabIndex={-1} onClick={onClose} className="xs-fade absolute inset-0 bg-black/70 backdrop-blur-[2px]" />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          "xs-rise relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[22px] bg-panel shadow-2xl outline-none sm:rounded-[22px]",
          wide ? "sm:max-w-[640px]" : "sm:max-w-[460px]",
        )}
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight">
              {title}
            </h2>
            {subtitle && <div className="mt-1 text-[12px] text-mute">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="scroll min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

/** A section heading inside a page, with room for an action on the right. */
export function SectionHead({ title, sub, right, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="text-[15px] font-semibold">
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-[12px] text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** A thin top bar that says where a page sits: Strategy market › here. */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 flex min-w-0 items-center gap-1 text-[12px] text-mute">
      {items.map((it, i) => (
        <span key={`${it.label}${i}`} className="flex min-w-0 items-center gap-1">
          {i > 0 && <Icon name="chevronRight" size={12} className="shrink-0 text-faint" />}
          {it.href ? (
            <Link href={it.href} className="hit shrink-0 rounded hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60">
              {it.label}
            </Link>
          ) : (
            <span aria-current="page" className="truncate text-ink-2">
              {it.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
