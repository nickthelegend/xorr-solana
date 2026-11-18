import { describe, expect, it } from 'vitest';
import { DmInput, canMessage } from './social.js';

describe('DmInput', () => {
  it('trims a message and keeps it', () => {
    expect(DmInput.parse({ body: '  gm, in on SOL?  ' })).toEqual({ body: 'gm, in on SOL?' });
  });

  it('refuses an empty message and one over 1,000 characters', () => {
    expect(() => DmInput.parse({ body: '   ' })).toThrow(/needs some words/);
    expect(() => DmInput.parse({ body: 'x'.repeat(1001) })).toThrow(/1,000 characters/);
    expect(DmInput.parse({ body: 'x'.repeat(1000) }).body).toHaveLength(1000);
  });
});

describe('canMessage', () => {
  it('needs an accepted follow, either way round', () => {
    expect(canMessage('none', 'none')).toBe(false);
    expect(canMessage('pending', 'pending')).toBe(false);
    expect(canMessage('accepted', 'none')).toBe(true);
    expect(canMessage('none', 'accepted')).toBe(true);
  });
});
