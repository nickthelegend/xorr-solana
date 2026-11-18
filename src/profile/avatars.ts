/**
 * The mascot avatars a person picks in onboarding and on their profile (2026-11-19): ChatGPT portraits of the XORR agent
 * in the app's style, one per key the server accepts (`server/src/routes/profiles.ts` AVATAR_KEYS). A profile without
 * one keeps the wallet's identity mark.
 */
import type { ImageSourcePropType } from 'react-native';

export const AVATAR_KEYS = ['classic', 'cap', 'shades', 'headphones', 'crown', 'beanie', 'visor', 'scarf'] as const;
export type AvatarKey = (typeof AVATAR_KEYS)[number];

export const AVATARS: Record<AvatarKey, ImageSourcePropType> = {
  classic: require('../../assets/art/avatars/classic.png'),
  cap: require('../../assets/art/avatars/cap.png'),
  shades: require('../../assets/art/avatars/shades.png'),
  headphones: require('../../assets/art/avatars/headphones.png'),
  crown: require('../../assets/art/avatars/crown.png'),
  beanie: require('../../assets/art/avatars/beanie.png'),
  visor: require('../../assets/art/avatars/visor.png'),
  scarf: require('../../assets/art/avatars/scarf.png'),
};

/** The art for a stored key, or null for a profile with none (or a key this build does not know). */
export function avatarFor(key: string | null | undefined): ImageSourcePropType | null {
  return key && key in AVATARS ? AVATARS[key as AvatarKey] : null;
}
