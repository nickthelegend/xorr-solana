/**
 * The desktop web app's parts (2026-11-13): text in the desktop scale, a pointer-aware pressable with hover and a
 * tooltip, panels, tab strips, buttons, a sortable table, and the designed empty, loading and error states every panel
 * uses. Built on the phone's primitives (`Press`, `Text`, `Placeholder`, `InlineError`) so the press feedback, the
 * hidden-balance masking and the classified error sentences stay one implementation.
 *
 * Hover lives here and not in `src/ui`: the phone has no hover (`Press.tsx`), and the desktop is the one surface with a
 * pointer.
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Icon, type IconName } from '@/design/Icon';
import { InlineError, Placeholder, Press, Text, colors, pnlTone, type PressProps } from '@/ui';
import type { FigureKind } from '@/ui/mask';
import { wcolor, wradius, wsize, wspace, wtype, type WRole } from './theme';

/* ------------------------------------------------------------------ text */

export function WText({
  role = 'body',
  color,
  style,
  children,
  numberOfLines,
  align,
  figure,
  selectable,
  accessibilityRole,
}: {
  role?: WRole;
  color?: string;
  style?: StyleProp<TextStyle>;
  children?: React.ReactNode;
  numberOfLines?: number;
  align?: TextStyle['textAlign'];
  figure?: FigureKind | null;
  selectable?: boolean;
  accessibilityRole?: 'header' | 'text' | 'alert';
}) {
  return (
    <Text
      variant="body"
      color={color ?? colors.ink}
      align={align}
      numberOfLines={numberOfLines}
      figure={figure}
      selectable={selectable}
      accessibilityRole={accessibilityRole}
      maxFontSizeMultiplier={1.2}
      style={[wtype[role], style]}
    >
      {children}
    </Text>
  );
}

/* ------------------------------------------------------------------ pointer */

type HoverProps = Omit<PressProps, 'children' | 'style'> & {
  style?: StyleProp<ViewStyle>;
  hoverStyle?: StyleProp<ViewStyle>;
  /** A short label shown beside the control while the pointer rests on it. */
  tooltip?: string;
  tooltipSide?: 'top' | 'bottom' | 'right' | 'left';
  children?: React.ReactNode | ((hovered: boolean) => React.ReactNode);
};

/** A `Press` that knows when the pointer is over it: a wash on hover, an optional tooltip, the focus ring from CSS. */
export function Hoverable({
  style,
  hoverStyle,
  tooltip,
  tooltipSide = 'bottom',
  children,
  disabled,
  ...rest
}: HoverProps) {
  const [hovered, setHovered] = useState(false);
  const on = hovered && !disabled;
  return (
    <Press
      {...rest}
      disabled={disabled}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[
        style,
        on ? (hoverStyle ?? { backgroundColor: wcolor.hover }) : null,
        disabled ? { opacity: 0.45 } : null,
      ]}
    >
      {typeof children === 'function' ? children(on) : children}
      {tooltip && on ? <Tooltip text={tooltip} side={tooltipSide} /> : null}
    </Press>
  );
}

function Tooltip({ text, side }: { text: string; side: 'top' | 'bottom' | 'right' | 'left' }) {
  const place: ViewStyle =
    side === 'right'
      ? { left: '100%', top: '50%', marginLeft: wspace.x2, transform: [{ translateY: -12 }] }
      : side === 'left'
        ? { right: '100%', top: '50%', marginRight: wspace.x2, transform: [{ translateY: -12 }] }
        : side === 'top'
          ? { bottom: '100%', marginBottom: wspace.x2, alignSelf: 'center' }
          : { top: '100%', marginTop: wspace.x2, alignSelf: 'center' };
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          position: 'absolute',
          zIndex: 50,
          paddingHorizontal: wspace.x2,
          height: 24,
          justifyContent: 'center',
          borderRadius: wradius.chip,
          backgroundColor: colors.control,
          borderWidth: 1,
          borderColor: wcolor.borderStrong,
        },
        place,
      ]}
    >
      <WText
        role="micro"
        color={colors.ink}
        numberOfLines={1}
        style={{ whiteSpace: 'nowrap' } as TextStyle}
      >
        {text}
      </WText>
    </View>
  );
}

