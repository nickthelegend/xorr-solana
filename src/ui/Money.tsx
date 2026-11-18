/**
 * Money.tsx — a figure as the screen's hero: the dollars in full ink, the cents dimmed (2026-11-18).
 *
 * `$104.73` reads as `$104` with `.73` a step back, the way the best money apps lead with the number and let the
 * pennies sit behind it. The string is the same one `money`/`price` print everywhere else, so nothing about the value
 * changes, only the weight of its tail. A figure that is the person's own hides with the balances (`own`).
 */
import React from 'react';
import { type StyleProp, type TextStyle } from 'react-native';
import { MASK } from './mask';
import { Text, useBalancesHidden } from './Text';
import { colors } from './tokens';
import type { TypeVariant } from './type';

/** Split a printed figure at its decimal point: `$1,234.56` → [`$1,234`, `.56`]. A figure with no point has no tail. */
export function splitCents(printed: string): [string, string] {
  const i = printed.lastIndexOf('.');
  return i < 0 ? [printed, ''] : [printed.slice(0, i), printed.slice(i)];
}

export function Money({
  text,
  variant = 'heroBalance',
  color = colors.ink,
  tail = colors.ink32,
  own = false,
  style,
  testID,
}: {
  /** The figure as printed by `money`, `price` or `signedMoney`. */
  text: string;
  variant?: TypeVariant;
  color?: string;
  /** The cents' colour. */
  tail?: string;
  /** The person's own money: masked while balances are hidden. */
  own?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const hidden = useBalancesHidden() && own;
  const [head, cents] = splitCents(text);
  return (
    <Text
      testID={testID}
      variant={variant}
      color={color}
      figure={own ? 'own' : 'market'}
      accessibilityLabel={hidden ? 'hidden' : text}
      style={style}
    >
      {hidden ? (
        MASK
      ) : (
        <>
          {head}
          {cents ? <Text variant={variant} color={tail}>{cents}</Text> : null}
        </>
      )}
    </Text>
  );
}
