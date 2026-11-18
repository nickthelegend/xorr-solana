/**
 * The XORR mark (2026-11-19, redrawn at Nick's ask: "change the logo: X, and something better").
 *
 * An X of two rounded strokes in two inks: the falling stroke lavender, the rising stroke white and passing over it with
 * a gap, so the two interlock; a small lavender point orbits at the top right. It is the flat sister of the app icon (the
 * same X made of a lavender and a white candlestick, assets/icon.png), drawn as vector so it is sharp at every size.
 *
 *   XorrX           the bare mark, for wordmarks and headers;
 *   XorrWordmark    the mark followed by ORR;
 *   XorrLogo*       the mark on a disc, for avatars (the agent, the chat room) — three inks, Night by default.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Text } from './Text';
import { colors } from './tokens';

/** The two strokes in a 100-unit box: the falling one (top left to bottom right), then the rising one over it. */
const FALL = { x1: 25, y1: 27, x2: 73, y2: 75 } as const;
const RISE = { x1: 25, y1: 75, x2: 73, y2: 27 } as const;
const STROKE = 17;
/** The gap the rising stroke cuts as it passes over, in the ground's colour. */
const GAP = 27;
const POINT = { cx: 84, cy: 16, r: 6.5 } as const;

function Strokes({ fall, rise, point, ground }: { fall: string; rise: string; point: string; ground: string }) {
  return (
    <>
      <Line {...FALL} stroke={fall} strokeWidth={STROKE} strokeLinecap="round" />
      <Line {...RISE} stroke={ground} strokeWidth={GAP} strokeLinecap="round" />
      <Line {...RISE} stroke={rise} strokeWidth={STROKE} strokeLinecap="round" />
      <Circle {...POINT} fill={point} />
    </>
  );
}

export interface XorrLogoProps {
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** What a screen reader says. */
  label?: string;
}

/** The bare mark on whatever is behind it; `ground` is that colour, for the interlock's gap. */
export function XorrX({ size = 28, ground = colors.bg, style, label }: XorrLogoProps & { ground?: string }) {
  return (
    <View accessibilityRole="image" accessibilityLabel={label ?? 'XORR'} style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Strokes fall={colors.accent} rise={colors.ink} point={colors.accent} ground={ground} />
      </Svg>
    </View>
  );
}

/** XORR as a word: the mark, then ORR in the display weight, sized by its cap height. */
export function XorrWordmark({ height = 22, ground = colors.bg, style }: { height?: number; ground?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityRole="image" accessibilityLabel="XORR" style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>
      <XorrX size={Math.round(height * 1.25)} ground={ground} label="" />
      <Text
        variant="title"
        color={colors.ink}
        style={{ fontSize: Math.round(height * 1.05), lineHeight: Math.round(height * 1.3), letterSpacing: height * 0.04, marginLeft: -Math.round(height * 0.12) }}
      >
        ORR
      </Text>
    </View>
  );
}

function Frame({ size, style, label, children }: Required<Pick<XorrLogoProps, 'size'>> & XorrLogoProps & { children: React.ReactNode }) {
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label ?? 'XORR'}
      style={[{ width: size, height: size, borderRadius: size / 2 }, style]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {children}
      </Svg>
    </View>
  );
}

/** Night, the default: near-black disc, the lavender and white X. */
export function XorrLogoNight({ size = 44, style, label }: XorrLogoProps) {
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.brandNight} />
      <Svg x={14} y={14} width={72} height={72} viewBox="0 0 100 100">
        <Strokes fall={colors.accent} rise={colors.ink} point={colors.accent} ground={colors.brandNight} />
      </Svg>
    </Frame>
  );
}

/** Lavender: the lavender disc, the X in deep ink and white. */
export function XorrLogoLavender({ size = 44, style, label }: XorrLogoProps) {
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.accent} />
      <Svg x={14} y={14} width={72} height={72} viewBox="0 0 100 100">
        <Strokes fall={colors.accentInk} rise={colors.ink} point={colors.accentInk} ground={colors.accent} />
      </Svg>
    </Frame>
  );
}

/** Split: the control-grey disc, the lavender and white X. */
export function XorrLogoSplit({ size = 44, style, label }: XorrLogoProps) {
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.chip} />
      <Svg x={14} y={14} width={72} height={72} viewBox="0 0 100 100">
        <Strokes fall={colors.accent} rise={colors.ink} point={colors.accent} ground={colors.chip} />
      </Svg>
    </Frame>
  );
}

/** The three, by name, for a picker or a side-by-side render. */
export const XORR_LOGO_OPTIONS = Object.freeze({
  lavender: XorrLogoLavender,
  night: XorrLogoNight,
  split: XorrLogoSplit,
} as const);
export type XorrLogoOption = keyof typeof XORR_LOGO_OPTIONS;

/** The mark the app draws: Night. */
export const XorrLogo = XorrLogoNight;
