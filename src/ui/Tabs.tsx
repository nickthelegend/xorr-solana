/**
 * Tabs.tsx — the three tab levels (`docs/v2/LAYOUT-BLUEPRINT.md` G3).
 *
 * XORR drew the same filled pill-in-a-track for the market switch, the filters and the time ranges, so nothing said
 * which level a control was on. The leaders (OKX, GMGN, fomo, pump.fun) use three styles, and so does this file:
 *
 *   level 1  `TextTabs`   big text tabs, 18/700, a 2pt lavender rule under the active one (Stocks · Perps · Predict)
 *   level 2  `ChipTabs`   32pt chips, the selected one filled (All · Tech · Consumer), a sort chip at the right end
 *   level 3  `TimeChips`  28pt time chips, the selected one on `control` (1D · 1W · 1M)
 *
 * A screen never uses one level twice. None of them animates: the selection is the state, drawn at once.
 */
import React from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon } from '@/design/Icon';
import { familyFor } from './fonts';
import { Press } from './Press';
import { Text } from './Text';
import { colors, radius, size, space } from './tokens';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  /** A count or figure after the label, drawn in the idle ink: "Holders 12". */
  badge?: string;
}

interface TabsProps<T extends string> {
  options: readonly TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Level 1. Height 44, 20pt between labels, the `tab` role. Active is white at 700; idle is `ink55` at 600. The rule
 * under the active label is as wide as the label and sits 6pt below its baseline. The row scrolls when it overflows,
 * and `right` (the compass on Trade) stays pinned at the end.
 */
export function TextTabs<T extends string>({
  options,
  value,
  onChange,
  right,
  style,
  testID,
}: TabsProps<T> & { right?: React.ReactNode }) {
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[{ height: size.textTabH, flexDirection: 'row', alignItems: 'center' }, style]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: size.textTabGap, alignItems: 'center' }}
      >
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Press
              key={o.value}
              testID={testID ? `${testID}-${o.value}` : undefined}
              onPress={() => onChange(o.value)}
              accessibilityRole="tab"
              accessibilityLabel={o.label}
              accessibilityState={{ selected: active }}
              hitHeight={size.textTabH}
              style={{ height: size.textTabH, justifyContent: 'center' }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s4 }}>
                <Text
                  variant="tab"
                  color={active ? colors.ink : colors.ink55}
                  style={active ? null : IDLE_WEIGHT}
                  numberOfLines={1}
                >
                  {o.label}
                </Text>
                {o.badge ? (
                  <Text variant="pill" color={colors.ink55}>
                    {o.badge}
                  </Text>
                ) : null}
              </View>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: (size.textTabH - 24) / 2 - size.textTabRuleDrop,
                  height: size.textTabRule,
                  borderRadius: size.textTabRule,
                  backgroundColor: active ? colors.accent : 'transparent',
                }}
              />
            </Press>
          );
        })}
      </ScrollView>
      {right ? <View style={{ marginLeft: space.s12 }}>{right}</View> : null}
    </View>
  );
}

/** The idle tab is the same role one weight lighter, so the row does not shift when the selection moves. */
const IDLE_WEIGHT = { fontFamily: familyFor('600'), fontWeight: '600' } as const;

/**
 * Level 2. Chips 32 tall, padding 12, radius 16, the `pill` role. Selected: the `chip` fill with white words. Idle: no
 * fill, `ink55`. `trailing` is the sort or amount control at the right end (a `SortChip`), and the (i) button.
 */
export function ChipTabs<T extends string>({
  options,
  value,
  onChange,
  trailing,
  style,
  testID,
}: TabsProps<T> & { trailing?: React.ReactNode }) {
  return (
    <View testID={testID} style={[{ flexDirection: 'row', alignItems: 'center', minHeight: size.chipH }, style]}>
      <View style={{ flex: 1 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.s4, alignItems: 'center', paddingRight: space.s24 }}
        >
          {options.map((o) => (
            <Chip
              key={o.value}
              label={o.label}
              selected={o.value === value}
              onPress={() => onChange(o.value)}
              testID={testID ? `${testID}-${o.value}` : undefined}
            />
          ))}
        </ScrollView>
        {/* The row runs on under the trailing control; a fade says so, where a hard edge read as a cut-off word. */}
        {trailing ? (
          <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: space.s30 }}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="chipFade" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
                  <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#chipFade)" />
            </Svg>
          </View>
        ) : null}
      </View>
      {trailing ? <View style={{ marginLeft: space.s8, flexDirection: 'row', gap: space.s8 }}>{trailing}</View> : null}
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitHeight={size.chipH}
      style={{
        height: size.chipH,
        paddingHorizontal: space.s12,
        borderRadius: radius.tile,
        justifyContent: 'center',
        backgroundColor: selected ? colors.chip : 'transparent',
      }}
    >
      <Text variant="pill" color={selected ? colors.ink : colors.ink55} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

/**
 * The control at the right end of a chip row: a 32 chip showing the current value and a ▾, which opens a picker.
 * "24h move ▾", "0.1 SOL ▾".
 */
export function SortChip({
  label,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitHeight={size.chipH}
      style={{
        height: size.chipH,
        paddingLeft: space.s12,
        paddingRight: space.s8,
        borderRadius: radius.tile,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s4,
        backgroundColor: colors.chip,
      }}
    >
      <Text variant="pill" numberOfLines={1}>
        {label}
      </Text>
      <View style={{ transform: [{ rotate: '90deg' }] }}>
        <Icon name="chevron" size={12} color={colors.ink55} strokeWidth={2.2} />
      </View>
    </Press>
  );
}

/**
 * Level 3. Time chips 28 tall, padding 10, radius 14, the `pill` role. Selected: the `control` fill with white words;
 * idle: `ink55`. `trailing` is the Line/Candle icon button at the right end.
 */
export function TimeChips<T extends string>({
  options,
  value,
  onChange,
  trailing,
  style,
  testID,
}: TabsProps<T> & { trailing?: React.ReactNode }) {
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[{ flexDirection: 'row', alignItems: 'center', minHeight: size.timeChipH }, style]}
    >
      <View style={{ flex: 1, flexDirection: 'row', gap: space.s4 }}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Press
              key={o.value}
              testID={testID ? `${testID}-${o.value}` : undefined}
              onPress={() => onChange(o.value)}
              accessibilityRole="tab"
              accessibilityLabel={o.label}
              accessibilityState={{ selected }}
              hitHeight={size.timeChipH}
              style={{
                height: size.timeChipH,
                paddingHorizontal: space.s10,
                borderRadius: radius.tileSm,
                justifyContent: 'center',
                backgroundColor: selected ? colors.control : 'transparent',
              }}
            >
              <Text variant="pill" color={selected ? colors.ink : colors.ink55}>
                {o.label}
              </Text>
            </Press>
          );
        })}
      </View>
      {trailing}
    </View>
  );
}
