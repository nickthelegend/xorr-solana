/**
 * scrub.ts — the rules of dragging across a line chart (FEATURES.md #45), apart from the drawing.
 *
 * Which point a finger is on comes from `nearestIndex` in line.ts, the projection the line itself is drawn with. What
 * is here: when the phone ticks, what a drag remembers between moves, how the moment under the finger is written, and
 * which side of the hairline the label takes. Tested without a renderer or a haptic engine — the tick and the clock
 * are handed in.
 */

/**
 * The least time between two ticks.
 *
 * A tick belongs to a change of point, and a slow drag gets one for every point it crosses. A fast drag crosses a
 * dozen points in a fraction of a second, and a tick for each of those is a buzz — so after one tick the next waits
 * this long, and the points crossed in between still move the crosshair, silently.
 */
export const TICK_GAP_MS = 90;

/** The point the finger was last on, and when the phone last ticked. */
export interface TickState {
  index: number | null;
  at: number;
}

/** Nothing has ticked yet, so the first point a drag lands on always does. */
export const NO_TICK: TickState = Object.freeze({ index: null, at: Number.NEGATIVE_INFINITY });

/** Whether the phone ticks for the finger arriving on `index` at `now`, and what to remember for the next arrival. */
export function scrubTick(
  last: TickState,
  index: number,
  now: number,
  gapMs: number = TICK_GAP_MS,
): { tick: boolean; next: TickState } {
  if (index === last.index) return { tick: false, next: last };
  if (now - last.at < gapMs) return { tick: false, next: { index, at: last.at } };
  return { tick: true, next: { index, at: now } };
}

/**
 * A drag's memory from one move to the next: the point the finger is on, and when the phone last ticked.
 *
 * Made once per chart. `point` hears every move — a repeat is the caller's to ignore, and React state does — and
 * `tick` only when `scrubTick` says so. `end` forgets the drag, so the next one ticks on the first point it lands on.
 *
 * Outside the component on purpose. The gesture's callbacks are built during render, and a ref or a clock read inside
 * them is one React's compiler cannot tell apart from a read during render; here they are plainly neither.
 */
export function scrubber(
  on: {
    point: (index: number | null) => void;
    tick: (index: number, from: number | null, values: readonly number[]) => void;
  },
  clock: () => number = Date.now,
): { move: (index: number) => void; end: () => void; values: (next: readonly number[]) => void } {
  let last: TickState = NO_TICK;
  // The series being scrubbed, handed in whenever the chart draws a new one, for the tick to feel (`scrubFeel`).
  let series: readonly number[] = [];
  // The point the finger was on before this one, ticked or not: a level crossed between ticks still counts.
  let previous: number | null = null;
  return {
    move(index) {
      const { tick, next } = scrubTick(last, index, clock());
      last = next;
      if (tick) on.tick(index, previous, series);
      if (index !== previous) previous = index;
      on.point(index);
    },
    end() {
      last = NO_TICK;
      previous = null;
      on.point(null);
    },
    values(next) {
      series = next;
    },
  };
}

/**
 * What a tick feels like (2026-11-13): the chart's shape, in the hand.
 *
 *   `edge`  — the finger is on the highest or lowest price the chart shows: nothing further this way.
 *   `level` — between the last point and this one the price crossed a round level (`roundStep` of the range).
 *   `tick`  — any other new point.
 *
 * So a thumb dragged across a line feels where it peaks and where it crosses $80, without reading the axis.
 */
export type ScrubFeel = 'tick' | 'level' | 'edge';

export function scrubFeel(values: readonly number[], from: number | null, to: number): ScrubFeel {
  const v = values[to];
  if (v === undefined || !Number.isFinite(v)) return 'tick';
  let hi = -Infinity;
  let lo = Infinity;
  for (const x of values) {
    if (x > hi) hi = x;
    if (x < lo) lo = x;
  }
  if (hi > lo && (v === hi || v === lo)) return 'edge';
  const was = from === null ? undefined : values[from];
  if (was === undefined || !Number.isFinite(was)) return 'tick';
  const step = roundStep(lo, hi);
  return Number.isFinite(step) && Math.floor(was / step) !== Math.floor(v / step)
    ? 'level'
    : 'tick';
}

/**
 * A round price step for a range: about a quarter of it, rounded to 1, 2 or 5 of a power of ten, so a $2 range ticks
 * every 50¢ and a $6,000 range every $2,000. Infinity for a flat range, which has no level to cross.
 */
export function roundStep(lo: number, hi: number): number {
  const range = hi - lo;
  if (!(range > 0) || !Number.isFinite(range)) return Infinity;
  const raw = range / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * The moment under the finger, as precisely as the series was read.
 *
 * A day's line is read to the minute and a year's to the day. One pattern for all of them either loses the hour on a
 * day or prints a meaningless 12:00 AM on a point that stands for a month. The phone's own time zone; `timeZone` is
 * there for tests, so what they check does not depend on where they run.
 */
export function scrubTime(at: number, spanMs: number, timeZone?: string): string {
  const d = new Date(at);
  if (spanMs <= 2 * DAY_MS) {
    return d.toLocaleString('en-US', {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
  }
  if (spanMs <= 62 * DAY_MS) {
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  });
}

/**
 * Where the label goes: beside the hairline on the side with more room, and at the end of the box away from the dot,
 * so the point the finger is reading is never underneath its own readout.
 */
export function labelAnchor(
  x: number,
  y: number,
  box: { width: number; height: number },
  gap: number,
): { left?: number; right?: number; top?: number; bottom?: number } {
  const across = x <= box.width / 2 ? { left: x + gap } : { right: box.width - x + gap };
  const down = y > box.height / 2 ? { top: 0 } : { bottom: 0 };
  return { ...across, ...down };
}

/**
 * The same feel for candles: an edge where the candle holds the chart's highest high or lowest low, a level where the
 * close crossed a round price from the last candle's close, a tick otherwise.
 */
export function candleFeel(
  series: readonly { high: number; low: number; close: number }[],
  from: number | null,
  to: number,
): ScrubFeel {
  const c = series[to];
  if (!c) return 'tick';
  let hi = -Infinity;
  let lo = Infinity;
  for (const x of series) {
    if (x.high > hi) hi = x.high;
    if (x.low < lo) lo = x.low;
  }
  if (hi > lo && (c.high === hi || c.low === lo)) return 'edge';
  const was = from === null ? undefined : series[from];
  if (!was) return 'tick';
  const step = roundStep(lo, hi);
  return Number.isFinite(step) && Math.floor(was.close / step) !== Math.floor(c.close / step)
    ? 'level'
    : 'tick';
}

/**
 * A hold-and-drag across candles: remembers the candle the finger was last on, and for each new one hands back how it
 * feels. Made once per chart, outside the component for the reason `scrubber` is.
 */
export function candleScrubber(): {
  at: (
    index: number,
    series: readonly { high: number; low: number; close: number }[],
  ) => ScrubFeel | null;
  end: () => void;
  /** The candle the screen has chosen, so a tap on it again can clear it. */
  selected: (index: number | null) => void;
  isSelected: (index: number) => boolean;
} {
  let from: number | null = null;
  let chosen: number | null = null;
  return {
    at(index, series) {
      if (index === from) return null;
      const feel = candleFeel(series, from, index);
      from = index;
      return feel;
    },
    end() {
      from = null;
    },
    selected(index) {
      chosen = index;
    },
    isSelected(index) {
      return chosen === index;
    },
  };
}
