/**
 * The chat's own glyphs (2026-11-21, after Clashy's): the emoji and sticker keys, the attach clip, the send plane, read
 * ticks, reply and the keyboard's strip icons. On the app icon set's 24-point grid with round caps.
 */
import React from 'react';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';

type P = { size?: number; color: string; stroke?: number };
const base = (s = 24) => ({ width: s, height: s, viewBox: '0 0 24 24', fill: 'none' as const });

export const Smile = ({ size, color, stroke = 2 }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="9.2" />
    <Path d="M8.2 14.2a4.6 4.6 0 0 0 7.6 0" />
    <Line x1="9" x2="9.01" y1="9.6" y2="9.6" strokeWidth={2.8} />
    <Line x1="15" x2="15.01" y1="9.6" y2="9.6" strokeWidth={2.8} />
  </Svg>
);

export const StickerGlyph = ({ size, color, stroke = 2 }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M20.8 12.6V8a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v8a5 5 0 0 0 5 5h4.6z" />
    <Path d="M12.6 21v-3.4a5 5 0 0 1 5-5h3.2" />
    <Line x1="8.6" x2="8.61" y1="9.4" y2="9.4" strokeWidth={2.8} />
    <Line x1="14.4" x2="14.41" y1="9.4" y2="9.4" strokeWidth={2.8} />
  </Svg>
);

export const KeyboardGlyph = ({ size, color, stroke = 2 }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 5.5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" />
    <Path d="M6 9.5h.01M9.4 9.5h.01M12.8 9.5h.01M16.2 9.5h.01M18 9.5h.01M7.6 12.6h.01M11 12.6h.01M14.4 12.6h.01M8 15.6h8" strokeWidth={2.4} />
  </Svg>
);

export const Clip = ({ size, color, stroke = 2 }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <Path d="m20.2 11.4-8 8a5.2 5.2 0 0 1-7.4-7.4l8.4-8.4a3.5 3.5 0 0 1 4.9 4.9l-8.4 8.4a1.7 1.7 0 0 1-2.5-2.5l7.7-7.6" />
  </Svg>
);

/** The send arrow: a paper plane, filled. */
export const Plane = ({ size, color }: P) => (
  <Svg {...base(size)} fill={color} stroke="none">
    <Path d="M3.4 20.4 21 12 3.4 3.6l.1 6.6L15 12 3.5 13.8z" />
  </Svg>
);

/** Read receipts: one check when sent, two once they have read it. */
export const Ticks = ({ size = 14, color, double }: P & { double?: boolean }) => (
  <Svg width={size * 1.15} height={size} viewBox="0 0 18 16" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {double ? (
      <>
        <Path d="m1.6 8.6 3.4 3.4 7-8" />
        <Path d="m7.6 11.4.6.6 7-8" />
      </>
    ) : (
      <Path d="m3.6 8.6 3.4 3.4 7-8" />
    )}
  </Svg>
);

export const ReplyArrow = ({ size = 18, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 14 4 9l5-5" />
    <Path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Svg>
);

export const ArrowDown = ({ size = 20, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 5v14M6 13l6 6 6-6" />
  </Svg>
);

export const CopyGlyph = ({ size = 18, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 9h10v10H9z" />
    <Path d="M5 15V5h10" />
  </Svg>
);

export const PinGlyph = ({ size = 18, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z" />
    <Path d="M12 15v5" />
  </Svg>
);

export const Clock = ({ size, color, stroke = 2 }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="9" />
    <Polyline points="12 7 12 12 15.5 14" />
  </Svg>
);

export const Backspace = ({ size, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
    <Path d="m18 9-6 6M12 9l6 6" />
  </Svg>
);

export const SearchGlyph = ({ size, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2.2} strokeLinecap="round">
    <Circle cx="11" cy="11" r="7" />
    <Path d="m20 20-3.5-3.5" />
  </Svg>
);

export const StarGlyph = ({ size, color, stroke = 2, fill = 'none' }: P & { fill?: string }) => (
  <Svg {...base(size)} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" fill={fill}>
    <Path d="m12 3.2 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.6l6-.9z" />
  </Svg>
);

/** A rising chart line, for "Share a trade". */
export const TradeGlyph = ({ size, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 17l6-6 4 4 8-8" />
    <Path d="M15 7h6v6" />
  </Svg>
);

/** Stacked bars, for "Share a position". */
export const PositionGlyph = ({ size, color }: P) => (
  <Svg {...base(size)} stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M6 20V10M12 20V4M18 20v-6" />
  </Svg>
);
