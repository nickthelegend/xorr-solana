/** A labelled amount field for the Strategy Market's forms: filled, never outlined, with its caption under it. */
import React from 'react';
import { TextInput, View } from 'react-native';
import { Text, border, colors, radius, size, space, typeScale } from '@/ui';

const input = [
  typeScale.bodyLg,
  border.input,
  {
    color: colors.ink,
    backgroundColor: colors.inputBg,
    borderRadius: radius.tile,
    paddingHorizontal: space.s14,
    minHeight: size.hit + 4,
  },
];

export function AmountField({
  label,
  value,
  onChange,
  placeholder,
  caption,
  unit = 'USDC',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  caption?: string;
  unit?: string;
}) {
  return (
    <View style={{ gap: space.s6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="secondary" color={colors.ink55}>
          {label}
        </Text>
        <Text variant="secondarySm" color={colors.ink45}>
          {unit}
        </Text>
      </View>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))}
        placeholder={placeholder}
        placeholderTextColor={colors.ink38}
        keyboardType="decimal-pad"
        inputMode="decimal"
        style={input}
      />
      {caption ? (
        <Text variant="footnote" color={colors.ink45}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

export const textInputStyle = input;
