/**
 * The XORR mark (2026-11-19), the vector sister of the app icon: an X of two rounded strokes, the falling one lavender
 * and the rising one white passing over it with a gap cut in the ground's colour, and a small lavender point at the top
 * right. Same geometry as src/ui/XorrLogo.tsx, on a 100-unit box.
 */
const FALL = { x1: 25, y1: 27, x2: 73, y2: 75 } as const;
const RISE = { x1: 25, y1: 75, x2: 73, y2: 27 } as const;

type MarkProps = {
  className?: string;
  /** The colour behind the mark, for the interlock's gap. */
  ground?: string;
  /** What a screen reader says; omit for a decorative mark. */
  title?: string;
};

export function XorrX({ className, ground = "#000000", title }: MarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      strokeLinecap="round"
    >
      {title ? <title>{title}</title> : null}
      <line {...FALL} stroke="#AB9FF2" strokeWidth={17} />
      <line {...RISE} stroke={ground} strokeWidth={27} />
      <line {...RISE} stroke="#F7F7F8" strokeWidth={17} />
      <circle cx={84} cy={16} r={6.5} fill="#AB9FF2" />
    </svg>
  );
}

/** XORR as a word: the mark standing in for the X, then ORR in Inter's display weight. */
export function XorrWordmark({ className = "", ground = "#000000" }: { className?: string; ground?: string }) {
  return (
    <span role="img" aria-label="XORR" className={`inline-flex items-center ${className}`}>
      <XorrX className="h-[1.3em] w-[1.3em]" ground={ground} />
      <span aria-hidden className="-ml-[0.14em] text-[1em] font-semibold leading-none tracking-[0.02em] text-ink">
        ORR
      </span>
    </span>
  );
}
