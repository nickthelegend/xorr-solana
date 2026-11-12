/**
 * Two settings of the order ticket side by side: the venue and the max slippage.
 *
 * On a 375x667 phone the perps ticket stacked amount, presets, leverage, four detail rows and a keypad, and the keypad
 * ended up under the button, two rows of digits showing. Each of these two settings is a label, a value and a chevron
 * to a picker, so they share one row of chips there and the keypad gets its rows back. Taller phones keep the rows.
 */
import React from 'react';
import { View } from 'react-native';
import { Icon } from '@/design/Icon';
import { MiniBadge, Press, Text, border, colors, radius, size, space } from '@/ui';

export type TicketChip = {
  label: string;
  value: string;
  badge?: string;
  onPress?: () => void;
  testID?: string;
};

export function TicketChips({ chips }: { chips: TicketChip[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.s8 }}>
      {chips.map((c) => (
        <Press
          key={c.label}
          testID={c.testID}
          accessibilityRole="button"
          accessibilityLabel={`${c.label}: ${c.value}`}
          disabled={!c.onPress}
          onPress={c.onPress}
          style={[
            {
              flex: 1,
              minHeight: size.hit,
              paddingHorizontal: space.s12,
              paddingVertical: space.s6,
              borderRadius: radius.tile,
              backgroundColor: colors.surfaceAlt,
              justifyContent: 'center',
            },
            border.card,
          ]}
        >
          <Text variant="secondarySm" color={colors.ink45}>
            {c.label}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
            {c.badge ? <MiniBadge label={c.badge} /> : null}
            <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {c.value}
            </Text>
            {c.onPress ? (
              <View style={{ marginLeft: 'auto' }}>
                <Icon name="chevron" size={14} color={colors.ink45} />
              </View>
            ) : null}
          </View>
        </Press>
      ))}
    </View>
  );
}
