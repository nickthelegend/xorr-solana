/**
 * XORR's own tab glyphs (2026-11-18, PROTOTYPE on mono-proto): filled, rounded and duotone, after the Sanctum app's
 * chunky tab icons but drawn for XORR. Each glyph is a solid base shape plus one small detail; the open tab draws its
 * base in ink and its detail in the purple third colour, the others draw both in soft greys.
 *
 *   home     a rounded house whose door is the detail;
 *   markets  three rising rounded bars, the tallest crowned by a dot (the detail);
 *   agents   a four-point spark beside a small one (the detail): the agent at work.
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from './tokens';

export type TabGlyphName = 'home' | 'markets' | 'agents';

export function TabGlyph({ name, on, size = 26 }: { name: TabGlyphName; on: boolean; size?: number }) {
  const base = on ? colors.ink : colors.tabOff;
  const detail = on ? colors.brandLavender : colors.tabOffDetail;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'home' ? (
        <>
          <Path
            d="M10.4 2.9a2.6 2.6 0 0 1 3.2 0l6.8 5.4c.6.5 1 1.3 1 2.1v8.4a2.7 2.7 0 0 1-2.7 2.7H5.3a2.7 2.7 0 0 1-2.7-2.7v-8.4c0-.8.4-1.6 1-2.1Z"
            fill={base}
          />
          <Rect x={9.4} y={13.2} width={5.2} height={7.8} rx={2.6} fill={detail} />
        </>
      ) : name === 'markets' ? (
        <>
          <Rect x={2.6} y={12.6} width={5.2} height={8.8} rx={2.6} fill={base} />
          <Rect x={9.4} y={8.6} width={5.2} height={12.8} rx={2.6} fill={base} />
          <Rect x={16.2} y={9.8} width={5.2} height={11.6} rx={2.6} fill={base} opacity={0.55} />
          <Circle cx={18.8} cy={4.6} r={2.6} fill={detail} />
        </>
      ) : (
        <>
          <Path
            d="M10 2.6c.4 0 .7.3.8.7l.9 3.6a5 5 0 0 0 3.6 3.6l3.6.9c.8.2.8 1.4 0 1.6l-3.6.9a5 5 0 0 0-3.6 3.6l-.9 3.6c-.2.8-1.4.8-1.6 0l-.9-3.6a5 5 0 0 0-3.6-3.6l-3.6-.9c-.8-.2-.8-1.4 0-1.6l3.6-.9a5 5 0 0 0 3.6-3.6l.9-3.6c.1-.4.4-.7.8-.7Z"
            fill={base}
          />
          <Path
            d="M18.6 1.6c.2 0 .4.1.4.3l.4 1.5a2 2 0 0 0 1.4 1.4l1.5.4c.4.1.4.6 0 .7l-1.5.4a2 2 0 0 0-1.4 1.4l-.4 1.5c-.1.4-.6.4-.7 0l-.4-1.5a2 2 0 0 0-1.4-1.4l-1.5-.4c-.4-.1-.4-.6 0-.7l1.5-.4a2 2 0 0 0 1.4-1.4l.4-1.5c0-.2.2-.3.3-.3Z"
            fill={detail}
          />
        </>
      )}
    </Svg>
  );
}
