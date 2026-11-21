/**
 * IconButton.tsx — the circular glyph button.
 *
 * design.md §1 gives `surfaceAlt` as "Icon buttons, inactive tabs", §3 gives radius 50% for
 * "circular icon buttons", and §1 gives `ink55` for "Icon glyphs, chevrons". Those three
 * lines are the whole recipe, and it appears in almost every screen header: back on the
 * pushed screens, search on Markets, sort on the leaderboard, gear on Home.
 *
 * It is 34pt drawn — under the 44pt minimum — so it grows its touch area through `Press`
 * rather than growing the circle, which is the §7 rule for every small control.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { Press } from './Press';
import { colors, radius, size, space } from './tokens';
import { Icon, type IconName } from '@/design/Icon';

export interface IconButtonProps {
  name: IconName;
  /** Required: a bare glyph gives a screen reader nothing to announce. */
  accessibilityLabel: string;
  onPress?: () => void;
  /** Diameter. §5 uses 34 in headers and 30 where a row is tight. */
  circle?: number;
  /** Glyph size inside the circle. */
  glyph?: number;
  color?: string;
  /** Glyph stroke. The icon set's 1.8 unless a control has to read heavier — see `BackButton`. */
  strokeWidth?: number;
  /** Circle fill. `'none'` draws no circle — a bare glyph that still has a 44pt target. */
  background?: string | 'none';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function IconButton({
  name,
  accessibilityLabel,
  onPress,
  circle = size.mark,
  glyph = size.stepperGlyph,
  color = colors.ink55,
  strokeWidth,
  background = colors.surfaceAlt,
  disabled,
  style,
  testID,
}: IconButtonProps) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitHeight={circle}
      hitWidth={circle}
      style={[
        {
          width: circle,
          height: circle,
          borderRadius: radius.full,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: background === 'none' ? 'transparent' : background,
        },
        style,
      ]}
    >
      {/*
        The glyph must not swallow the press.

        `style.pointerEvents`, not the prop: react-native-web deprecated the prop form and warns
        once per render on every screen that draws an icon button — which is nearly all of them.
      */}
      <View style={{ pointerEvents: 'none' }}>
        <Icon name={name} size={glyph} color={color} strokeWidth={strokeWidth} />
      </View>
    </Press>
  );
}

/** The nav discs' drawn size: back, close and the round buttons beside them in a header. The press still reaches 44pt. */
export const NAV_DISC = 40;

/**
 * The nav disc's material (2026-11-20). Nick called the flat grey back circle bad on every screen and asked for a premium
 * one. It is now a small piece of dark glass: a lavender-grey fill that is lighter at the top, and a hairline rim that
 * catches light along its upper edge, the way iOS draws its own glass controls. Everything else stays flat; only the
 * controls that move you around the app get the glass.
 */
const GLASS_RIM = 'rgba(255, 255, 255, 0.06)';
const GLASS_RIM_TOP = 'rgba(255, 255, 255, 0.24)';

export function GlassDisc({
  diameter = NAV_DISC,
  children,
  style,
}: {
  diameter?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <LinearGradient colors={[colors.glassTop, colors.glassBottom]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            pointerEvents: 'none',
            borderRadius: diameter / 2,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderColor: GLASS_RIM,
            borderTopColor: GLASS_RIM_TOP,
          },
        ]}
      />
      <View style={{ pointerEvents: 'none' }}>{children}</View>
    </View>
  );
}

/**
 * Back's chevron (2026-11-21): Clashy's, which Nick likes — the iOS chevron with no plate behind it, 24pt, 2.4 stroke,
 * round caps. He rejected the grey circle (Nov 20) and then the glass disc (Nov 21): "do something else".
 */
function BackChevron({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Path d="M15 18 L9 12 L15 6" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Close's cross, on the same grid and stroke as back's chevron. */
function CloseCross({ color }: { color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path d="M6.5 6.5 L17.5 17.5 M17.5 6.5 L6.5 17.5" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

/** The bare nav glyph's box: 40pt, pulled 10pt left so the chevron's tip sits on the gutter and 8pt in so the title sits close. */
const BARE: ViewStyle = { width: NAV_DISC, height: NAV_DISC, marginLeft: -10, marginRight: -8, alignItems: 'center', justifyContent: 'center' };

/**
 * Back — one control, drawn the same on every screen (2026-09-13; bare chevron 2026-11-21).
 *
 * A white chevron with nothing behind it, the way Clashy, Telegram and iOS itself draw it, its press reaching the full
 * 44pt. It does not navigate by itself — `src/ui` stays free of the router. Screens pass `useGoBack()`, which falls back
 * to Home when there is no history to pop.
 */
export function BackButton({
  onPress,
  accessibilityLabel = 'Back',
  style,
  testID,
}: {
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitHeight={NAV_DISC}
      hitWidth={NAV_DISC}
      style={[BARE, style]}
    >
      <View style={{ pointerEvents: 'none' }}>
        <BackChevron color={colors.ink} />
      </View>
    </Press>
  );
}

/**
 * Close — `BackButton`'s twin, for sheets that dismiss rather than pop (2026-09-13; bare cross 2026-11-21).
 *
 * The same bare glyph as back. `light` is for the white sheets — the order ticket, Auto Close, the strategy set-ups —
 * where it stays a plain light circle, the way those sheets have always closed.
 */
export function CloseButton({
  onPress,
  accessibilityLabel = 'Close',
  light = false,
  style,
  testID,
}: {
  onPress?: () => void;
  accessibilityLabel?: string;
  light?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitHeight={NAV_DISC}
      hitWidth={NAV_DISC}
      style={light ? style : [BARE, { marginLeft: 0, marginRight: 0 }, style]}
    >
      {light ? (
        <View
          style={{
            width: NAV_DISC,
            height: NAV_DISC,
            borderRadius: radius.full,
            backgroundColor: colors.sheet.fill,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ pointerEvents: 'none' }}>
            <CloseCross color={colors.sheet.ink} />
          </View>
        </View>
      ) : (
        <View style={{ pointerEvents: 'none' }}>
          <CloseCross color={colors.ink} />
        </View>
      )}
    </Press>
  );
}

/**
 * A screen header: a back chevron, a title, and an optional trailing control.
 *
 * Every pushed screen opens with this shape. Keeping it here is what stops each screen from
 * re-deriving the same row and drifting by a couple of points.
 */
export function HeaderBar({
  onBack,
  backLabel = 'Back',
  title,
  right,
  style,
  testID,
}: {
  onBack?: () => void;
  backLabel?: string;
  title?: React.ReactNode;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s14,
          minHeight: size.mark,
        },
        style,
      ]}
    >
      {onBack ? <BackButton onPress={onBack} accessibilityLabel={backLabel} /> : null}
      <View style={{ flex: 1 }}>{title}</View>
      {right}
    </View>
  );
}
