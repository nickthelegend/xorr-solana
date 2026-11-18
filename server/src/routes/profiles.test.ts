import { describe, expect, it } from 'vitest';
import { ProfileInput } from './profiles.js';

describe('ProfileInput', () => {
  it('lowercases a handle and drops a leading @', () => {
    expect(ProfileInput.parse({ handle: '@Nova_77' })).toEqual({ handle: 'nova_77' });
  });

  it('refuses a handle that is too short, too long or has other characters', () => {
    for (const handle of ['ab', 'a'.repeat(21), 'no spaces', 'dash-ed', 'émoji'])
      expect(() => ProfileInput.parse({ handle }), handle).toThrow(/3 to 20 letters/);
  });

  it('treats an empty field as clearing it, and a missing one as leaving it', () => {
    expect(ProfileInput.parse({ displayName: '  ', bio: '' })).toEqual({ displayName: null, bio: null });
    expect(ProfileInput.parse({})).toEqual({});
  });

  it('caps the name at 40 and the bio at 160 characters', () => {
    expect(() => ProfileInput.parse({ displayName: 'x'.repeat(41) })).toThrow(/40 characters/);
    expect(() => ProfileInput.parse({ bio: 'x'.repeat(161) })).toThrow(/160 characters/);
    expect(ProfileInput.parse({ displayName: ' Nova ', bio: 'Perps, small size.' })).toEqual({
      displayName: 'Nova',
      bio: 'Perps, small size.',
    });
  });

  it('refuses fields it does not know', () => {
    expect(() => ProfileInput.parse({ handle: 'nova', wallet: 'x' })).toThrow();
  });

  it('takes one of the mascot avatars, and only those', () => {
    expect(ProfileInput.parse({ avatar: 'shades' }).avatar).toBe('shades');
    expect(ProfileInput.parse({ avatar: '' }).avatar).toBeNull();
    expect(() => ProfileInput.parse({ avatar: 'https://example.com/me.png' })).toThrow();
  });
});
