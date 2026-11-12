/** A crew's face: its initials on one of the app's agent gradients, picked from the name so it never changes. */
import React from 'react';
import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, colors } from '@/ui';

const PALETTE = Object.values(colors.agent);

export function crewGradient(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

export function CrewAvatar({
  name,
  size = 44,
  ring = false,
}: {
  name: string;
  size?: number;
  ring?: boolean;
}) {
  const g = crewGradient(name);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 3,
        overflow: 'hidden',
        borderWidth: ring ? 2 : 0,
        borderColor: colors.bg,
      }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <LinearGradient
        colors={[g.c1, g.c2]}
        start={{ x: 0.2, y: 0.1 }}
        end={{ x: 0.9, y: 1 }}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text
          style={{ fontSize: size * 0.38, lineHeight: size * 0.46 }}
          variant="cardTitle"
          color={colors.ink}
        >
          {initials}
        </Text>
      </LinearGradient>
    </View>
  );
}
