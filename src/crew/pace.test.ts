import { describe, expect, it } from 'vitest';
import { MIN_TURN_MS, RETRY_MS, turnPause } from './pace';

describe('turnPause', () => {
  it('reads again at once when a fast answer brought messages', () => {
    expect(turnPause(3, 40)).toBe(0);
  });
  it('waits after a fast empty answer, so a server that does not hold cannot make it spin', () => {
    expect(turnPause(0, 40)).toBe(MIN_TURN_MS);
  });
  it('reads again at once after a held read that timed out empty', () => {
    expect(turnPause(0, 25_000)).toBe(0);
  });
  it('backs off after a failed read', () => {
    expect(turnPause(null, 10)).toBe(RETRY_MS);
  });
});
