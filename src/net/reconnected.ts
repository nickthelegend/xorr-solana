/**
 * The moment XORR answers again after an outage, said once to every read that is listening (2026-11-20).
 *
 * The "Back online" line used to ask people to check again by hand. Now the health check announces the turn from
 * unreachable to reachable here, and every `useAsync` read that is holding an error loads again by itself. Reads that
 * succeeded are left alone. No imports, so the data layer can listen without depending on the UI.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Called on every turn from unreachable to reachable. Returns the unsubscribe. */
export function onReconnected(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The health check saw XORR answer after failing: every listener runs once. */
export function announceReconnected(): void {
  for (const listener of [...listeners]) listener();
}