/* ------------------------------------------------------------------ containers */

/** A desktop panel: the app's surface, the 1px card border, an optional header with a title and controls. */
export function Panel({
  title,
  right,
  children,
  style,
  bodyStyle,
  flush = false,
  testID,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  bodyStyle?: StyleProp<ViewStyle>;
  /** No inner padding: a table or a chart that runs to the panel's edge. */
  flush?: boolean;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: wcolor.panel,
          borderRadius: wradius.panel,
          borderWidth: 1,
          borderColor: wcolor.border,
          overflow: 'hidden',
          minWidth: 0,
        },
        style,
      ]}
    >
      {title || right ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x3,
            minHeight: 44,
            paddingHorizontal: wspace.x4,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            {typeof title === 'string' ? (
              <WText role="h2" numberOfLines={1} accessibilityRole="header">
                {title}
              </WText>
            ) : (
              title
            )}
          </View>
          {right}
        </View>
      ) : null}
      <View style={[{ flex: 1, minHeight: 0 }, flush ? null : { padding: wspace.x4 }, bodyStyle]}>
        {children}
      </View>
    </View>
  );
}

/** A page body that scrolls, with the desktop gutters. */
export function Page({
  children,
  gap = wspace.x5,
  maxWidth = 1480,
}: {
  children: React.ReactNode;
  gap?: number;
  maxWidth?: number;
}) {
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        padding: wspace.x6,
        paddingBottom: wspace.x8 * 2,
        gap,
        width: '100%',
        maxWidth,
        alignSelf: 'center',
      }}
    >
      {children}
    </ScrollView>
  );
}

/** A page's title row: the name, one line on what it is for, and the page's own controls at the right. */
export function PageHead({
  title,
  sub,
  right,
  back,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
  /** A link back to the page this one sits under, drawn before the title. */
  back?: { label: string; onPress: () => void };
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: wspace.x4 }}>
      <View style={{ flex: 1, minWidth: 0, gap: wspace.x1 }}>
        {back ? (
          <Hoverable
            accessibilityRole="link"
            accessibilityLabel={`Back to ${back.label}`}
            onPress={back.onPress}
            hoverStyle={{ opacity: 0.8 }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
          >
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Icon name="chevron" size={11} color={colors.ink45} strokeWidth={2.2} />
            </View>
            <WText role="smallStrong" color={colors.ink45}>
              {back.label}
            </WText>
          </Hoverable>
        ) : null}
        <WText role="title" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30 }} numberOfLines={1}>
          {title}
        </WText>
        {sub ? (
          <WText role="body" color={colors.ink50}>
            {sub}
          </WText>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/* ------------------------------------------------------------------ controls */

export type TabItem<T extends string> = { value: T; label: string; count?: number };

/**
 * Tabs in a track: the selected one is a raised chip, white on dark (the product's selection rule). `boxed` is the
 * range control's tighter square-cornered form.
 */
export function TabStrip<T extends string>({
  tabs,
  value,
  onChange,
  boxed = false,
  label,
  style,
}: {
  tabs: readonly TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  boxed?: boolean;
  /** What the group chooses, for a screen reader. */
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  const h = boxed ? wsize.controlSm : 30;
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 2,
          padding: 3,
          borderRadius: boxed ? wradius.control : wradius.full,
          backgroundColor: colors.inputBg,
          borderWidth: 1,
          borderColor: colors.inputBorder,
        },
        style,
      ]}
    >
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <Hoverable
            key={t.value}
            accessibilityRole="tab"
            accessibilityLabel={t.count != null ? `${t.label}, ${t.count}` : t.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t.value)}
            hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
            style={{
              height: h,
              paddingHorizontal: boxed ? wspace.x2 + 2 : wspace.x3,
              borderRadius: boxed ? wradius.chip : wradius.full,
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x1 + 2,
              backgroundColor: on ? colors.control : 'transparent',
              borderWidth: 1,
              borderColor: on ? wcolor.borderStrong : 'transparent',
            }}
          >
            <WText role={boxed ? 'smallStrong' : 'nav'} color={on ? colors.ink : colors.ink55}>
              {t.label}
            </WText>
            {t.count != null && t.count > 0 ? (
              <View
                style={{
                  minWidth: 18,
                  height: 16,
                  paddingHorizontal: 4,
                  borderRadius: 8,
                  backgroundColor: on ? wcolor.selected : wcolor.hover,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <WText role="micro" color={colors.ink70}>
                  {t.count}
                </WText>
              </View>
            ) : null}
          </Hoverable>
        );
      })}
    </View>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'long' | 'short';

