/**
 * Sanctum's detail-screen blocks (2026-11-19, PROTOTYPE on mono-proto), for every screen past the three tabs, so a
 * deposit, an asset page and a strategy page read as one app with Home.
 *
 *   Panel       one grey card (`surfaceAlt`, radius 24): Sanctum's "Fundamental profile", optionally headed by a mark,
 *               a title and one grey line, with an action on the right;
 *   PanelRow    inside a Panel: a grey label on the left, its value on the right, in ink, green or red, optionally
 *               behind a status mark (Sanctum's "Accounted for" / "Undisclosed");
 *   StatPanel   Sanctum's "Valuation" card: a small grey label, one big figure, a grey caption;
 *   AmountHero  the withdraw screen: one centred big figure over its units, nothing else around it;
 *   ArtHero     the reward and security sheets: art, a title and one line, for an empty or a finished state.
 *
 * Cards are one level deep (never a Panel in a Panel), there are no borders, and green and red stay for numbers.
 *
 * `plain` (2026-11-20, Home's look on every other phone screen): no grey card. The title becomes a section heading
 * and the PanelRows inside become Home's roomy rows on black, 56 tall with a thin divider under each.
 */
import React, { createContext, useContext } from 'react';
import { Image, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, type IconName } from '@/design/Icon';
import { Float } from './Float';
import { GlassIcon, type GlassIconName } from './GlassIcon';
import { Press } from './Press';
import { RollingNumber } from './RollingNumber';
import { SplitFigure, Text } from './Text';
import { colors, divider, radius, size, space } from './tokens';

export type PanelTone = 'ink' | 'up' | 'down' | 'muted' | 'accent';

/**
 * A row icon's glass twin (2026-11-19, src/ui/GlassIcon.tsx): a PanelRow given one of these line icons draws the 3D glass
 * object instead, so every link list in the app carries the same art as You and Settings. Icons without a twin stay line.
 */
const GLASS_TWIN: Partial<Record<IconName, GlassIconName>> = {
  shield: 'shield',
  bell: 'bell',
  gear: 'gear',
  key: 'key',
  document: 'document',
  pie: 'pie',
  star: 'star',
  starFilled: 'star',
  history: 'clock',
  chat: 'chat',
  compass: 'compass',
  warning: 'warning',
  grid: 'grid',
  device: 'device',
  pulse: 'pulse',
  target: 'gauge',
  sparkle: 'gem',
  eye: 'lifebuoy',
};
/** Whether the rows are inside a `plain` Panel: roomy, on black, with a divider under each. */
const PlainContext = createContext(false);

const toneColor = (tone: PanelTone = 'ink') =>
  tone === 'up' ? colors.up : tone === 'down' ? colors.down : tone === 'muted' ? colors.ink55 : tone === 'accent' ? colors.accent : colors.ink;

