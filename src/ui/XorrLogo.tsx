/**
 * The XORR logo mark — the X of the wordmark — in the purple theme (2026-11-18, the founder's "Phantom Redesign"
 * direction). The "XORR." text wordmark is final and is not drawn here; only the mark is.
 *
 * Three options, all in code so each is crisp from a 22pt list avatar to a 1024pt app icon:
 *
 * - `XorrLogoLavender` (the default): a lavender disc with the X in deep purple ink and its point in white. The
 *   reference's primary-button language — lavender fill, deep ink on it — turned into a mark.
 * - `XorrLogoNight`: a near-black disc inside a thin lavender ring, the X in white and its point in lavender.
 * - `XorrLogoSplit`: the exclusive-or read literally — the two strokes of the X in two inks, white and lavender, crossing
 *   on a near-black disc, the point in white.
 *
 * The point of the X was the mint green of the old brand. Green now belongs to the dot beside the wordmark alone, so
 * every option draws the point in white or lavender.
 *
 * `XorrLogo` is the one the app uses; switch the default by pointing it at another option.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Polygon } from 'react-native-svg';
import { colors } from './tokens';

/** The four bars of the X, traced from `assets/brand/xorr-app-icon.png` into a 100-unit box. */
export const XORR_BARS = [
  '19.5,25.5 30.1,25.5 47.8,43.3 47.8,48 41.9,48',
  '69.8,25.5 80.4,25.5 57.8,48 51.9,48 51.9,43.3',
  '41.9,51.9 47.8,51.9 47.8,56.5 30.6,73.1 20.3,73.1',
  '51.9,51.9 57.8,51.9 78.5,73.1 68.4,73.1 51.9,56.5',
] as const;
/** The point off the lower-right arm. */
const POINT = { cx: 81.4, cy: 68.3 } as const;
/** Centres the traced X (19.5–85 by 25.5–73) on the disc at 70%. */
const PLACE = 'translate(13.4 15.5) scale(0.7)';

export interface XorrLogoProps {
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** What a screen reader says. */
  label?: string;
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

/** Option A, the default: lavender disc, deep-ink X, white point. */
export function XorrLogoLavender({ size = 44, style, label }: XorrLogoProps) {
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.accent} />
      <G transform={PLACE}>
        {XORR_BARS.map((points) => (
          <Polygon key={points} points={points} fill={colors.accentInk} />
        ))}
        <Circle {...POINT} r={4.6} fill={colors.ink} />
      </G>
    </Frame>
  );
}

/** Option B: near-black disc in a thin lavender ring, white X, lavender point. */
export function XorrLogoNight({ size = 44, style, label }: XorrLogoProps) {
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.accent} />
      <Circle cx={50} cy={50} r={46} fill={colors.brandNight} />
      <G transform={PLACE}>
        {XORR_BARS.map((points) => (
          <Polygon key={points} points={points} fill={colors.ink} />
        ))}
        <Circle {...POINT} r={4.6} fill={colors.accent} />
      </G>
    </Frame>
  );
}

/** Option C: the two strokes of the X in two inks — white falling, lavender rising — on near-black, white point. */
export function XorrLogoSplit({ size = 44, style, label }: XorrLogoProps) {
  // Bars 0 and 3 make the falling stroke (top-left to bottom-right); 1 and 2 the rising one.
  const ink = [colors.ink, colors.accent, colors.accent, colors.ink];
  return (
    <Frame size={size} style={style} label={label}>
      <Circle cx={50} cy={50} r={50} fill={colors.chip} />
      <G transform={PLACE}>
        {XORR_BARS.map((points, i) => (
          <Polygon key={points} points={points} fill={ink[i]} />
        ))}
        <Circle {...POINT} r={4.6} fill={colors.ink} />
      </G>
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

/** The mark the app draws. Option A, Lavender. */
export const XorrLogo = XorrLogoLavender;
