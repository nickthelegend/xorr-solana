import { describe, expect, it } from 'vitest';
import { allowedMask, armedAt, directionOf, releaseAt, throwProgress } from './swipeIntent';

const W = 335;
const ALL = allowedMask(['right', 'left', 'up']);

describe('a card thrown on a swipe deck', () => {
  it('a nudge is not a throw', () => {
    expect(armedAt(40, -20, W, ALL)).toBe(0);
    expect(releaseAt(40, -20, 100, -50, W, ALL)).toBe(0);
  });

  it('the furthest axis decides, past a third of the card', () => {
    expect(directionOf(armedAt(120, -30, W, ALL))).toBe('right');
    expect(directionOf(armedAt(-120, -30, W, ALL))).toBe('left');
    expect(directionOf(armedAt(30, -140, W, ALL))).toBe('up');
  });

  it('down never acts, however far', () => {
    expect(armedAt(10, 400, W, ALL)).toBe(0);
    expect(releaseAt(10, 400, 0, 3000, W, ALL)).toBe(0);
  });

  it('a hard flick throws from a shorter distance, but only the way the card already went', () => {
    expect(directionOf(releaseAt(50, 0, 1400, 0, W, ALL))).toBe('right');
    expect(releaseAt(50, 0, -1400, 0, W, ALL)).toBe(0);
    expect(directionOf(releaseAt(0, -50, 0, -1400, W, ALL))).toBe('up');
    // Too slow to be a flick, too short to be a throw.
    expect(releaseAt(50, 0, 400, 0, W, ALL)).toBe(0);
  });

  it('a direction the deck does not accept settles back', () => {
    const noUp = allowedMask(['right', 'left']);
    expect(armedAt(0, -200, W, noUp)).toBe(0);
    expect(releaseAt(0, -200, 0, -2000, W, noUp)).toBe(0);
    expect(directionOf(armedAt(200, 0, W, noUp))).toBe('right');
  });

  it('progress runs 0 to 1 across the throw distance and stops there', () => {
    expect(throwProgress(0, 0, W)).toBe(0);
    expect(throwProgress(W * 0.16, 0, W)).toBeCloseTo(0.5, 5);
    expect(throwProgress(W, 0, W)).toBe(1);
    expect(throwProgress(0, 300, W)).toBe(0);
    expect(throwProgress(10, 10, 0)).toBe(0);
  });
});
