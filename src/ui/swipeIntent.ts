/**
 * swipeIntent.ts — what a drag on a card means, apart from the drawing (SwipeDeck.tsx).
 *
 * A card is thrown one of three ways: right (act on it), left (skip it) or up (keep it for later). Down means nothing,
 * so a thumb that only wanted to scroll cannot act. The direction is the axis the card travelled furthest on, and it
 * counts only past a distance that a nudge never reaches — or past a shorter one when the finger was flicked hard in
 * that direction, the way people throw cards they have decided on.
 *
 * Worklets: these run on the UI thread inside the gesture, and in tests as plain functions.
 */

export type SwipeDirection = 'right' | 'left' | 'up';

/** How far, as a share of the card's width, a card travels before letting go throws it. */
export const THROW_SHARE = 0.32;
/** A flick this fast (points per second) throws the card from a shorter distance. */
export const FLICK_VELOCITY = 900;
/** The shorter distance a flick needs, as a share of the card's width. */
export const FLICK_SHARE = 0.12;

/** Encoded for a shared value: 0 is none. */
export const DIRECTION_CODE = { right: 1, left: 2, up: 3 } as const;

export function directionOf(code: number): SwipeDirection | null {
  'worklet';
  return code === 1 ? 'right' : code === 2 ? 'left' : code === 3 ? 'up' : null;
}

/**
 * The direction a card at (`dx`, `dy`) points, as a code (0 none, 1 right, 2 left, 3 up), while it is still held: the
 * label that lights up and the tick the phone gives as it crosses the line.
 */
export function armedAt(dx: number, dy: number, width: number, allowed: number): number {
  'worklet';
  const reach = width * THROW_SHARE;
  const ax = Math.abs(dx);
  const up = -dy;
  let code = 0;
  if (ax >= up && ax >= reach) code = dx > 0 ? 1 : 2;
  else if (up > ax && up >= reach) code = 3;
  // `allowed` is a bit mask: 1 right, 2 left, 4 up.
  return code !== 0 && (allowed & (1 << (code - 1))) !== 0 ? code : 0;
}

/** What letting go at (`dx`, `dy`) with velocity (`vx`, `vy`) does: the same codes, or 0 to settle back. */
export function releaseAt(dx: number, dy: number, vx: number, vy: number, width: number, allowed: number): number {
  'worklet';
  const held = armedAt(dx, dy, width, allowed);
  if (held !== 0) return held;
  const flick = width * FLICK_SHARE;
  let code = 0;
  if (Math.abs(vx) >= FLICK_VELOCITY && Math.abs(dx) >= flick && Math.abs(vx) > -vy) code = vx > 0 && dx > 0 ? 1 : vx < 0 && dx < 0 ? 2 : 0;
  else if (-vy >= FLICK_VELOCITY && -dy >= flick) code = 3;
  return code !== 0 && (allowed & (1 << (code - 1))) !== 0 ? code : 0;
}

/** How far through its throw a card at (`dx`, `dy`) is, 0 to 1: the card underneath rises as this one leaves. */
export function throwProgress(dx: number, dy: number, width: number): number {
  'worklet';
  const reach = width * THROW_SHARE;
  if (reach <= 0) return 0;
  return Math.min(1, Math.max(Math.abs(dx), Math.max(0, -dy)) / reach);
}

/** The mask for `armedAt` and `releaseAt` from the directions a deck accepts. */
export function allowedMask(directions: readonly SwipeDirection[]): number {
  return directions.reduce((m, d) => m | (1 << (DIRECTION_CODE[d] - 1)), 0);
}
