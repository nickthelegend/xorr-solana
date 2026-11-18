/**
 * QuickAction — the round icon button under a balance (Deposit · Trade · Send), and NavRow — a settings-style row with
 * a leading icon and a chevron. Both are white-on-dark: neither is a P&L fact, so neither is green.
 */
import React from 'react';
import { View } from 'react-native';
import { Icon, type IconName } from '@/design/Icon';
import { Press } from './Press';
import { Text } from './Text';
import { border, colors, divider, radius, size, space } from './tokens';

export function QuickAction({
  icon,
  label,
  onPress,
  primary = false,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ alignItems: 'center', gap: space.s6, minWidth: 64 }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: radius.full,
          backgroundColor: primary ? colors.accent : colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={22} color={primary ? colors.accentInk : colors.ink} strokeWidth={2} />
      </View>
      <Text variant="secondary" color={colors.ink70}>
        {label}
      </Text>
    </Press>
  );
}

export function NavRow({
  icon,
  title,
  detail,
  value,
  onPress,
  last = false,
  testID,
}: {
  icon?: IconName;
  title: string;
  detail?: string;
  value?: string;
  onPress: () => void;
  /** The last row of a `NavGroup` card draws no divider under itself; the card's edge is the end. */
  last?: boolean;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      style={[
        { minHeight: size.row, flexDirection: 'row', alignItems: 'center', gap: space.s12 },
        last ? null : divider,
      ]}
    >
      {icon ? (
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: radius.square - 2,
            backgroundColor: colors.control,
            borderWidth: 1,
            borderColor: colors.inputBorder,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={17} color={colors.ink} strokeWidth={1.9} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2, paddingVertical: space.s10 }}>
        <Text variant="rowPrimary" numberOfLines={1}>
          {title}
        </Text>
        {detail ? (
          <Text variant="secondarySm" color={colors.ink45} numberOfLines={1} figure="market">
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="secondary" color={colors.ink55} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Icon name="chevron" size={14} color={colors.ink38} />
    </Press>
  );
}

/**
 * A titled group of `NavRow`s in one card (2026-11-18): the settings-list anatomy of every phone OS, inside XORR's
 * surface and hairline. Rows read as one set, and a long page of links breaks into groups the eye can count.
 */
export function NavGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const rows = React.Children.toArray(children).filter(React.isValidElement);
  return (
    <View style={{ gap: space.s8 }}>
      {title ? (
        <Text variant="eyebrow" color={colors.ink45} style={{ paddingHorizontal: space.s4 }}>
          {title}
        </Text>
      ) : null}
      <View
        style={{
          borderRadius: radius.panel,
          backgroundColor: colors.surface,
          ...border.card,
          paddingHorizontal: space.s14,
        }}
      >
        {rows.map((row, i) =>
          i === rows.length - 1 ? React.cloneElement(row as React.ReactElement<{ last?: boolean }>, { last: true }) : row,
        )}
      </View>
    </View>
  );
}