export function Panel({
  title,
  sub,
  mark,
  action,
  children,
  padding = space.s16,
  plain = false,
  style,
  testID,
}: {
  title?: string;
  sub?: string;
  /** A logo, an icon circle or an avatar beside the title. */
  mark?: React.ReactNode;
  action?: { label: string; onPress: () => void };
  children?: React.ReactNode;
  padding?: number;
  /** Home's look: no card, a section heading, and roomy rows on black with thin dividers. */
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const head = title || mark;
  if (plain) {
    return (
      <PlainContext.Provider value>
        <View testID={testID} style={[{ paddingTop: space.s8 }, style]}>
          {head ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: size.headerButton }}>
              {mark}
              <View style={{ flex: 1, minWidth: 0 }}>
                {title ? (
                  <Text variant="section" numberOfLines={1}>
                    {title}
                  </Text>
                ) : null}
                {sub ? (
                  <Text variant="meta" numberOfLines={1}>
                    {sub}
                  </Text>
                ) : null}
              </View>
              {action ? (
                <Press accessibilityRole="button" accessibilityLabel={action.label} hitHeight={size.hit} onPress={action.onPress}>
                  <Text variant="pill" color={colors.accent}>
                    {action.label}
                  </Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {children}
        </View>
      </PlainContext.Provider>
    );
  }
  return (
    <View testID={testID} style={[{ backgroundColor: colors.surfaceAlt, borderRadius: radius.panelLg, padding }, style]}>
      {head ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, marginBottom: children ? space.s8 : 0 }}>
          {mark}
          <View style={{ flex: 1, minWidth: 0 }}>
            {title ? (
              <Text variant="rowTitle" numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            {sub ? (
              <Text variant="meta" numberOfLines={1}>
                {sub}
              </Text>
            ) : null}
          </View>
          {action ? (
            <Press accessibilityRole="button" accessibilityLabel={action.label} hitHeight={size.hit} onPress={action.onPress}>
              <Text variant="pill" color={colors.accent}>
                {action.label}
              </Text>
            </Press>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A 32pt round icon on the control grey, the mark a Panel title or a PanelRow carries. */
export function PanelIcon({ name, tone = 'ink', size: s = 32 }: { name: IconName; tone?: PanelTone; size?: number }) {
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={Math.round(s * 0.5)} color={toneColor(tone)} />
    </View>
  );
}

export function PanelRow({
  label,
  value,
  tone,
  status,
  icon,
  mark,
  onPress,
  testID,
}: {
  label: string;
  value?: React.ReactNode;
  tone?: PanelTone;
  /** A small mark before the value: ok (green tick), warn (amber dot), bad (red cross). */
  status?: 'ok' | 'warn' | 'bad';
  /** An icon before the label, for a row that leads somewhere (settings, links). */
  icon?: IconName;
  /** A real mark before the label in place of an icon: a logo, a wallet's identity mark. */
  mark?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
}) {
  const plain = useContext(PlainContext);
  const body = (
    <View
      style={[
        { minHeight: plain ? 56 : 40, flexDirection: 'row', alignItems: 'center', gap: plain ? space.s12 : space.s10 },
        plain ? divider : null,
      ]}
    >
      {mark ?? (icon ? GLASS_TWIN[icon] ? <GlassIcon name={GLASS_TWIN[icon]!} size={plain ? 30 : 26} /> : <Icon name={icon} size={18} color={colors.ink55} /> : null)}
      <Text
        variant={icon || mark || plain ? 'body' : 'meta'}
        color={icon || mark || (plain && onPress) ? colors.ink : colors.ink55}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {label}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: space.s6, minWidth: 0 }}>
        {status ? (
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              backgroundColor: status === 'ok' ? colors.up : status === 'bad' ? colors.down : colors.warn,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={status === 'ok' ? 'check' : status === 'bad' ? 'close' : 'warning'} size={10} color={colors.bg} strokeWidth={3} />
          </View>
        ) : null}
        {typeof value === 'string' || typeof value === 'number' ? (
          <Text variant="rowValue" color={toneColor(tone)} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
            {value}
          </Text>
        ) : (
          value
        )}
        {onPress ? <Icon name="chevron" size={16} color={colors.ink40} /> : null}
      </View>
    </View>
  );
  return onPress ? (
    <Press testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      {body}
    </Press>
  ) : (
    <View testID={testID}>{body}</View>
  );
}

export function StatPanel({
  label,
  value,
  tone = 'ink',
  caption,
  art,
  rolling = false,
  style,
}: {
  label: string;
  value: string;
  tone?: PanelTone;
  caption?: string;
  /** A small piece of the app's art in the top-right corner (Clashy's stat tiles carry one). */
  art?: ImageSourcePropType;
  /**
   * The figure's digits roll in at their true value (`<RollingNumber>`), and hand over when it changes. For a short
   * count or figure — a streak, members, calls — since a rolling figure cannot shrink itself to fit the tile.
   */
  rolling?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.panel, padding: space.s14, gap: space.s2 }, style]}>
      {art ? (
        <Image source={art} style={{ position: 'absolute', right: space.s6, top: space.s6, width: 40, height: 40 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      ) : null}
      <Text variant="meta" numberOfLines={1}>
        {label}
      </Text>
      {rolling ? (
        <RollingNumber value={value} variant="title" color={toneColor(tone)} figure={null} roll />
      ) : (
        <Text variant="title" color={toneColor(tone)} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
      )}
      {caption ? (
        <Text variant="meta" numberOfLines={2}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

/** Two StatPanels side by side. */
export function StatPair({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: space.s10 }}>{children}</View>;
}

export function AmountHero({ figure, sub, testID }: { figure: string; sub?: string; testID?: string }) {
  return (
    <View testID={testID} style={{ alignItems: 'center', paddingVertical: space.s24, gap: space.s6 }}>
      <SplitFigure variant="amount">{figure}</SplitFigure>
      {sub ? (
        <Text variant="meta" align="center">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export function ArtHero({
  art,
  title,
  line,
  children,
}: {
  art: ImageSourcePropType;
  title: string;
  line?: string;
  /** The one action, under the line. */
  children?: React.ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.s24, gap: space.s10 }}>
      {/* The hero art drifts (`<Float>`): this is a screen with nothing in it yet, waiting on its one action. */}
      <Float>
        <Image source={art} style={{ width: 168, height: 168 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </Float>
      <Text variant="title" align="center">
        {title}
      </Text>
      {line ? (
        <Text variant="body" color={colors.ink55} align="center" style={{ maxWidth: 300 }}>
          {line}
        </Text>
      ) : null}
      {children ? <View style={{ alignSelf: 'stretch', marginTop: space.s10 }}>{children}</View> : null}
    </View>
  );
}
