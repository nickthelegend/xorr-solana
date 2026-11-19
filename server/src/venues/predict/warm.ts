/**
 * Keeps the Predict tab's slow upstream reads warm (2026-11-19): Triad's market and pool scans, its labels API, and
 * pm-AMM's market scan.
 *
 * Called from the scheduler's tick. The first call (at boot) starts all three; after that at most every five minutes,
 * which keeps each one's last answer inside the window `keptRead` serves at once, while people using the tab refresh
 * the market list every minute on their own. Nothing here waits or throws.
 */
import { warmScans } from './triad.js';
import { warmTriadMeta } from './triad-meta.js';
import { warmPmammScan } from './pmamm.js';

const EVERY_MS = 5 * 60_000;
let lastWarm = -Infinity;

export function warmPredictLists(now: number = Date.now()): void {
  if (now - lastWarm < EVERY_MS) return;
  lastWarm = now;
  warmScans();
  warmTriadMeta();
  warmPmammScan();
}
