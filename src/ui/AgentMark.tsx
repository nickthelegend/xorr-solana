/**
 * AgentMark — the XORR agent's face: the X of the wordmark on night glass, inside a cobalt-to-lavender ring with the
 * mint point of the X lit. Drawn in SVG so it is crisp at 24pt in a list and at 120pt on an empty state.
 *
 * `live` adds the soft outer glow, used while the agent is running; a paused agent's mark sits flat.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { alpha, colors } from './tokens';

const BARS = [
  '19.5,25.5 30.1,25.5 47.8,43.3 47.8,48 41.9,48',
  '69.8,25.5 80.4,25.5 57.8,48 51.9,48 51.9,43.3',
  '41.9,51.9 47.8,51.9 47.8,56.5 30.6,73.1 20.3,73.1',
  '51.9,51.9 57.8,51.9 78.5,73.1 68.4,73.1 51.9,56.5',
] as const;

export function AgentMark({
  size = 44,
  live = false,
  style,
}: {
  size?: number;
  live?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="XORR agent"
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        live ? { boxShadow: `0 0 ${Math.round(size / 3)}px ${alpha(colors.accent, 0.55)}` } : null,
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset={0} stopColor={colors.accent} />
            <Stop offset={1} stopColor={colors.brandLavender} />
          </LinearGradient>
          <RadialGradient id={`glass-${uid}`} cx="35%" cy="28%" r="85%">
            <Stop offset={0} stopColor={colors.control} />
            <Stop offset={0.7} stopColor={colors.brandNight} />
            <Stop offset={1} stopColor={colors.brandNight} />
          </RadialGradient>
          <RadialGradient id={`dot-${uid}`} cx="50%" cy="50%" r="50%">
            <Stop offset={0} stopColor={colors.brandMint} stopOpacity={0.9} />
            <Stop offset={1} stopColor={colors.brandMint} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={50} r={48} fill={`url(#ring-${uid})`} />
        <Circle cx={50} cy={50} r={44.5} fill={`url(#glass-${uid})`} />
        <G transform="translate(17.4 17.6) scale(0.64)">
          {BARS.map((points) => (
            <Polygon key={points} points={points} fill={colors.ink} />
          ))}
          <Circle cx={81.4} cy={68.3} r={11} fill={`url(#dot-${uid})`} />
          <Circle cx={81.4} cy={68.3} r={4.4} fill={colors.brandMint} />
        </G>
      </Svg>
    </View>
  );
}
