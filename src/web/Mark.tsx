/**
 * The xorr mark for the desktop chrome: the four bars of the X meeting at a cross-shaped gap, with the mint point off the
 * lower-right arm, white on the brand night. The same tracing as `src/chat/XorrMark.tsx`, which draws it on the chat
 * room's pearl disc instead.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Polygon } from 'react-native-svg';
import { colors } from '@/ui';

const BARS = [
  '19.5,25.5 30.1,25.5 47.8,43.3 47.8,48 41.9,48',
  '69.8,25.5 80.4,25.5 57.8,48 51.9,48 51.9,43.3',
  '41.9,51.9 47.8,51.9 47.8,56.5 30.6,73.1 20.3,73.1',
  '51.9,51.9 57.8,51.9 78.5,73.1 68.4,73.1 51.9,56.5',
] as const;

export function WebMark({ size = 28 }: { size?: number }) {
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="xorr"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: colors.brandNight,
        borderWidth: 1,
        borderColor: colors.ghostBorder,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size * 0.82} height={size * 0.82} viewBox="14 18 72 62">
        <G>
          {BARS.map((points) => (
            <Polygon key={points} points={points} fill={colors.ink} />
          ))}
          <Circle cx={81.4} cy={68.3} r={3.9} fill={colors.brandMint} />
        </G>
      </Svg>
    </View>
  );
}
