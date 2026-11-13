/** A Yes/No odds bar: the Yes share in green, the rest in red; empty when there is no price. */
export function OddsBar({ yes }: { yes: number | null }) {
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      {yes != null && (
        <>
          <span className="h-full bg-up" style={{ width: `${Math.max(0, Math.min(100, yes))}%` }} />
          <span className="h-full flex-1 bg-down/70" />
        </>
      )}
    </div>
  );
}
