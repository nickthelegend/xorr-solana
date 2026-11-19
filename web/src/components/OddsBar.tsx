/**
 * A Yes/No odds bar: the Yes share in green over the No share in red; empty when there is no price. The green part
 * grows to its share by transform (scaleX), so a new price slides it rather than repainting the bar.
 */
export function OddsBar({ yes }: { yes: number | null }) {
  const p = yes == null ? null : Math.max(0, Math.min(100, yes)) / 100;
  return (
    <div className="relative h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      {p != null && (
        <>
          <span className="absolute inset-0 bg-down/70" />
          <span className="grow-x absolute inset-0 origin-left bg-up transition-transform duration-500 ease-out" style={{ transform: `scaleX(${p})` }} />
        </>
      )}
    </div>
  );
}
