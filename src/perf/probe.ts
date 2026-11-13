/**
 * Development-only measurements for docs/v2/PERF.md: the first painted Home, JS-thread frame rate while a list or a
 * chart moves, and how often the measured components render. Every export is a no-op outside `__DEV__`, so a release
 * build carries none of it at runtime.
 *
 * The numbers go to the Metro log as one `[perf]` JSON line each, so a run can be read back from the terminal and the
 * same scenario repeated before and after a change.
 */
const DEV = typeof __DEV__ !== 'undefined' && __DEV__;
const counts: Record<string, number> = {};
let painted = false;

function log(event: string, data: Record<string, unknown>): void {
  console.log(`[perf] ${JSON.stringify({ event, at: Date.now(), ...data })}`);
}

/** Counts this component's renders under `name`. Called in the render body, so every render that ran is counted. */
export function useRenderCount(name: string): void {
  if (!DEV) return;
  counts[name] = (counts[name] ?? 0) + 1;
}

/** The render counts so far, then zeroed so the next scenario starts clean. */
export function reportRenders(label: string): void {
  if (!DEV) return;
  log('renders', { label, counts: { ...counts } });
  for (const k of Object.keys(counts)) delete counts[k];
}

/** Home's first layout with its balance row: the cold-start end point. Logged once per JS runtime. */
export function markHomePaint(): void {
  if (!DEV || painted) return;
  painted = true;
  const t0 = (globalThis as { __XORR_T0?: number }).__XORR_T0;
  log('home-paint', { sinceJsStartMs: t0 ? Date.now() - t0 : null });
  // What Home rendered on its way to settling, read once its first reads have had time to land.
  setTimeout(() => reportRenders('home-cold-10s'), 10_000);
}

type Probe = { label: string; frames: number; long: number; worst: number; started: number; last: number; raf: number };
let probe: Probe | null = null;

/**
 * Counts JS-thread frames until `stopFrames`. A frame that took over 32 ms is a dropped one at 60 Hz; `worst` is the
 * longest gap. The JS thread, not the UI thread: a Reanimated animation keeps running while this one stalls.
 */
export function startFrames(label: string): void {
  if (!DEV || probe) return;
  const now = Date.now();
  const p: Probe = { label, frames: 0, long: 0, worst: 0, started: now, last: now, raf: 0 };
  const step = () => {
    const t = Date.now();
    const gap = t - p.last;
    p.frames += 1;
    if (gap > 32) p.long += 1;
    if (gap > p.worst) p.worst = gap;
    p.last = t;
    p.raf = requestAnimationFrame(step);
  };
  p.raf = requestAnimationFrame(step);
  probe = p;
}

export function stopFrames(): void {
  if (!DEV || !probe) return;
  const p = probe;
  probe = null;
  cancelAnimationFrame(p.raf);
  const ms = Date.now() - p.started;
  if (ms < 200) return;
  log('fps', {
    label: p.label,
    ms,
    fps: Math.round((p.frames * 1000) / ms),
    longFrames: p.long,
    worstMs: p.worst,
  });
  reportRenders(p.label);
}

/** Scroll handlers that probe the frames of one drag and its momentum. Spread onto a ScrollView or FlashList. */
export function scrollProbe(label: string) {
  if (!DEV) return {};
  return {
    onScrollBeginDrag: () => startFrames(label),
    // A drag let go without a fling has no momentum to end, so the probe stops itself a beat after the finger lifts.
    onScrollEndDrag: () => setTimeout(stopFrames, 900),
    onMomentumScrollEnd: () => stopFrames(),
  };
}
