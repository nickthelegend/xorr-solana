/**
 * StatStrip.tsx — a market's facts as one flat card of short columns (2026-11-18): funding, leverage, volume, venue.
 *
 * Label over value, the label quiet and the value in tabular figures, up to four across and wrapping after that, the
 * way a trading screen puts its numbers in one glance under the price instead of a long list of rows.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { colors, radius, space } from './tokens';

export type StatStripItem = { label: string; value: string; color?: string };

export function StatStrip({ items, style }: { items: readonly StatStripItem[]; style?: StyleProp<ViewStyle> }) {
  if (!items.length) return null;
  const columns = items.length <= 4 ? items.length : 3;
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          flexWrap: 'wrap',
          rowGap: space.s14,
          paddingVertical: space.s14,
          paddingHorizontal: space.s16,
          borderRadius: radius.tile,
          backgroundColor: colors.card,
        },
        style,
      ]}
    >
      {items.map((it) => (
        <View key={it.label} style={{ width: `${100 / columns}%`, gap: space.s4, paddingRight: space.s8 }}>
          <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
            {it.label}
          </Text>
          <Text variant="rowPrimary" figure="market" color={it.color ?? colors.ink} numberOfLines={1} adjustsFontSizeToFit>
            {it.value}
          </Text>
        </View>
      ))}
    </View>
  );
}
