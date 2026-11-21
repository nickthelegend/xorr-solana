/**
 * The two link glyphs the Pad screens need and the shared icon set lacks: Bluetooth's rune and a desktop monitor.
 * Same 24-unit box, round caps and 1.8 stroke as `src/design/Icon.tsx`.
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '@/ui';

type Props = { size?: number; color?: string; strokeWidth?: number };

export function BluetoothGlyph({ size = 21, color = colors.ink, strokeWidth = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 7.5 17 16.5 12 21V3l5 4.5L7 16.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function DesktopGlyph({ size = 21, color = colors.ink, strokeWidth = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={4} width={18} height={12.5} rx={2.2} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M9 20.5h6M12 16.5v4" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

/** Four rising bars, the lit ones in ink: a pad's signal strength. */
export function SignalBars({ bars, size = 16 }: { bars: 0 | 1 | 2 | 3 | 4; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      {[0, 1, 2, 3].map((i) => (
        <Rect
          key={i}
          x={1 + i * 4}
          y={12 - i * 3}
          width={2.4}
          height={3 + i * 3}
          rx={1}
          fill={i < bars ? colors.ink : colors.ink28}
        />
      ))}
    </Svg>
  );
}
