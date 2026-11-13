/**
 * dial.ts — the leverage dial's scale, apart from the drawing (LeverageDial.tsx).
 *
 * The dial turns through `SWEEP` degrees, from 1× at the lower left to the venue's cap at the lower right, and stops
 * on steps of equal angle. The steps are not every whole number: from 1× to 10× they are, because that is where most
 * orders are sized and one turn should be one notch; past 10× they thin to the round figures people actually pick, so
 * a 100× cap does not crowd 99 notches into one turn. The cap itself is always a step, so the dial can reach it.
 *
 * The heavier detents are the figures a trader says out loud (2×, 5×, 10×, 20×, 50×, 100×): the phone knocks harder
 * there, so a thumb can find 5× without looking.
 *
 * Worklets: the angle maths runs inside the gesture on the UI thread, and in tests as plain functions.
 */

/** Degrees from the lowest step to the highest. */
export const SWEEP = 270;
const HALF = SWEEP / 2;

const BEYOND_TEN = [12, 15, 20, 25, 30, 40, 50, 60, 75, 100];
const DETENTS = [1, 2, 5, 10, 20, 50, 100];

/** The leverages the dial stops on, for a venue capped at `max` (at least 1). */
export function leverageSteps(max: number): number[] {
  const cap = Math.max(1, Math.floor(max));
  const out: number[] = [];
  for (let v = 1; v <= Math.min(10, cap); v++) out.push(v);
  for (const v of BEYOND_TEN) if (v < cap && v > 10) out.push(v);
  if (out[out.length - 1] !== cap) out.push(cap);
  return out;
}

/** Whether `value` is one of the figures the dial knocks harder on. */
export function isDetent(value: number, max: number): boolean {
  return DETENTS.includes(value) || value === Math.floor(max);
}

/** The angle of step `index` of `count`, in degrees from straight up: −135 at the first, +135 at the last. */
export function angleOf(index: number, count: number): number {
  'worklet';
  if (count <= 1) return -HALF;
  return -HALF + (index / (count - 1)) * SWEEP;
}

/** The step nearest `angle`, held to the scale. */
export function indexAt(angle: number, count: number): number {
  'worklet';
  if (count <= 1) return 0;
  const a = Math.min(HALF, Math.max(-HALF, angle));
  return Math.round(((a + HALF) / SWEEP) * (count - 1));
}

/** The step for a leverage the dial does not stop on: the nearest step at or under it, so a cap is never exceeded. */
export function indexOfValue(value: number, steps: readonly number[]): number {
  let best = 0;
  for (let i = 0; i < steps.length; i++) if (steps[i]! <= value) best = i;
  return best;
}

/**
 * Where a finger at (`x`, `y`) points from the centre (`cx`, `cy`), in degrees from straight up, clockwise positive.
 */
export function fingerAngle(x: number, y: number, cx: number, cy: number): number {
  'worklet';
  return (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
}

/** The change from `from` to `to`, taken the short way round, so crossing straight down does not jump a whole turn. */
export function turnBetween(from: number, to: number): number {
  'worklet';
  let d = to - from;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}
