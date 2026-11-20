import { useId, type CSSProperties } from "react";

/**
 * The XORR mark (2026-11-19; the phone's src/ui/XorrLogo.tsx and the web's Mark in web/src/components/ui.tsx): an X of
 * two rounded strokes, lavender falling and white rising over it through a gap so the two interlock, with a small
 * lavender point orbiting top right. Drawn in a 100-unit box.
 *
 * The gap is cut in `ground`, the colour behind the mark, exactly as the app draws it. Left unset, the gap is knocked
 * out of the falling stroke instead, so the mark sits right on a gradient, a film or glass as well as on a flat ground.
 * `tone="ink"` draws the whole mark in `currentColor`, for a coloured tile.
 */
const FALL = { x1: 25, y1: 27, x2: 73, y2: 75 } as const;
const RISE = { x1: 25, y1: 75, x2: 73, y2: 27 } as const;
const STROKE = 17;
const GAP = 27;
const POINT = { cx: 84, cy: 16, r: 6.5 } as const;

export const XORR_LAVENDER = "#AB9FF2";
export const XORR_WHITE = "#F7F7F8";

/** The glyph's own box (the X with its round caps, and the point), so a header can size the X, not the empty frame. */
const TIGHT_VIEWBOX = "16 9 75 75";

type MarkProps = {
  className?: string;
  style?: CSSProperties;
  /** The colour behind the mark, for the gap; unset knocks the gap out instead. */
  ground?: string;
  tone?: "brand" | "ink";
  /** Crop to the glyph instead of the app's 100-unit frame. */
  tight?: boolean;
  /** What a screen reader says; without it the mark is decoration. */
  title?: string;
};

export function XorrMark({ className, style, ground, tone = "brand", tight = false, title }: MarkProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fall = tone === "ink" ? "currentColor" : XORR_LAVENDER;
  const rise = tone === "ink" ? "currentColor" : XORR_WHITE;
  const knockout = ground === undefined;
  return (
    <svg
      viewBox={tight ? TIGHT_VIEWBOX : "0 0 100 100"}
      className={className}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {knockout ? (
        <defs>
          <mask id={`${id}-gap`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="#fff" />
            <line {...RISE} stroke="#000" strokeWidth={GAP} strokeLinecap="round" />
          </mask>
        </defs>
      ) : null}
      <line {...FALL} stroke={fall} strokeWidth={STROKE} strokeLinecap="round" mask={knockout ? `url(#${id}-gap)` : undefined} />
      {knockout ? null : <line {...RISE} stroke={ground} strokeWidth={GAP} strokeLinecap="round" />}
      <line {...RISE} stroke={rise} strokeWidth={STROKE} strokeLinecap="round" />
      <circle {...POINT} fill={fall} />
    </svg>
  );
}

/**
 * XORR as a word: the mark standing in for the X, then ORR in the bold weight, as the web's Wordmark draws it. `height`
 * sets the size (ORR is set at 1.05 x height, the mark's frame at 1.3 x height).
 */
export function XorrWordmark({ height = 18, ground, className }: { height?: number; ground?: string; className?: string }) {
  const mark = Math.round(height * 1.3);
  return (
    <span role="img" aria-label="XORR" className={`inline-flex items-center ${className ?? ""}`}>
      <XorrMark ground={ground} className="shrink-0" style={{ width: mark, height: mark }} />
      <span
        aria-hidden
        className="font-sans font-bold tracking-[0.02em]"
        style={{ color: XORR_WHITE, fontSize: Math.round(height * 1.05), lineHeight: 1, marginLeft: -Math.round(height * 0.14) }}
      >
        ORR
      </span>
    </span>
  );
}
