import React, { useMemo, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { colors, Pill, Press, radius, space, Text } from '@/ui';

const clamp = (v: number, max: number) => Math.max(1, Math.min(max, Math.round(v)));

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
  const responder = useMemo(() => {
    const at = (x: number) => clamp(1 + (x / width) * (max - 1), max);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (e) => !disabled && onChange(at(e.nativeEvent.locationX)),
      onPanResponderMove: (e) => !disabled && onChange(at(e.nativeEvent.locationX)),
    });
  }, [width, max, onChange, disabled]);
  const presets = [2, 5, 10, 20, 50].filter((v) => v < max).slice(0, 3).concat(max);
  const pct = max > 1 ? (value - 1) / (max - 1) : 0;
  return (
    <View style={{ gap: space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="body" color={colors.ink55}>
          Leverage
        </Text>
        <Text variant="cardTitleLg" figure="market">
          {value}×
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Decrease leverage"
          disabled={disabled || value <= 1}
          style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => onChange(clamp(value - 1, max))}
        >
          <Text variant="cardTitle" color={colors.ink55}>
            −
          </Text>
        </Press>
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
            onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1), max))
          }
          style={{ flex: 1, height: 44, justifyContent: 'center' }}
        >
          <View style={{ height: 4, backgroundColor: colors.control, borderRadius: radius.full }}>
            <View
              style={{
                width: `${pct * 100}%`,
                height: 4,
                borderRadius: radius.full,
                backgroundColor: colors.ink,
              }}
            />
          </View>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: Math.max(0, pct * (width - 22)),
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: colors.ink,
            }}
          />
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Increase leverage"
          disabled={disabled || value >= max}
          style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => onChange(clamp(value + 1, max))}
        >
          <Text variant="cardTitle" color={colors.ink55}>
            +
          </Text>
        </Press>
      </View>
      <View style={{ flexDirection: 'row', gap: space.s8 }}>
        {presets.map((p) => (
          <Pill
            key={p}
            label={p === max ? `Max ${p}×` : `${p}×`}
            selected={value === p}
            disabled={disabled}
            style={{ flex: 1 }}
            onPress={() => onChange(p)}
          />
        ))}
      </View>
    </View>
  );
}
