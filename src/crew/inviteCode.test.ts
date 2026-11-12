import { describe, expect, it } from 'vitest';
import { codeFrom } from './inviteCode';

describe('codeFrom', () => {
  it('keeps a typed code, lower case, at most ten characters', () => {
    expect(codeFrom('ABCD 1234-56xyz')).toBe('abcd123456');
  });
  it('takes the code from the end of a pasted share message, even after a ten-letter crew name', () => {
    expect(codeFrom('Join Degenerate on XORR: open Crews, tap Have an invite code, and enter k3x9q2m7p1')).toBe('k3x9q2m7p1');
  });
});
