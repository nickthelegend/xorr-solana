/**
 * The chat list's own glyphs (2026-11-21): compose, pin, muted and read, drawn on the icon set's 24pt grid at its
 * 1.8 stroke with round caps, so they sit beside `@/design/Icon` without looking borrowed. Telegram's four.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

type GlyphProps = { size?: number; color: string; strokeWidth?: number };

/** A square with a pencil over its corner: write something new. */
export function ComposeGlyph({ size = 20, color, strokeWidth = 1.8 }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M11 4.5H7a2.5 2.5 0 0 0-2.5 2.5v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Path
        d="M17.6 3.9a1.9 1.9 0 0 1 2.7 2.7L12.4 14.5 9 15.2l.7-3.4 7.9-7.9Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** A pushpin, leaning: kept at the top. */
export function PinGlyph({ size = 16, color, strokeWidth = 1.8 }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14.5 3.5l6 6-2.7 1.2-3.3 3.3.4 3.7-1.6 1.6-4.4-4.4-4.4-4.4L6.1 8.9l3.7.4 3.3-3.3 1.4-2.5Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Path d="M8.8 15.2 4 20" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

/** A bell with a slash through it: no alerts from this chat. */
export function MutedGlyph({ size = 16, color, strokeWidth = 1.8 }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 16.5h11l-1.3-1.8V10a4.2 4.2 0 0 0-6.9-3.2M7.8 9.4v5.3l-1.3 1.8M10.2 19.2a2 2 0 0 0 3.6 0"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M4.5 4.5l15 15" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

/** Two ticks: read. */
export function ReadGlyph({ size = 18, color, strokeWidth = 1.8 }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M2.5 12.5l4 4 8-9" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M11.5 15.5l1 1 8-9" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