/** A desktop button: 32px, pointer-sized. Long and short are the two sides of a trade, the only green and red here. */
export function Btn({
  label,
  onPress,
  variant = 'secondary',
  icon,
  disabled,
  loading,
  tooltip,
  style,
  accessibilityLabel,
  size = 'md',
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  tooltip?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  testID?: string;
}) {
  const skin: Record<BtnVariant, { bg: string; fg: string; border: string; hover: string }> = {
    primary: {
      bg: colors.accent,
      fg: colors.accentInk,
      border: colors.accent,
      hover: colors.accent,
    },
    secondary: {
      bg: colors.control,
      fg: colors.ink,
      border: wcolor.borderStrong,
      hover: colors.controlPress,
    },
    ghost: { bg: 'transparent', fg: colors.ink70, border: 'transparent', hover: wcolor.hover },
    long: { bg: colors.up, fg: colors.upInk, border: colors.up, hover: colors.up },
    short: { bg: colors.down, fg: colors.accentInk, border: colors.down, hover: colors.down },
  };
  const s = skin[variant];
  const h = size === 'sm' ? wsize.controlSm : size === 'lg' ? 40 : wsize.control;
  return (
    <Hoverable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      tooltip={tooltip}
      hoverStyle={{
        backgroundColor: s.hover,
        opacity: variant === 'primary' || variant === 'long' || variant === 'short' ? 0.92 : 1,
      }}
      style={[
        {
          height: h,
          paddingHorizontal: size === 'sm' ? wspace.x2 + 2 : wspace.x3 + 2,
          borderRadius: wradius.control,
          backgroundColor: s.bg,
          borderWidth: 1,
          borderColor: s.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: wspace.x2,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={s.fg} />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 13 : 15} color={s.fg} />
      ) : null}
      <WText role={size === 'lg' ? 'bodyStrong' : 'smallStrong'} color={s.fg} numberOfLines={1}>
        {label}
      </WText>
    </Hoverable>
  );
}

/** A square icon control with a tooltip, for toolbars and the top bar. */
export function IconBtn({
  icon,
  label,
  onPress,
  badge,
  active = false,
  size = wsize.control,
  tooltipSide = 'bottom',
  testID,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  badge?: number;
  active?: boolean;
  size?: number;
  tooltipSide?: 'top' | 'bottom' | 'right' | 'left';
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Hoverable
      testID={testID}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      tooltip={label}
      tooltipSide={tooltipSide}
      style={{
        width: size,
        height: size,
        borderRadius: wradius.control,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? wcolor.selected : 'transparent',
      }}
    >
      <Icon name={icon} size={17} color={active ? colors.ink : colors.ink65} />
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 3,
            right: 3,
            minWidth: 15,
            height: 15,
            paddingHorizontal: 3,
            borderRadius: 8,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
            borderColor: wcolor.page,
          }}
        >
          <WText role="micro" color={colors.accentInk} style={{ fontSize: 9, lineHeight: 11 }}>
            {badge > 99 ? '99+' : String(badge)}
          </WText>
        </View>
      ) : null}
    </Hoverable>
  );
}

/** A small label chip. `live` is the brand mint (a connection), never a profit. */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'warn' | 'brand' | 'live' | 'accent' | 'up' | 'down';
}) {
  const t = {
    neutral: [colors.neutralBg, colors.ink70],
    warn: [colors.warnBg, colors.warn],
    brand: [wcolor.brandSoft, colors.brandLavender],
    live: [wcolor.liveSoft, colors.brandMint],
    accent: [wcolor.accentSoft, colors.accent],
    up: [colors.upBg, colors.up],
    down: [colors.downBg, colors.down],
  }[tone];
  return (
    <View
      style={{
        height: 18,
        paddingHorizontal: 6,
        borderRadius: wradius.chip,
        backgroundColor: t[0],
        justifyContent: 'center',
        alignSelf: 'flex-start',
      }}
    >
      <WText
        role="micro"
        color={t[1]}
        numberOfLines={1}
        style={{ fontSize: 10.5, letterSpacing: 0.2 }}
      >
        {label}
      </WText>
    </View>
  );
}

