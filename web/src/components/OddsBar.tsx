/** The filled width is the current YES price in cents. */
export function OddsBar({ yes }: { yes: number | null }) {
  const p = yes == null ? null : Math.max(0, Math.min(100, yes)) / 100;
  return (
    <div className="relative h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      {p != null && (
        <>
          <span className="absolute inset-0 bg-white/10" />
          <span className="grow-x absolute inset-0 origin-left bg-lavender transition-transform duration-500 ease-out" style={{ transform: `scaleX(${p})` }} />
        </>
      )}
    </div>
  );
}
