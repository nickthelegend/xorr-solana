/**
 * ListRow.tsx — the list row, its column header and the section title (`docs/v2/LAYOUT-BLUEPRINT.md` G4, G5, G2).
 *
 * The row is the leaders' row: 64 tall, a 40pt mark (44pt square for meme art), the name at 16/600 over one line of
 * meta at 13, and on the right the figure at 16/600 over a filled change pill. XORR's old row was a 34pt mark, a
 * 14.5 name, 12.5 grey and the change as bare coloured text, which is why its lists read as small and grey.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { FigureKind } from './mask';
import { Press } from './Press';
import { DeltaChip } from './Tag';
import { Price, Text, type PriceTone } from './Text';
import { colors, divider as dividerStyle, size, space } from './tokens';

export interface ListRowProps {
  /** The 40pt round mark (`AssetMark`), or the 44pt square meme art. */
  mark?: React.ReactNode;
  title: string;
  /** At most one `micro` badge after the name: the leverage chip, the safety badge, CALLER. */
  badge?: React.ReactNode;
  /** Line 2: one line of `meta`, truncated. */
  meta?: React.ReactNode;
  /** The right column's figure, at `rowValue`. "—" when there is none. */
  value?: string;
  /** Whose figure it is, for hidden balances. A market price is `market`, and never masked. */
  valueFigure?: FigureKind;
  /** The right column's line 2: the change pill. */
  change?: { label: string; tone: PriceTone } | null;
  /** Anything else under the figure, in place of a change pill. */
  valueMeta?: React.ReactNode;
  /** Outside the right column: the quick-buy square on a meme row. */
  trailing?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** A divider under the row. On by default; the last row of a list can drop it. */
  divider?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function ListRow({
  mark,
  title,
  badge,
  meta,
  value,
  valueFigure = 'market',
  change,
  valueMeta,
  trailing,
  onPress,
  accessibilityLabel,
  divider = true,
  style,
  testID,
}: ListRowProps) {
  const body = (
    <>
      {mark ? <View style={{ marginRight: space.s12 }}>{mark}</View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {badge}
        </View>
        {meta === undefined || meta === null ? null : typeof meta === 'string' ? (
          <Text variant="meta" numberOfLines={1}>
            {meta}
          </Text>
        ) : (
          meta
        )}
      </View>
      {value !== undefined || change || valueMeta ? (
        <View style={{ alignItems: 'flex-end', gap: space.s4, marginLeft: space.s12 }}>
          {value !== undefined ? (
            <Price
              variant="rowValue"
              figure={valueFigure}
              color={value === '—' ? colors.ink55 : undefined}
              numberOfLines={1}
            >
              {value}
            </Price>
          ) : null}
          {change ? <DeltaChip label={change.label} tone={change.tone} style={{ alignSelf: 'flex-end' }} /> : null}
          {valueMeta}
        </View>
      ) : null}
      {trailing ? <View style={{ marginLeft: space.s12 }}>{trailing}</View> : null}
    </>
  );
  const frame: StyleProp<ViewStyle> = [
    { minHeight: size.listRow, flexDirection: 'row', alignItems: 'center', paddingVertical: space.s10 },
    divider ? dividerStyle : null,
    style,
  ];
  if (!onPress) {
    return (
      <View testID={testID} style={frame}>
        {body}
      </View>
    );
  }
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={frame}
    >
      {body}
    </Press>
  );
}

/** G5's change pill, by its blueprint name. Lists and cards only; a detail header uses plain coloured text. */
export const ChangePill = DeltaChip;

/** The column header over a list (Hyperliquid's): 28 tall, `label` in `ink55`. "Name" on the left, "Price · 24h" right. */
export function ColumnHeader({
  left,
  right,
  style,
}: {
  left: string;
  right?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        dividerStyle,
        style,
      ]}
    >
      <Text variant="label">{left}</Text>
      {right ? <Text variant="label">{right}</Text> : null}
    </View>
  );
}

/**
 * A section title, sentence case at the `section` role, in place of a caps eyebrow. `action` is the link at the right
 * end: "See all ›", "Crews ›".
 */
export function SectionHeader({
  title,
  action,
  onAction,
  style,
  testID,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        { minHeight: size.headerButton, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        style,
      ]}
    >
      <Text variant="section" numberOfLines={1} style={{ flexShrink: 1 }}>
        {title}
      </Text>
      {action && onAction ? (
        <Press
          onPress={onAction}
          accessibilityRole="link"
          accessibilityLabel={action}
          hitHeight={size.headerButton}
          testID={testID ? `${testID}-action` : undefined}
        >
          <Text variant="pill" color={colors.accent}>
            {`${action} ›`}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
