/**
 * The pieces the Strategy Market's multi-screen flows share (2026-11-20): copying a strategy (Copy, Limits, Review,
 * Copied) and selling one (Describe, Backtest, Sealed or open, Price, Listed).
 *
 * The step bar is white on the control grey, not lavender: the one lavender thing on each of these screens is its
 * primary action. Tiles are Clashy's stat tiles, one grey card each; rows are label and value on black with a divider.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from '@/design/Icon';
import { HeaderBar, Press, Text, colors, divider, pnlTone, radius, space } from '@/ui';

/** Back, the step's title, and the steps as a row of segments: done and current in white, the rest grey. */
export function StepHeader({
  step,
  total,
  title,
  onBack,
  right,
}: {
  step: number;
  total: number;
  title: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={{ gap: space.s12 }}>
      <HeaderBar onBack={onBack} title={<Text variant="title" numberOfLines={1}>{title}</Text>} right={right} />
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`Step ${step} of ${total}`}
        accessibilityValue={{ min: 0, max: total, now: step }}
        style={{ flexDirection: 'row', gap: space.s4 }}
      >
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={{ flex: 1, height: 3, borderRadius: radius.full, backgroundColor: i < step ? colors.ink : colors.control }}
          />
        ))}
      </View>
    </View>
  );
}

/** One stat tile: a small label over a figure, on the one grey card. Green and red only for a return. */
export function Tile({ label, value, tone }: { label: string; value: string; tone?: 'pnl' | number }) {
  const t = typeof tone === 'number' ? pnlTone(tone, 1) : 'neutral';
  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: colors.surfaceAlt, borderRadius: radius.panel, paddingVertical: space.s12, paddingHorizontal: space.s10, gap: space.s4 }}>
      <Text variant="meta" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
      <Text
        variant="rowValue"
        color={t === 'up' ? colors.up : t === 'down' ? colors.down : colors.ink}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  );
}

export function Tiles({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', gap: space.s8 }, style]}>{children}</View>;
}

/** A label and its value on one line, a divider under it. */
export function KV({
  label,
  value,
  tone,
  strong = false,
  last = false,
  onPress,
}: {
  label: string;
  value: string;
  tone?: number;
  strong?: boolean;
  last?: boolean;
  onPress?: () => void;
}) {
  const t = tone === undefined ? 'neutral' : pnlTone(tone, 1);
  const body = (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 52 }, last ? null : divider]}>
      <Text variant="body" color={strong ? colors.ink : colors.ink55} numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: space.s6 }}>
        <Text
          variant="rowValue"
          color={t === 'up' ? colors.up : t === 'down' ? colors.down : colors.ink}
          numberOfLines={1}
          style={{ flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}
        >
          {value}
        </Text>
        {onPress ? <Icon name="chevron" size={16} color={colors.ink40} /> : null}
      </View>
    </View>
  );
  return onPress ? (
    <Press accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress}>
      {body}
    </Press>
  ) : (
    body
  );
}

/** A choice in a list: a mark, its name over a grey line, and a check when it is the one chosen. */
export function ChoiceRow({
  mark,
  title,
  sub,
  selected,
  onPress,
  last = false,
  testID,
}: {
  mark?: React.ReactNode;
  title: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
  last?: boolean;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={sub ? `${title}, ${sub}` : title}
      onPress={onPress}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64, paddingVertical: space.s10 }, last ? null : divider]}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text variant="meta" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: selected ? 0 : 1.5,
          borderColor: colors.radioBorder,
          backgroundColor: selected ? colors.ink : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? <Icon name="check" size={13} color={colors.bg} strokeWidth={3} /> : null}
      </View>
    </Press>
  );
}

/** A row of plain choices as pills: white on dark for the chosen one, never lavender. */
export function PillChoices<T extends string | number | null>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            hitHeight={44}
            style={{
              height: 38,
              paddingHorizontal: space.s14,
              borderRadius: radius.full,
              backgroundColor: on ? colors.ink : colors.control,
              justifyContent: 'center',
            }}
          >
            <Text variant="pill" color={on ? colors.bg : colors.ink}>
              {o.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/** A section heading on black, Clashy's: the words, and an optional link on the right. */
export function Heading({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, marginTop: space.s8 }}>
      <Text variant="section" style={{ flex: 1 }}>
        {title}
      </Text>
      {right}
    </View>
  );
}

/** Tabs that share the row equally, so five fit a phone's width without scrolling: white on the chip grey when chosen. */
export function EvenTabs<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityRole="tablist" style={{ flexDirection: 'row', gap: space.s2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={o.value}
            testID={testID ? `${testID}-${o.value}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            hitHeight={44}
            style={{ flex: 1, height: 36, borderRadius: radius.full, backgroundColor: on ? colors.chip : 'transparent', alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="pill" color={on ? colors.ink : colors.ink55} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {o.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
