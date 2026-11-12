import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_LENGTH, displayCode, newCode, normalizeCode, toCsv } from './codes.js';
import { betaGateOn, invitesPerMember } from './store.js';

describe('invite codes', () => {
  it('are ten characters from an alphabet with nothing that reads as something else', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(CODE_ALPHABET).toHaveLength(31);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = newCode();
      expect(c).toMatch(new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`));
      seen.add(c);
    }
    expect(seen.size).toBe(500);
  });

  it('read back however they were typed, and refuse what cannot be one', () => {
    expect(normalizeCode('abcde-fghjk')).toBe('ABCDEFGHJK');
    expect(normalizeCode(' ABCDE FGHJK\n')).toBe('ABCDEFGHJK');
    expect(normalizeCode('ABCDE-FGHJ')).toBeNull();
    expect(normalizeCode('ABCDE-FGHJ0')).toBeNull(); // a zero is not guessed into an O
    expect(normalizeCode('')).toBeNull();
  });

  it('are shown in halves', () => {
    expect(displayCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });
});

describe('the CSV', () => {
  it('quotes what has to be quoted and writes dates as ISO', () => {
    const at = new Date('2026-12-01T00:00:00Z');
    expect(toCsv(['a', 'b', 'c'], [['x,y', 'say "hi"', at], [null, 1, undefined]])).toBe(
      'a,b,c\n"x,y","say ""hi""",2026-12-01T00:00:00.000Z\n,1,\n',
    );
  });
});

describe('configuration', () => {
  it('keeps the gate off unless XORR_BETA_GATE is exactly 1', () => {
    expect(betaGateOn({})).toBe(false);
    expect(betaGateOn({ XORR_BETA_GATE: 'true' })).toBe(false);
    expect(betaGateOn({ XORR_BETA_GATE: '1' })).toBe(true);
  });

  it('gives three invites per member unless told otherwise, and ignores nonsense', () => {
    expect(invitesPerMember({})).toBe(3);
    expect(invitesPerMember({ XORR_BETA_INVITES_PER_MEMBER: '5' })).toBe(5);
    expect(invitesPerMember({ XORR_BETA_INVITES_PER_MEMBER: '-1' })).toBe(3);
    expect(invitesPerMember({ XORR_BETA_INVITES_PER_MEMBER: 'lots' })).toBe(3);
  });
});
