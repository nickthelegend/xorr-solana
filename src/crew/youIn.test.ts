import { describe, expect, it } from 'vitest';
import { youIn } from './youIn';

describe('youIn', () => {
  const me = '5qqnbMt6WPytwsx6P5ryY9ZcBZyHDDge1WYayYrJopwe';
  it('says You for a system line about the reader', () => {
    expect(youIn('5qqn…opwe joined', me)).toBe('You joined');
  });
  it('leaves lines about others, and lines with no reader, as written', () => {
    expect(youIn('3Hyk…nW1N joined', me)).toBe('3Hyk…nW1N joined');
    expect(youIn('5qqn…opwe joined', null)).toBe('5qqn…opwe joined');
  });
});
