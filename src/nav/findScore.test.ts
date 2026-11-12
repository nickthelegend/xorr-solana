import { describe, expect, it } from 'vitest';
import { findScore } from './findScore';

describe('find ranking', () => {
  it('ranks a prefix over a word start over a substring, and misses what is not there', () => {
    expect(findScore('NVDAx NVIDIA Corporation', 'nvd')).toBe(3);
    expect(findScore('Tesla Inc. TSLAx', 'tsla')).toBe(2);
    expect(findScore('SOL-PERP', 'perp')).toBe(2);
    expect(findScore('Alphabet', 'pha')).toBe(1);
    expect(findScore('Alphabet', 'zzz')).toBe(0);
  });
  it('matches everything when nothing is typed', () => {
    expect(findScore('anything', '  ')).toBe(1);
  });
});
