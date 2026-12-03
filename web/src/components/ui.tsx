"use client";
/** The terminal's small parts: buttons, tabs, avatars, sparklines and the loading, empty and error states. */
import Link from "next/link";
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { describe } from "@/lib/errors";
import { age as fmtAge, tone } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { THEME } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/**
 * The XORR mark (2026-11-19, the phone's src/ui/XorrLogo.tsx): an X of two rounded strokes, lavender falling and white
 * rising over it through a gap in the ground colour so the two interlock, with a small lavender point orbiting top right.
 * `ground` is the colour behind the mark, which the gap is cut in.
 */
export function Mark({ size = 22, ground = THEME.bg }: { size?: number; ground?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="XORR">
      <line x1="25" y1="27" x2="73" y2="75" stroke={THEME.lavender} strokeWidth="17" strokeLinecap="round" />
      <line x1="25" y1="75" x2="73" y2="27" stroke={ground} strokeWidth="27" strokeLinecap="round" />
      <line x1="25" y1="75" x2="73" y2="27" stroke={THEME.ink} strokeWidth="17" strokeLinecap="round" />
      <circle cx="84" cy="16" r="6.5" fill={THEME.lavender} />
    </svg>
  );
}

/** XORR as a word: the mark standing in for the X, then ORR in the display weight. */
export function Wordmark({ height = 18, ground = THEME.bg, className }: { height?: number; ground?: string; className?: string }) {
  return (
    <span className={cx("inline-flex items-center", className)} aria-label="XORR" role="img">
      <Mark size={Math.round(height * 1.3)} ground={ground} />
      <span
        aria-hidden
        className="font-bold tracking-[0.02em] text-ink"
        style={{ fontSize: Math.round(height * 1.05), lineHeight: 1, marginLeft: -Math.round(height * 0.14) }}
      >
        ORR
      </span>
    </span>
  );
}

type BtnKind = "primary" | "grey" | "ghost" | "outline" | "buy" | "sell" | "danger";
const BTN: Record<BtnKind, string> = {
  primary: "bg-btn text-btn-ink font-semibold hover:bg-btn-hover",
  grey: "bg-chip text-ink font-semibold hover:bg-[#28282d]",
  ghost: "text-ink-2 hover:text-ink hover:bg-white/5",
  outline: "border border-line-strong text-ink-2 hover:text-ink hover:bg-white/5",
  /** The trade sides: Buy is green with black ink, Sell is red with white ink, on every ticket and quick-trade control. */
  buy: "bg-up text-black font-semibold hover:brightness-110",
  sell: "bg-down text-white font-semibold hover:brightness-110",
  danger: "border border-down/40 text-down hover:bg-down/10",
};

export function Button({
  kind = "primary",
  size = "md",
  className,
  icon,
  children,
  ...rest
}: {
  kind?: BtnKind;
  size?: "sm" | "md" | "lg";
  icon?: IconName;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx(
        "press inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-h-11 [@media(pointer:coarse)]:min-h-11",
        size === "sm" && "h-7 px-2.5 text-[12px]",
        size === "md" && "h-8 px-3 text-[13px]",
        size === "lg" && "h-11 px-4 text-[14px]",
        BTN[kind],
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === "lg" ? 16 : 14} />}
      {children}
    </button>
  );
}

/**
 * The two trade sides as one segmented switch, as Binance and Hyperliquid draw it: the chosen side fills green (Buy, black
 * ink) or red (Sell, white ink), the other stays a quiet grey. `hint` adds a small venue word after each side ("Long",
 * "Short") where a perp venue needs it.
 */