/** An on/off switch at pointer size. The track is the accent when on; the label is for a screen reader. */
export function WSwitch({
  value,
  onChange,
  label,
  disabled,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Hoverable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      hoverStyle={{ opacity: 0.9 }}
      style={{
        width: 36,
        height: 20,
        borderRadius: 10,
        padding: 2,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
        backgroundColor: value ? colors.accent : colors.control,
        borderWidth: 1,
        borderColor: value ? colors.accent : wcolor.borderStrong,
      }}
    >
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: 7,
          backgroundColor: value ? colors.accentInk : colors.ink55,
        }}
      />
    </Hoverable>
  );
}

/** A keyboard hint: "⌘K" is spelled "Ctrl K" off a Mac. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        height: 18,
        minWidth: 18,
        paddingHorizontal: 5,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: wcolor.borderStrong,
        backgroundColor: colors.inputBg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <WText role="micro" color={colors.ink55} style={{ fontSize: 10 }}>
        {children}
      </WText>
    </View>
  );
}

/** The colour of a signed move: green up, red down, grey flat. The sign is always in the text beside it too. */
export function deltaColor(v: number | null | undefined): string {
  if (v == null) return colors.ink45;
  const t = pnlTone(v);
  return t === 'up' ? colors.up : t === 'down' ? colors.down : colors.ink55;
}

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
export const modKey = isMac ? 'Cmd' : 'Ctrl';

/* ------------------------------------------------------------------ states */

/** An empty panel: an icon in a ring, one line that says what is not here, and the next thing to do. */
export function WEmpty({
  icon = 'grid',
  title,
  body,
  action,
  compact = false,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void; icon?: IconName };
  compact?: boolean;
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        gap: wspace.x2 + 2,
        paddingVertical: compact ? wspace.x5 : wspace.x8 + wspace.x4,
        paddingHorizontal: wspace.x5,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: wcolor.borderStrong,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={17} color={colors.ink55} />
      </View>
      <WText role="bodyStrong" align="center">
        {title}
      </WText>
      {body ? (
        <WText role="small" color={colors.ink50} align="center" style={{ maxWidth: 360 }}>
          {body}
        </WText>
      ) : null}
      {action ? (
        <Btn
          label={action.label}
          icon={action.icon}
          onPress={action.onPress}
          size="sm"
          style={{ marginTop: wspace.x1 }}
        />
      ) : null}
    </View>
  );
}

/** A failed read inside a panel: the classified one-line reason with a retry, centred in the space the data would take. */
export function WError({
  error,
  onRetry,
  label,
  compact = false,
}: {
  error: Error;
  onRetry?: () => void;
  label?: string;
  compact?: boolean;
}) {
  return (
    <View
      style={{
        justifyContent: 'center',
        paddingVertical: compact ? wspace.x2 : wspace.x6,
        paddingHorizontal: wspace.x2,
      }}
    >
      <InlineError error={error} onRetry={onRetry} label={label} />
    </View>
  );
}

