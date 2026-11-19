/**
 * How much of the top of the screen the connection banner covers right now (2026-11-20).
 *
 * While XORR can't be reached, the one-line "Can't reach XORR" banner sits at the top of the app for as long as the
 * outage lasts, and it covered every screen's title and header buttons. The banner says its height here and `Screen`
 * moves its content down by that much, so nothing is hidden under it. Zero while there is no banner, and for the
 * three-second "Back online" pill, which floats over the top for a glance and is gone.
 */
import { useSyncExternalStore } from 'react';

let inset = 0;
const listeners = new Set<() => void>();

export function setBannerInset(next: number): void {
  const rounded = Math.max(0, Math.round(next));
  if (rounded === inset) return;
  inset = rounded;
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => inset;

export function useBannerInset(): number {
  return useSyncExternalStore(subscribe, read, read);
}
