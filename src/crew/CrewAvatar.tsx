/**
 * A crew's face (2026-11-19, after Clashy's crew crests): one of eight glass crests made with ChatGPT in XORR's
 * frosted-lavender-and-chrome style (a heater shield with a chrome emblem), picked from the crew's name so it never
 * changes. The monogram crest (`CrewCrest`, src/ui/Identity.tsx) stays for anywhere a crest must carry the letters.
 */
import React from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { colors, identityGradient, identityHash } from '@/ui';

const CRESTS: readonly ImageSourcePropType[] = [
  require('../../assets/art/crests/star.png'),
  require('../../assets/art/crests/flame.png'),
  require('../../assets/art/crests/bolt.png'),
  require('../../assets/art/crests/crown.png'),
  require('../../assets/art/crests/wave.png'),
  require('../../assets/art/crests/moon.png'),
  require('../../assets/art/crests/leaf.png'),
  require('../../assets/art/crests/diamond.png'),
];

/** The crest a crew wears: the same name always gets the same one. */
export function crewCrestIndex(name: string): number {
  return identityHash(name.trim().toLowerCase()) % CRESTS.length;
}

export function crewGradient(name: string) {
  return identityGradient(name);
}

export function CrewAvatar({ name, size = 44, ring = false }: { name: string; size?: number; ring?: boolean }) {
  const crest = CRESTS[crewCrestIndex(name)]!;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        ...(ring ? { borderRadius: size / 2, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.bg } : null),
      }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Image source={crest} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}
