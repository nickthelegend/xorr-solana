/**
 * The scrub's rules apart from its drawing (FEATURES.md #45): a tick per new point but never a buzz, the moment under
 * the finger written as precisely as the series was read, and a label that stays clear of the point it reads.
 */
import { describe, expect, it } from 'vitest';
import {
  NO_TICK,
  TICK_GAP_MS,
  candleFeel,
  candleScrubber,
  labelAnchor,
  roundStep,
  scrubFeel,
  scrubTick,
  scrubTime,
  scrubber,
  type TickState,
} from './scrub';

/** Runs a drag through the tick rule and returns the points that ticked. */
function ticksFor(moves: readonly (readonly [index: number, at: number])[]): number[] {
  let state: TickState = NO_TICK;
  const ticked: number[] = [];
  for (const [index, at] of moves) {
    const { tick, next } = scrubTick(state, index, at);
    if (tick) ticked.push(index);
    state = next;
  }
  return ticked;
}

describe('the scrub’s tick', () => {
  it('ticks for the first point a drag lands on', () => {
    expect(ticksFor([[3, 1_000]])).toEqual([3]);
  });

  it('stays quiet while the finger stays on one point', () => {
    expect(
      ticksFor([
        [3, 1_000],
        [3, 1_200],
        [3, 1_400],
      ]),
    ).toEqual([3]);
  });

  it('ticks for every point on a slow drag', () => {
    expect(
      ticksFor([
        [0, 0],
        [1, 200],
        [2, 400],
      ]),
    ).toEqual([0, 1, 2]);
  });

  it('does not buzz through a fast drag, and ticks again once the gap has passed', () => {
    expect(TICK_GAP_MS).toBeGreaterThan(0);
    expect(
      ticksFor([
        [0, 0],
        [1, 20],
        [2, 40],
        [3, 60],
        [4, TICK_GAP_MS + 5],
        [5, TICK_GAP_MS + 20],
      ]),
    ).toEqual([0, 4]);
  });
});

describe('a drag, move by move', () => {
  it('reports every point, ticks by the rule, and forgets the drag when the finger lifts', () => {
    let now = 0;
    let ticks = 0;
    const points: (number | null)[] = [];
    const drag = scrubber(
      {
        point: (index) => {
          points.push(index);
        },
        tick: () => {
          ticks += 1;
        },
      },
      () => now,
    );
    drag.move(2);
    now = 10;
    drag.move(3); // a new point, but inside the gap: it moves the crosshair and does not tick
    now = 20;
    drag.move(3);
    drag.end();
    now = 30;
    drag.move(3); // a new drag ticks on its first point, however soon after the last
    expect(points).toEqual([2, 3, 3, null, 3]);
    expect(ticks).toBe(2);
  });
});

describe('the moment under the finger', () => {
  const DAY = 24 * 60 * 60_000;
  // Monday 14 September 2026, 14:30 UTC.
  const at = Date.UTC(2026, 8, 14, 14, 30);

  it('reads a day to the minute, with its weekday', () => {
    expect(scrubTime(at, DAY, 'UTC')).toMatch(/^Mon 2:30\sPM$/u);
  });

  it('reads a week or a month to the minute, with its date', () => {
    expect(scrubTime(at, 7 * DAY, 'UTC')).toMatch(/^Sep 14, 2:30\sPM$/u);
    expect(scrubTime(at, 30 * DAY, 'UTC')).toMatch(/^Sep 14, 2:30\sPM$/u);
  });

  it('reads a year to the day, where an hour would mean nothing', () => {
    expect(scrubTime(at, 365 * DAY, 'UTC')).toBe('Sep 14, 2026');
  });
});

describe('where the label sits', () => {
  const box = { width: 200, height: 100 };

  it('beside the hairline on the roomier side, at the end of the box away from the dot', () => {
    expect(labelAnchor(20, 80, box, 8)).toEqual({ left: 28, top: 0 });
    expect(labelAnchor(150, 10, box, 8)).toEqual({ right: 58, bottom: 0 });
  });
});

describe('what a scrub tick feels like', () => {
  const line = [80.2, 80.6, 79.4, 80.9, 81.3, 80.1];

  it('knocks hardest on the highest and lowest prices shown', () => {
    expect(scrubFeel(line, 3, 4)).toBe('edge');
    expect(scrubFeel(line, 1, 2)).toBe('edge');
  });

  it('marks a round level crossed between two points, and nothing in between', () => {
    expect(roundStep(79.4, 81.3)).toBe(0.5);
    // 80.6 → 80.9 crosses nothing; 80.2 → 80.6 crosses 80.5.
    expect(scrubFeel([80.6, 80.9, 79, 82], 0, 1)).toBe('tick');
    expect(scrubFeel(line, 0, 1)).toBe('level');
    expect(scrubFeel(line, null, 1)).toBe('tick');
  });

  it('a flat line has no level and no edge', () => {
    expect(roundStep(5, 5)).toBe(Infinity);
    expect(scrubFeel([5, 5, 5], 0, 1)).toBe('tick');
  });

  it('rounds the step to 1, 2 or 5 of a power of ten', () => {
    expect(roundStep(0, 6000)).toBe(2000);
    expect(roundStep(0, 2)).toBe(0.5);
    expect(roundStep(0, 10)).toBe(2);
  });

  it('the drag hands each tick the point it came from', () => {
    const seen: [number, number | null][] = [];
    let t = 0;
    const drag = scrubber(
      { point: () => undefined, tick: (i, from) => seen.push([i, from]) },
      () => (t += 200),
    );
    drag.move(0);
    drag.move(1);
    drag.move(1);
    drag.move(3);
    expect(seen).toEqual([
      [0, null],
      [1, 0],
      [3, 1],
    ]);
  });
});

describe('what a candle scrub feels like', () => {
  const c = (low: number, high: number, close: number) => ({ open: close, high, low, close });
  const series = [c(79, 80.5, 80.2), c(80, 81.4, 80.6), c(79.8, 80.9, 80.4), c(78.9, 80.2, 79.1)];

  it('the candle with the highest high or the lowest low is the edge', () => {
    expect(candleFeel(series, 0, 1)).toBe('edge');
    expect(candleFeel(series, 2, 3)).toBe('edge');
  });

  it('a close crossing a round level is a level; otherwise a tick', () => {
    // The first candle sets the range, 79–81, which steps every 0.5: 80.6 → 80.4 crosses 80.5; 80.2 → 80.4 does not.
    const frame = c(79, 81, 80);
    expect(candleFeel([frame, c(79.5, 80.8, 80.6), c(79.6, 80.7, 80.4)], 1, 2)).toBe('level');
    expect(candleFeel([frame, c(79.5, 80.8, 80.2), c(79.6, 80.7, 80.4)], 1, 2)).toBe('tick');
    expect(candleFeel(series, null, 2)).toBe('tick');
  });
});

describe('a hold-and-drag across candles', () => {
  const c = (low: number, high: number, close: number) => ({ open: close, high, low, close });
  const series = [c(79, 81, 80), c(79.5, 80.8, 80.2), c(79.6, 80.7, 80.6)];

  it('feels each new candle once', () => {
    const s = candleScrubber();
    expect(s.at(1, series)).toBe('tick');
    expect(s.at(1, series)).toBeNull();
    expect(s.at(2, series)).toBe('level');
  });

  it('remembers the chosen candle, so a second tap on it clears it', () => {
    const s = candleScrubber();
    s.selected(2);
    expect(s.isSelected(2)).toBe(true);
    expect(s.isSelected(1)).toBe(false);
    s.selected(null);
    expect(s.isSelected(2)).toBe(false);
  });
});