export function SideSwitch({
  value,
  onChange,
  hint,
  neutral = false,
  className,
}: {
  value: "buy" | "sell";
  onChange: (v: "buy" | "sell") => void;
  neutral?: boolean;
  hint?: { buy: string; sell: string };
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label="Side" className={cx("grid grid-cols-2 gap-1 rounded-full bg-white/[0.05] p-1", className)}>
      {(["buy", "sell"] as const).map((s) => {
        const on = value === s;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(s)}
            className={cx(
              "press inline-flex h-8 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-colors max-sm:h-11",
              on ? (neutral ? "bg-btn text-btn-ink" : s === "buy" ? "bg-up text-black" : "bg-down text-white") : "text-mute hover:text-ink",
            )}
          >
            {s === "buy" ? "Buy" : "Sell"}
            {hint && <span className={cx("text-[11px] font-medium", on ? "opacity-70" : "text-faint")}>{hint[s]}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function IconButton({
  icon,
  label,
  active,
  className,
  ...rest
}: { icon: IconName; label: string; active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "press inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors max-sm:h-11 max-sm:w-11 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11",
        active ? "bg-white/10 text-ink" : "text-ink-2 hover:bg-white/5 hover:text-ink",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

/** Text tabs. "pill": a white wash behind white text (timeframes); "plain": white when active (page tabs). */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  kind = "plain",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly (T | { value: T; label: ReactNode })[];
  kind?: "plain" | "pill" | "underline";
  className?: string;
}) {
  // The underline is one bar that slides to the selected tab (transform only), measured after layout.
  const box = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    if (kind !== "underline") return;
    const el = box.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el) return;
    const measure = () => {
      const x = el.offsetLeft + 8;
      const w = Math.max(0, el.offsetWidth - 16);
      setBar((b) => (b && b.x === x && b.w === w ? b : { x, w }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, kind, items.length]);
  return (
    <div ref={box} role="tablist" className={cx("relative flex items-center gap-1", className)}>
      {kind === "underline" && bar && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-px origin-left bg-ink transition-transform duration-200 ease-out"
          style={{ transform: `translateX(${bar.x}px) scaleX(${bar.w})` }}
        />
      )}
      {items.map((it) => {
        const v = typeof it === "string" ? it : it.value;
        const label = typeof it === "string" ? it : it.label;
        const on = v === value;
        return (
          <button
            key={v}
            role="tab"
            aria-selected={on}
            type="button"
            onClick={() => onChange(v)}
            className={cx(
              // Phones and touch screens get 44px targets; a mouse on a wide screen keeps the dense rows.
              "whitespace-nowrap transition-colors max-sm:min-h-11 [@media(pointer:coarse)]:min-h-11",
              kind === "pill" && "h-7 rounded px-2.5 text-[12px] font-medium",
              kind === "pill" && (on ? "bg-select text-ink" : "text-mute hover:text-ink"),
              kind === "plain" && "h-8 rounded-md px-3 text-[13px] font-medium",
              kind === "plain" && (on ? "bg-white/[0.07] text-ink" : "text-mute hover:text-ink"),
              kind === "underline" && "relative h-9 px-3 text-[13px] font-medium",
              kind === "underline" && (on ? "text-ink" : "text-mute hover:text-ink"),
            )}
          >
            {label}
            {kind === "underline" && on && !bar && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded bg-ink" />}
          </button>
        );
      })}
    </div>
  );
}

/** A coloured figure: green when it rose, red when it fell, muted when flat or unknown. */
export function Change({ value, children, className }: { value: number | null | undefined; children: ReactNode; className?: string }) {
  const t = tone(value);
  return (
    <span className={cx("num", t === "up" ? "text-up" : t === "down" ? "text-down" : "text-mute", className)}>{children}</span>
  );
}

const AVATAR_TINTS = ["#232327", "#1c1c20", "#2a2a2f", "#202024", "#26262b", "#18181b"];

/** A token's image, or its initial on a tint chosen from its name, with an optional corner badge. */
export function TokenAvatar({
  src,
  name,
  size = 48,
  badge,
  ring = "#2a2a2a",
}: {
  src?: string | null;
  name: string;
  size?: number;
  badge?: ReactNode;
  ring?: string;
}) {
  const [broken, setBroken] = useState(false);
  const tint = AVATAR_TINTS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TINTS.length];
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-[6px] border"
        style={{ borderColor: ring, background: tint }}
      >
        {src && !broken ? (
          <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setBroken(true)} />
        ) : (
          <span className="font-semibold text-white/85" style={{ fontSize: size * 0.4 }}>
            {name.replace(/^\$/, "").slice(0, 1).toUpperCase() || "?"}
          </span>
        )}
      </span>
      {badge && (
        <span className="absolute -bottom-1 -right-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-bg bg-raise text-[9px]">
          {badge}
        </span>
      )}
    </span>
  );
}

/**
 * An area sparkline from a series of closes. Draws nothing for fewer than two points, rather than a fake line; says
 * `empty` instead. Memoised on the series' values, so a poll that returns the same closes does not redraw it.
 */
function SparklineBase({
  points,
  width = 120,
  height = 40,
  className,
  empty = "No history",
  title,
}: {
  points: number[] | null | undefined;
  width?: number;
  height?: number;
  className?: string;
  empty?: ReactNode;
  title?: string;
}) {
  const id = `sp${useId().replace(/:/g, "")}`;
  const clean = (points ?? []).filter(Number.isFinite);
  if (clean.length < 2)
    return (
      <span className={cx("text-[11px] text-faint", className)} title={title}>
        {empty}
      </span>
    );
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const xy = clean.map((p, i) => [(i / (clean.length - 1)) * width, height - 3 - ((p - min) / span) * (height - 6)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const up = clean[clean.length - 1]! >= clean[0]!;
  const color = up ? THEME.up : THEME.down;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.32" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${width},${height}L0,${height}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
export const Sparkline = memo(
  SparklineBase,
  (a, b) =>
    a.width === b.width &&
    a.height === b.height &&
    a.className === b.className &&
    a.title === b.title &&
    a.empty === b.empty &&
    (a.points ?? []).join() === (b.points ?? []).join(),
);

/** "4m" since a time, ticking on its own so the row around it need not re-render. */
export function Age({ at, className, title }: { at: string | number | null | undefined; className?: string; title?: string }) {
  const now = useNow();
  return (
    <span className={cx("num", className)} title={title}>
      {fmtAge(at, now || undefined)}
    </span>
  );
}

/** A favourites star: filled when the market is on the person's watchlist. */
export function Star({ on, onToggle, label, className }: { on: boolean; onToggle: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${label} from watchlist` : `Add ${label} to watchlist`}
      title={on ? "On your watchlist" : "Add to watchlist"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={cx("hit relative z-10 inline-flex h-5 w-5 items-center justify-center rounded transition-colors", on ? "text-warn" : "text-faint hover:text-ink", className)}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
      </svg>
    </button>
  );
}

/**
 * A number that rolls: when the formatted figure changes, only the digits that changed roll in, from below when it
 * rose and from above when it fell. Tabular figures, so nothing shifts sideways. Off under reduced motion (globals.css).
 */
export function Ticker({
  value,
  format,
  className,
  empty = "—",
}: {
  value: number | null | undefined;
  format: (n: number) => string;
  className?: string;
  empty?: string;
}) {
  const ok = value != null && Number.isFinite(value);
  const text = ok ? format(value) : empty;
  const [shown, setShown] = useState({ text, prev: text, value: ok ? value : null, dir: "up" as "up" | "down", gen: 0 });
  // Derived from the previous render, React's documented pattern: no effect, no extra paint.
  if (shown.text !== text)
    setShown({
      text,
      prev: shown.text,
      value: ok ? value : null,
      dir: ok && shown.value != null && value < shown.value ? "down" : "up",
      gen: shown.gen + 1,
    });
  const chars = [...text];
  const before = [...shown.prev];
  const pad = before.length - chars.length;
  return (
    <span className={cx("num inline-flex whitespace-nowrap", className)}>
      <span className="sr-only">{text}</span>
      {chars.map((ch, i) => {
        const was = before[i + pad];
        const changed = shown.gen > 0 && was !== ch && /\d/.test(ch);
        return (
          <span key={changed ? `${shown.gen}:${i}` : `s:${i}:${ch}`} aria-hidden className={changed ? (shown.dir === "up" ? "digit-up" : "digit-down") : undefined}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}

/**
 * "up" or "down" for a moment after a live figure moves, so a row can flash the way Axiom's tables do; null otherwise
 * and on the first render. The flash is a CSS class (`flash-up` / `flash-down` in globals.css), off under reduced motion.
 */
export function useFlash(value: number | null | undefined): "up" | "down" | null {
  const last = useRef(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = value;
    if (prev == null || value == null || prev === value) return;
    // Set from the effect on purpose: the flash is a reaction to the figure changing after it was drawn.
    setDir(value > prev ? "up" : "down");
    const t = setTimeout(() => setDir(null), 1200);
    return () => clearTimeout(t);
  }, [value]);
  return dir;
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={cx("skeleton block", className)} />;
}

/** The agent scenes (2026-11-19, public/art/scenes) an empty state can show in place of its icon. */
export type SceneName =
  | "agent-paused"
  | "agent-thinking"
  | "alerts-empty"
  | "call-megaphone"
  | "cat-memes"
  | "cat-perps"
  | "cat-predict"
  | "cat-stocks"
  | "filled"
  | "fixing"
  | "limit-reached"
  | "offline"
  | "portfolio"
  | "recurring"
  | "rewards"
  | "watchlist-empty"
  | "crew"
  | "deposit"
  | "empty-inbox"
  | "empty-positions"
  | "follow"
  | "help"
  | "kill-switch"
  | "leaderboard"
  | "loss"
  | "new-agent"
  | "search"
  | "strategy-market"
  | "streak"
  | "win";

/** An empty state: art or an icon, a title, at most one short line, and at most one white action. */
export function Empty({
  icon = "chart",
  art,
  title,
  detail,
  action,
  className,
}: {
  icon?: IconName;
  /** One of the agent scenes, drawn instead of the icon. */
  art?: SceneName;
  title: string;
  detail?: ReactNode;
  action?: { label: string; onClick?: () => void; href?: string };
  className?: string;
}) {
  return (
    <div className={cx("rise-in flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      {art ? (
        <img src={`/art/scenes/${art}.png`} alt="" width={120} height={120} className="float pop-in h-[96px] w-[96px] object-contain sm:h-[120px] sm:w-[120px]" />
      ) : (
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-raise text-mute">
          <Icon name={icon} size={22} />
        </span>
      )}
      <p className="text-[14px] font-semibold text-ink">{title}</p>
      {detail && <p className="max-w-xs text-[12px] leading-relaxed text-mute">{detail}</p>}
      {action &&
        (action.href ? (
          <Link
            href={action.href}
            className="mt-1 inline-flex h-8 items-center rounded-full bg-btn px-3 text-[13px] font-semibold text-btn-ink hover:bg-btn-hover [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:px-4"
          >
            {action.label}
          </Link>
        ) : (
          <Button className="mt-1" onClick={action.onClick}>
            {action.label}
          </Button>
        ))}
    </div>
  );
}

/** A failure in the server's own words, with a retry; a Setup required read says exactly what is missing. */
export function Failure({
  error,
  onRetry,
  compact,
  className,
  retrying,
}: {
  error: unknown;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
  /** The read asks again on its own (useApi `retryAt`): say so, beside the manual retry. */
  retrying?: boolean;
}) {
  const f = describe(error);
  const setup = f.kind === "setup";
  if (compact)
    return (
      <div className={cx("flex items-start gap-2 rounded-md border px-3 py-2 text-[12px]", setup ? "border-warn/30 bg-warn/5 text-warn" : "border-down/25 bg-down/5 text-down", className)}>
        <Icon name={setup ? "lock" : "alert"} size={14} className="mt-px shrink-0" />
        <span className="min-w-0 break-words">
          <b className="font-semibold">{f.title}.</b> <span className="text-ink-2">{f.detail}</span>
        </span>
        {retrying && !setup && <span className="live-dot ml-auto shrink-0 text-[11px] text-mute">Retrying</span>}
        {onRetry && !setup && (
          <button type="button" onClick={onRetry} className={cx("shrink-0 text-ink-2 underline-offset-2 hover:underline", !retrying && "ml-auto")}>
            Retry
          </button>
        )}
      </div>
    );
  // A lost connection shows the offline scene, anything else that broke the fixing scene; setup keeps its lock.
  const scene = setup ? null : f.kind === "network" || f.kind === "timeout" ? "offline" : "fixing";
  return (
    <div className={cx("rise-in flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      {scene ? (
        <img src={`/art/scenes/${scene}.png`} alt="" width={96} height={96} className="float pop-in h-[84px] w-[84px] object-contain" />
      ) : (
        <span className="flex h-14 w-14 items-center justify-center rounded-full border border-warn/30 bg-warn/5 text-warn">
          <Icon name="lock" size={22} />
        </span>
      )}
      <p className="text-[13px] font-semibold text-ink">{f.title}</p>
      <p className="max-w-md break-words text-[12px] leading-relaxed text-mute">{f.detail}</p>
      {retrying && !setup && (
        <p className="flex items-center gap-1.5 text-[11px] text-faint">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-mute" /> Retrying on its own
        </p>
      )}
      {onRetry && !setup && (
        <Button className="mt-1" onClick={onRetry} icon="refresh">
          Try again
        </Button>
      )}
    </div>
  );
}

/**
 * A small "i" that opens one short explanation on press (and closes on a second press, Escape or leaving it), for the
 * few things that must be explained, so the page itself carries no paragraphs.
 */
export function InfoTip({ children, label = "More info", className, align = "center" }: { children: ReactNode; label?: string; className?: string; align?: "center" | "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={cx("relative inline-flex align-middle", className)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="hit inline-flex h-5 w-5 items-center justify-center rounded-full text-faint transition-colors hover:text-ink"
      >
        <Icon name="info" size={13} />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={cx(
            "pop-open absolute top-[calc(100%+6px)] z-50 w-[min(260px,calc(100vw-32px))] rounded-lg border border-line-strong bg-[#141414] px-3 py-2 text-left text-[12px] font-normal normal-case leading-relaxed tracking-normal text-ink-2 shadow-2xl shadow-black/60",
            align === "center" && "left-1/2 -translate-x-1/2",
            align === "left" && "left-0",
            align === "right" && "right-0",
          )}
        >
          {children}
        </span>
      )}
    </span>
  );
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
      className={cx("hit inline-flex items-center text-mute transition-colors hover:text-ink", className)}
    >
      <Icon name={done ? "check" : "copy"} size={12} />
    </button>
  );
}

export function Badge({ children, tone: t = "mute", className }: { children: ReactNode; tone?: "mute" | "up" | "down" | "warn" | "ink"; className?: string }) {
  const map = {
    mute: "bg-white/[0.06] text-ink-2",
    up: "bg-up/10 text-up",
    down: "bg-down/10 text-down",
    warn: "bg-warn/10 text-warn",
    ink: "bg-white/[0.1] text-ink",
  } as const;
  return (
    <span className={cx("inline-flex h-[18px] items-center gap-1 rounded px-1.5 text-[11px] font-medium leading-none", map[t], className)}>
      {children}
    </span>
  );
}

/** A dense panel: near-black, separated from its neighbours by the page's 1px gutter rather than a border. */
export function Panel({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cx("rounded-panel bg-panel", className)} {...rest}>
      {children}
    </section>
  );
}
