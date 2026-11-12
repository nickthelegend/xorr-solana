import React, { useMemo, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { colors, Press, space, Text } from '@/ui';
/** Native/web adjustable control using the existing palette; no DOM-only range input. */
export function LeverageSlider({
  value,
  max,
  onChange,
  disabled = false,
}: {
  value: number;
  max: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const [width, setWidth] = useState(1);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (e) => {
          if (!disabled)
            onChange(
              Math.max(
                1,
                Math.min(max, Math.round(1 + (e.nativeEvent.locationX / width) * (max - 1))),
              ),
            );
        },
        onPanResponderMove: (e) => {
          if (!disabled)
            onChange(
              Math.max(
                1,
                Math.min(max, Math.round(1 + (e.nativeEvent.locationX / width) * (max - 1))),
              ),
            );
        },
      }),
    [width, max, onChange, disabled],
  );
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="rowPrimary">Leverage · {value}×</Text>
      <View
        {...responder.panHandlers}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Leverage"
        accessibilityValue={{ min: 1, max, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          !disabled &&
          onChange(
            Math.max(1, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))),
          )
        }
        style={{ height: 44, justifyContent: 'center' }}
      >
        <View style={{ height: 4, backgroundColor: colors.control, borderRadius: 4 }}>
          <View
            style={{
              width: `${max > 1 ? ((value - 1) / (max - 1)) * 100 : 0}%`,
              height: 4,
              backgroundColor: colors.ink,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: `${max > 1 ? ((value - 1) / (max - 1)) * 94 : 0}%`,
              top: -8,
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: colors.ink,
            }}
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Decrease leverage"
          disabled={disabled}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => onChange(Math.max(1, value - 1))}
        >
          <Text>−</Text>
        </Press>
        <Text variant="secondary">1× – {max}×</Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Increase leverage"
          disabled={disabled}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => onChange(Math.min(max, value + 1))}
        >
          <Text>+</Text>
        </Press>
      </View>
    </View>
  );
}
