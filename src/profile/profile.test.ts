import { describe, expect, it } from 'vitest';
import { dayStreak } from './streak';
import { cleanHandle, handleProblem } from './handle';

const NOW = Date.parse('2026-11-19T10:00:00Z');
const at = (iso: string) => Date.parse(iso);

describe('dayStreak', () => {
  it('counts consecutive days ending today', () => {
    expect(dayStreak(['2026-11-19T01:00:00Z', '2026-11-18T23:00:00Z', '2026-11-17T12:00:00Z'], NOW)).toBe(3);
  });

  it('still counts a streak whose last day was yesterday', () => {
    expect(dayStreak([at('2026-11-18T09:00:00Z'), at('2026-11-17T09:00:00Z')], NOW)).toBe(2);
  });

  it('is zero after a missed day, and for no activity', () => {
    expect(dayStreak(['2026-11-16T09:00:00Z'], NOW)).toBe(0);
    expect(dayStreak([], NOW)).toBe(0);
  });

  it('counts a day once however much happened on it, and ignores bad dates', () => {
    expect(dayStreak(['2026-11-19T01:00:00Z', '2026-11-19T02:00:00Z', 'not a date'], NOW)).toBe(1);
  });

  it('stops at the first gap', () => {
    expect(dayStreak(['2026-11-19T01:00:00Z', '2026-11-18T01:00:00Z', '2026-11-16T01:00:00Z'], NOW)).toBe(2);
  });
});

describe('handles', () => {
  it('cleans what people type', () => {
    expect(cleanHandle(' @Nova_7 ')).toBe('nova_7');
  });
  it('says why a handle would be refused', () => {
    expect(handleProblem('ab')).toMatch(/3 to 20/);
    expect(handleProblem('has space')).toMatch(/3 to 20/);
    expect(handleProblem('nova_7')).toBeNull();
    expect(handleProblem('')).toBeNull();
  });
});
