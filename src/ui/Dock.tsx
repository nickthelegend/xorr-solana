/**
 * Dock.tsx — the CTA dock, the one-line notice, the short empty state and the search field
 * (`docs/v2/LAYOUT-BLUEPRINT.md` G6, G8, G9 and the search field of §1 and §2).
 *
 * The leaders dock one dominant button at the bottom of a detail page (OKX's Trade, Jupiter's Buy, Robinhood's Trade).
 * XORR put a lavender Buy next to a white Sell, and white on black is the loudest thing on a screen, so the eye went to
 * Sell. In the dock the primary side is lavender and the other side is the dark `control` fill: never a white button.
 */
import React from 'react';
import { Image, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon } from '@/design/Icon';
import { Float } from './Float';
import { Press } from './Press';
import { Text } from './Text';
import { colors, radius, size, space } from './tokens';

/**
 * G6. Pinned to the bottom: padding 16 at the sides and 12 above, the safe area below, and a 24pt fade from the
 * ground above it so the rows scrolling under it do not end on a hard edge. The buttons inside are `Button`s, which
 * are already 52 tall on a pill radius; two go side by side with an 8pt gap.
 *
 * `overTabBar` lifts it above a tab root's floating bar instead of the home indicator.
 */
export function Dock({
  children,
  above,
  overTabBar = 0,
  style,
  testID,
}: {
  children: React.ReactNode;
  /** A row that sits on top of the buttons inside the dock: the meme page's amount chips. */
  above?: React.ReactNode;
  overTabBar?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: space.s16,
          paddingTop: space.s12,
          paddingBottom: overTabBar || Math.max(insets.bottom, space.s16),
          backgroundColor: colors.bg,
          gap: space.s10,
        },
        style,
      ]}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, top: -size.dockFade, height: size.dockFade, pointerEvents: 'none' }}>
        <Svg width="100%" height={size.dockFade}>
          <Defs>
            <LinearGradient id="dockFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={size.dockFade} fill="url(#dockFade)" />
        </Svg>
      </View>
      {above}
      <View style={{ flexDirection: 'row', gap: space.s8 }}>{children}</View>
    </View>
  );
}

/** How much room a screen's scroll content leaves at its foot for a one-row dock (button, padding, home indicator). */
export const DOCK_CLEARANCE = size.dockButton + space.s12 + space.s34 + size.dockFade;

/**
 * G8. One row, 36 tall, on `surfaceAlt`, radius 10: a 14 icon, one line at `meta`, and a "Retry" link. Several
 * failures merge into one row ("Phoenix, Adrena didn't answer · Retry"). Never a paragraph; the longer story goes
 * behind `onInfo` into a sheet.
 */
export function NoticeRow({
  text,
  action = 'Retry',
  onAction,
  onInfo,
  style,
  testID,
}: {
  text: string;
  action?: string;
  onAction?: () => void;
  onInfo?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[
        {
          minHeight: size.noticeRow,
          borderRadius: space.s10,
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: space.s12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s8,
        },
        style,
      ]}
    >
      <Icon name="warning" size={14} color={colors.ink55} />
      <Text variant="meta" numberOfLines={1} style={{ flex: 1 }}>
        {text}
      </Text>
      {onInfo ? (
        <Press onPress={onInfo} accessibilityRole="button" accessibilityLabel="More about this" hitHeight={size.noticeRow}>
          <Text variant="pill" color={colors.ink55}>
            Why
          </Text>
        </Press>
      ) : null}
      {onAction ? (
        <Press
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={action}
          hitHeight={size.noticeRow}
          testID={testID ? `${testID}-action` : undefined}
        >
          <Text variant="pill" color={colors.accent}>
            {action}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

/**
 * G9. At most three lines: a title at `rowTitle`, one line at `meta`, and one accent text button. No icon tile. If a
 * related real list exists, the screen draws it under this.
 */
export function EmptyLine({
  title,
  line,
  action,
  onAction,
  art,
  style,
  testID,
}: {
  title: string;
  line?: string;
  action?: string;
  onAction?: () => void;
  /** XORR's own art for this empty state, drawn 120pt on the right. Decorative: the words say what it means. */
  art?: ImageSourcePropType;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[{ paddingVertical: space.s16, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, style]}>
      <View style={{ flex: 1, gap: space.s4 }}>
        <Text variant="rowTitle">{title}</Text>
        {line ? <Text variant="meta">{line}</Text> : null}
        {action && onAction ? (
          <Press
            onPress={onAction}
            accessibilityRole="button"
            accessibilityLabel={action}
            hitHeight={size.chipH}
            style={{ alignSelf: 'flex-start', marginTop: space.s6 }}
            testID={testID ? `${testID}-action` : undefined}
          >
            <Text variant="button" color={colors.accent}>
              {action}
            </Text>
          </Press>
        ) : null}
      </View>
      {art ? (
        // The art drifts (`<Float>`): on a list with nothing in it yet, still art reads as a screen that has stopped.
        <Float>
          <Image
            source={art}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ width: EMPTY_ART, height: EMPTY_ART }}
            resizeMode="contain"
          />
        </Float>
      ) : null}
    </View>
  );
}

/** An empty state's art: 120pt, so it sits beside the words rather than above them. */
const EMPTY_ART = 120;

/**
 * The search field the leaders open with (OKX's "Crypto, address, DApp"): 40 tall, radius 20, `inputBg`, a placeholder
 * at 15/400 in `ink55`. It is a button that opens Find, not an input, so the list under it never jumps for a keyboard.
 */
export function SearchField({
  placeholder,
  onPress,
  style,
  testID,
}: {
  placeholder: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="search"
      accessibilityLabel={placeholder}
      style={[
        {
          height: size.search,
          borderRadius: radius.card,
          backgroundColor: colors.inputBg,
          paddingHorizontal: space.s14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s8,
        },
        style,
      ]}
    >
      <Icon name="search" size={16} color={colors.ink55} />
      <Text variant="body" color={colors.ink55} numberOfLines={1} style={{ flex: 1 }}>
        {placeholder}
      </Text>
    </Press>
  );
}
