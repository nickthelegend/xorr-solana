import { describe, expect, it } from 'vitest';
import { canAddReaction, dayLabel, nameTone, placements, toggled, type ThreadMessage } from './model';

const at = Date.UTC(2026, 10, 21, 10, 0);
const msg = (id: number, who: string, minutes: number, kind: ThreadMessage['kind'] = 'text'): ThreadMessage => ({
  id,
  kind,
  text: 'gm',
  at: at + minutes * 60_000,
  mine: who === 'me',
  author: { key: who, name: who },
  reactions: [],
});

describe('placements', () => {
  it('groups one author’s messages into a run with the tail on the first and the avatar on the last', () => {
    const p = placements([msg(1, 'a', 0), msg(2, 'a', 1), msg(3, 'a', 2, 'sticker'), msg(4, 'b', 3)]);
    expect(p.map((x) => [x.firstOfRun, x.lastOfRun])).toEqual([
      [true, false],
      [false, false],
      [false, true],
      [true, true],
    ]);
    expect(p[0]!.newDay).toBe(true);
    expect(p[1]!.newDay).toBe(false);
  });

  it('breaks a run on a five-minute gap, and a call or a system line always stands alone', () => {
    const p = placements([msg(1, 'a', 0), msg(2, 'a', 6), msg(3, 'a', 7, 'call'), msg(4, 'a', 8)]);
    expect(p.map((x) => x.firstOfRun)).toEqual([true, true, true, true]);
    expect(p.map((x) => x.lastOfRun)).toEqual([true, true, true, true]);
  });

  it('starts a new day with its own separator', () => {
    const p = placements([msg(1, 'a', 0), msg(2, 'a', 24 * 60)]);
    expect(p[1]).toMatchObject({ newDay: true, firstOfRun: true });
  });
});

describe('reactions', () => {
  it('adds, counts and takes back a reaction the way the server will', () => {
    let list = toggled([], '🔥', true);
    expect(list).toEqual([{ emoji: '🔥', count: 1, mine: true }]);
    list = toggled([{ emoji: '🔥', count: 2, mine: false }], '🔥', true);
    expect(list).toEqual([{ emoji: '🔥', count: 3, mine: true }]);
    expect(toggled(list, '🔥', false)).toEqual([{ emoji: '🔥', count: 2, mine: false }]);
    expect(toggled([{ emoji: '🔥', count: 1, mine: true }], '🔥', false)).toEqual([]);
    // Taking back one that is not mine changes nothing.
    expect(toggled([{ emoji: '🔥', count: 1, mine: false }], '🔥', false)).toEqual([{ emoji: '🔥', count: 1, mine: false }]);
  });

  it('allows three different reactions per person per message', () => {
    const mine = (emoji: string) => ({ emoji, count: 1, mine: true });
    expect(canAddReaction([mine('🔥'), mine('🚀')])).toBe(true);
    expect(canAddReaction([mine('🔥'), mine('🚀'), mine('💎')])).toBe(false);
  });
});

describe('labels', () => {
  it('names today and yesterday, and dates anything older', () => {
    const now = Date.UTC(2026, 10, 21, 15, 0);
    expect(dayLabel(now - 60_000, now)).toBe('Today');
    expect(dayLabel(now - 24 * 3600_000, now)).toBe('Yesterday');
    expect(dayLabel(now - 4 * 24 * 3600_000, now)).toMatch(/Nov 17/);
  });

  it('gives one person the same name colour every time', () => {
    const tones = ['a', 'b', 'c'] as const;
    expect(nameTone('7xKX9fQa', tones)).toBe(nameTone('7xKX9fQa', tones));
  });
});
