/**
 * Eyebrow.tsx — the title over a group, in sentence case.
 *
 * It was a caps eyebrow (11/600, +1.32 tracking, uppercase, `ink32`). Since 2026-11-18 (LAYOUT-STUDY.md, font review
 * point 4) the default is a sentence-case section title at the `section` role, as every leader sets one, and `small`
 * is a field or tile label at the `label` role. A screen rebuilt to the blueprint uses `SectionHeader` instead.
 */
import React from 'react';
import { type StyleProp, type TextStyle } from 'react-native';
import { Text } from './Text';
import { colors } from './tokens';

export interface EyebrowProps {
  children: React.ReactNode;
  /** A field or tile label (`label`, 12/500) rather than a section title (`section`, 18/600). */
  small?: boolean;
  color?: string;
  /** On the light sheet the ramp flips to `sheetMuted`. */
  light?: boolean;
  align?: TextStyle['textAlign'];
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

export function Eyebrow({
  children,
  small = false,
  color,
  light = false,
  align,
  numberOfLines,
  style,
  testID,
}: EyebrowProps) {
  return (
    <Text
      testID={testID}
      variant={small ? 'label' : 'section'}
      color={color ?? (light ? colors.sheet.muted : undefined)}
      align={align}
      numberOfLines={numberOfLines}
      style={style}
    >
      {children}
    </Text>
  );
}