/** Rows of skeleton while a table loads: the shape of what is coming, never a spinner in an empty box. */
export function SkeletonRows({
  count = 6,
  height = wsize.row,
  gap = 6,
}: {
  count?: number;
  height?: number;
  gap?: number;
}) {
  return (
    <View
      style={{ gap, padding: wspace.x3 }}
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
    >
      {Array.from({ length: count }, (_, i) => (
        <Placeholder key={i} height={height - gap} width={`${100 - ((i * 13) % 30)}%`} />
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ table */

export type Column<T> = {
  key: string;
  label: string;
  /** A fixed width, or a share of what is left. */
  width?: number;
  flex?: number;
  align?: 'left' | 'right';
  /** Present when the column sorts; compares two rows ascending. */
  sort?: (a: T, b: T) => number;
  render: (row: T, index: number) => React.ReactNode;
};

/**
 * A dense table with sortable columns. Click a heading to sort by it, again to reverse; the heading says which way. The
 * header stays put while the rows scroll.
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  onRowPress,
  rowLabel,
  initialSort,
  rowHeight = wsize.row + 6,
  empty,
  scroll = true,
  selectedKey,
  testID,
}: {
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  onRowPress?: (row: T) => void;
  rowLabel?: (row: T) => string;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  rowHeight?: number;
  empty?: React.ReactNode;
  scroll?: boolean;
  selectedKey?: string;
  testID?: string;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | undefined>(initialSort);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const out = rows.slice().sort(col.sort);
    return sort!.dir === 'desc' ? out.reverse() : out;
  }, [rows, sort, columns]);
  const cell = (c: Column<T>): ViewStyle => ({
    ...(c.width != null ? { width: c.width } : { flex: c.flex ?? 1 }),
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: c.align === 'right' ? 'flex-end' : 'flex-start',
  });
  const body = (
    <>
      {sorted.map((row, i) => {
        const k = rowKey(row, i);
        const inner = columns.map((c) => (
          <View key={c.key} style={cell(c)}>
            {c.render(row, i)}
          </View>
        ));
        const rowStyle: ViewStyle = {
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x3,
          height: rowHeight,
          paddingHorizontal: wspace.x4,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
          backgroundColor: selectedKey === k ? wcolor.selected : 'transparent',
        };
        return onRowPress ? (
          <Hoverable
            key={k}
            accessibilityRole="button"
            accessibilityLabel={rowLabel?.(row) ?? `Row ${i + 1}`}
            onPress={() => onRowPress(row)}
            style={rowStyle}
          >
            {inner}
          </Hoverable>
        ) : (
          <View key={k} style={rowStyle}>
            {inner}
          </View>
        );
      })}
    </>
  );
  return (
    <View testID={testID} style={{ flex: scroll ? 1 : undefined, minHeight: 0 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x3,
          height: 32,
          paddingHorizontal: wspace.x4,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        {columns.map((c) => {
          const active = sort?.key === c.key;
          const head = (
            <WText role="label" color={active ? colors.ink70 : colors.ink40} numberOfLines={1}>
              {c.label}
            </WText>
          );
          return (
            <View key={c.key} style={cell(c)}>
              {c.sort ? (
                <Hoverable
                  accessibilityRole="button"
                  accessibilityLabel={`Sort by ${c.label}${active ? (sort!.dir === 'asc' ? ', ascending' : ', descending') : ''}`}
                  onPress={() =>
                    setSort(
                      active
                        ? { key: c.key, dir: sort!.dir === 'asc' ? 'desc' : 'asc' }
                        : { key: c.key, dir: 'desc' },
                    )
                  }
                  hoverStyle={{ opacity: 1 }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                    height: 24,
                    borderRadius: 4,
                  }}
                >
                  {(h) => (
                    <>
                      {c.align === 'right' ? (
                        <SortGlyph active={active} dir={sort?.dir} hovered={h} />
                      ) : null}
                      {head}
                      {c.align === 'right' ? null : (
                        <SortGlyph active={active} dir={sort?.dir} hovered={h} />
                      )}
                    </>
                  )}
                </Hoverable>
              ) : (
                head
              )}
            </View>
          );
        })}
      </View>
      {rows.length === 0 ? (
        (empty ?? null)
      ) : scroll ? (
        <ScrollView style={{ flex: 1 }}>{body}</ScrollView>
      ) : (
        body
      )}
    </View>
  );
}

function SortGlyph({
  active,
  dir,
  hovered,
}: {
  active: boolean;
  dir?: 'asc' | 'desc';
  hovered: boolean;
}) {
  if (!active && !hovered) return <View style={{ width: 10 }} />;
  return (
    <View
      style={{
        width: 10,
        alignItems: 'center',
        transform: [{ rotate: !active || dir === 'desc' ? '90deg' : '-90deg' }],
      }}
    >
      <Icon
        name="chevron"
        size={10}
        color={active ? colors.ink70 : colors.ink38}
        strokeWidth={2.4}
      />
    </View>
  );
}
