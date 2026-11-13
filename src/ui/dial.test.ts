import { describe, expect, it } from 'vitest';
import { angleOf, fingerAngle, indexAt, indexOfValue, isDetent, leverageSteps, turnBetween } from './dial';

describe('the leverage dial', () => {
  it('stops on every whole number to 10×, then on round figures, and always on the cap', () => {
    expect(leverageSteps(5)).toEqual([1, 2, 3, 4, 5]);
    expect(leverageSteps(10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(leverageSteps(25)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25]);
    expect(leverageSteps(100).slice(-4)).toEqual([50, 60, 75, 100]);
    expect(leverageSteps(37).slice(-3)).toEqual([25, 30, 37]);
    expect(leverageSteps(0)).toEqual([1]);
  });

  it('knocks harder on the figures people say, and on the cap', () => {
    expect([1, 2, 5, 10, 20, 50, 100].every((v) => isDetent(v, 100))).toBe(true);
    expect(isDetent(3, 100)).toBe(false);
    expect(isDetent(37, 37)).toBe(true);
  });

  it('maps the scale across 270 degrees and back', () => {
    expect(angleOf(0, 10)).toBe(-135);
    expect(angleOf(9, 10)).toBe(135);
    for (let i = 0; i < 14; i++) expect(indexAt(angleOf(i, 14), 14)).toBe(i);
    expect(indexAt(-400, 14)).toBe(0);
    expect(indexAt(400, 14)).toBe(13);
    expect(angleOf(0, 1)).toBe(-135);
    expect(indexAt(50, 1)).toBe(0);
  });

  it('a leverage between steps lands on the step under it, never above the cap', () => {
    const steps = leverageSteps(25);
    expect(steps[indexOfValue(11, steps)]).toBe(10);
    expect(steps[indexOfValue(25, steps)]).toBe(25);
    expect(steps[indexOfValue(400, steps)]).toBe(25);
  });

  it('reads a finger as an angle from straight up, clockwise', () => {
    expect(fingerAngle(50, 0, 50, 50)).toBeCloseTo(0, 6);
    expect(fingerAngle(100, 50, 50, 50)).toBeCloseTo(90, 6);
    expect(fingerAngle(0, 50, 50, 50)).toBeCloseTo(-90, 6);
  });

  it('takes the short way round when the finger crosses straight down', () => {
    expect(turnBetween(170, -170)).toBe(20);
    expect(turnBetween(-170, 170)).toBe(-20);
    expect(turnBetween(10, 40)).toBe(30);
  });
});
