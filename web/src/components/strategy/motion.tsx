"use client";
/**
 * The Strategy Market's motion (2026-11-19), in CSS and one small number ticker: rows rise in with a short stagger,
 * medallions pop once, charts draw in from the left, cards lift on hover, buttons press, tab content cross-fades under a
 * sliding underline, and figures roll to their value. Only transform, opacity and clip-path move, and all of it is off
 * under `prefers-reduced-motion: reduce`.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "@/components/ui";

const CSS = `
@keyframes xs-rise { from { opacity: 0; transform: translate3d(0, 10px, 0); } to { opacity: 1; transform: none; } }
@keyframes xs-pop { 0% { opacity: 0; transform: scale(.72); } 65% { opacity: 1; transform: scale(1.06); } 100% { opacity: 1; transform: scale(1); } }
@keyframes xs-fade { from { opacity: 0; transform: translate3d(0, 4px, 0); } to { opacity: 1; transform: none; } }
@keyframes xs-float { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(0, -7px, 0); } }
@keyframes xs-draw { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
.xs-rise { animation: xs-rise 240ms cubic-bezier(.2,.7,.2,1) backwards; animation-delay: calc(var(--xs-i, 0) * 35ms); }
.xs-pop { animation: xs-pop 460ms cubic-bezier(.2,.8,.3,1.1) backwards; animation-delay: var(--xs-d, 120ms); }
.xs-fade { animation: xs-fade 200ms ease-out backwards; }
.xs-draw { animation: xs-draw 700ms cubic-bezier(.35,.6,.2,1) backwards; }
.xs-float { animation: xs-float 3.6s ease-in-out 600ms infinite alternate both; }
.xs-lift { transition: transform 180ms ease-out, box-shadow 180ms ease-out, background-color 150ms ease-out; }
.xs-lift:hover { transform: translate3d(0, -2px, 0); box-shadow: 0 14px 32px -16px rgb(0 0 0 / .9), 0 6px 18px -10px rgb(255 255 255 / .06); }
.xs-press { transition: transform 110ms ease-out, background-color 150ms ease-out, color 150ms ease-out; }
.xs-press:active:not(:disabled) { transform: scale(.97); }
.xs-bar { transform-origin: 0 0; transition: transform 240ms cubic-bezier(.3,.7,.2,1); }
@media (prefers-reduced-motion: reduce) {
  .xs-rise, .xs-pop, .xs-fade, .xs-draw, .xs-float { animation: none !important; }
  .xs-lift, .xs-press, .xs-bar { transition: none !important; }
  .xs-lift:hover, .xs-press:active:not(:disabled) { transform: none !important; }
}
`;

/** The keyframes, once per document (React hoists and de-duplicates a style with an href). */
export function MotionStyles() {
  return (
    <style href="xorr-strategy-motion" precedence="default">
      {CSS}
    </style>
  );
}

/** The stagger for the i-th row: the first twelve rise in turn, the rest are simply there. */
export function rise(i: number): { className?: string; style?: CSSProperties } {
  if (i >= 12) return {};
  return { className: "xs-rise", style: { ["--xs-i" as string]: i } as CSSProperties };
}

function reduced() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A figure that rolls to its value: from zero on first view, from the last value when it changes. The words a screen
 * reader hears are the final value, never the frames in between.
 */
export function Ticker({ value, format, className, ms = 650 }: { value: number; format: (n: number) => string; className?: string; ms?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef<number | null>(null);
  useEffect(() => {
    const start = from.current ?? 0;
    from.current = value;
    if (reduced() || !Number.isFinite(value) || start === value) {
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(start + (value - start) * e);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return (
    <span className={className}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

/**
 * Text tabs whose white underline slides to the chosen one, with each panel fading in. `panels` renders the chosen
 * tab's content; it is keyed by tab so the fade runs on every switch.
 */
export function SlidingTabs<T extends string>({
  value,
  onChange,
  items,
  label,
  idPrefix,
  children,
  panelClassName,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly { value: T; label: ReactNode }[];
  label: string;
  idPrefix: string;
  children: ReactNode;
  panelClassName?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = bar.current?.querySelector<HTMLElement>(`[data-tab="${value}"]`);
      if (el) setPos({ x: el.offsetLeft + 12, w: el.offsetWidth - 24 });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [value]);
  const keys = (e: React.KeyboardEvent) => {
    const i = items.findIndex((t) => t.value === value);
    const next = e.key === "ArrowRight" ? items[(i + 1) % items.length] : e.key === "ArrowLeft" ? items[(i - 1 + items.length) % items.length] : null;
    if (!next) return;
    e.preventDefault();
    onChange(next.value);
    bar.current?.querySelector<HTMLElement>(`[data-tab="${next.value}"]`)?.focus();
  };
  return (
    <>
      <div ref={bar} role="tablist" aria-label={label} onKeyDown={keys} className="scroll relative flex overflow-x-auto border-b border-line px-2">
        {items.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            data-tab={t.value}
            id={`${idPrefix}-tab-${t.value}`}
            aria-selected={value === t.value}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={value === t.value ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={cx(
              "relative inline-flex h-12 shrink-0 items-center gap-1.5 px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lavender/60",
              value === t.value ? "text-ink" : "text-mute hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
        {pos && (
          <span
            aria-hidden
            className="xs-bar pointer-events-none absolute -bottom-px left-0 h-[2px] rounded bg-ink"
            style={{ width: 100, transform: `translate3d(${pos.x}px,0,0) scaleX(${pos.w / 100})` }}
          />
        )}
      </div>
      <div key={value} role="tabpanel" id={`${idPrefix}-panel`} aria-labelledby={`${idPrefix}-tab-${value}`} className={cx("xs-fade", panelClassName)}>
        {children}
      </div>
    </>
  );
}
