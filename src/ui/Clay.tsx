/**
 * Clay.tsx — the soft 3D object art for empty and result states (2026-11-18).
 *
 * Generic objects only (a bell asleep, a gift, a pile of coins, a trophy), from the same owner's object set, sized to
 * 384px webp in `assets/art/clay`. They are never a brand mark: XORR's X stays the app's face everywhere else. An
 * empty state picks its object from the icon it already names, so a screen does not have to choose art.
 */
import React from 'react';
import { Image } from 'expo-image';
import type { StyleProp, ImageStyle } from 'react-native';
import type { IconName } from '@/design/Icon';

const ART = {
  bell: require('../../assets/art/clay/bell-sleep.webp'),
  bubbles: require('../../assets/art/clay/bubbles.webp'),
  chats: require('../../assets/art/clay/chats.webp'),
  clock: require('../../assets/art/clay/clock.webp'),
  coins: require('../../assets/art/clay/coins.webp'),
  gift: require('../../assets/art/clay/gift.webp'),
  jar: require('../../assets/art/clay/jar.webp'),
  search: require('../../assets/art/clay/search.webp'),
  shield: require('../../assets/art/clay/shield.webp'),
  target: require('../../assets/art/clay/target.webp'),
  trophy: require('../../assets/art/clay/trophy.webp'),
} as const;

export type ClayName = keyof typeof ART;

/** The object an empty state shows for the icon it names; an icon with no object keeps its emblem. */
export const CLAY_FOR_ICON: Partial<Record<IconName, ClayName>> = {
  bell: 'bell',
  users: 'bubbles',
  chat: 'chats',
  receipt: 'coins',
  gift: 'gift',
  star: 'search',
  key: 'shield',
  shield: 'shield',
  target: 'target',
  history: 'clock',
  pie: 'jar',
};

export function Clay({ name, size = 96, style }: { name: ClayName; size?: number; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={ART[name]}
      style={[{ width: size, height: size }, style]}
      contentFit="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
