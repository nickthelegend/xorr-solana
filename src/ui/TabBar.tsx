/** Four icon-only destinations, retaining the existing capsule, glyphs, tokens and selection motion. */
import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { Icon } from '@/design/Icon';
import { arrival, duration, timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { colors, space } from './tokens';

/** Every destination is selectable; labels remain available to assistive technology. */
export type TabKey = 'home' | 'trade' | 'agent' | 'you';

export const TAB_ORDER: readonly TabKey[] = ['home', 'trade', 'agent', 'you'];

const BAR_H = 54;
const ITEM_H = 50;
/** The mark under the open place starts from nothing and grows to its size. */
const MARK_FROM = 0;
const MARK = 4;
/** Where the mark under the open place starts and ends: nothing, to itself. */
const GLYPH = 26;
const STROKE = 2.1;
const BADGE_H = 17;

/** The house, solid, with its door cut out. */
function HomeGlyph({ color }: { color: string }) {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24">
      <Path
        d="M3 10.5 L12 3.5 L21 10.5 V20 a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z M9.75 21v-5.25h4.5V21Z"
        fill={color}
        fillRule="evenodd"
        stroke={color}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const stroked = (color: string) =>
  ({
    stroke: color,
    strokeWidth: STROKE,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  }) as const;

/** Two arrows passing each other: one token for another. */
function ChatGlyph({ color }: { color: string }) {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24">
      <Path
        d="M21 11.5c0 4.14-4.03 7.5-9 7.5a10.5 10.5 0 0 1-2.6-.32L4.5 20.5l1.2-3.2A7.02 7.02 0 0 1 3 11.5C3 7.36 7.03 4 12 4s9 3.36 9 7.5Z"
        {...stroked(color)}
      />
      <Circle cx={8.2} cy={11.5} r={1.15} fill={color} />
      <Circle cx={12} cy={11.5} r={1.15} fill={color} />
      <Circle cx={15.8} cy={11.5} r={1.15} fill={color} />
    </Svg>
  );
}

/** The X of the wordmark, in white on the raised centre square, with the mint point. Traced from `XorrMark`. */
const X_BARS = [
  '19.5,25.5 30.1,25.5 47.8,43.3 47.8,48 41.9,48',
  '69.8,25.5 80.4,25.5 57.8,48 51.9,48 51.9,43.3',
  '41.9,51.9 47.8,51.9 47.8,56.5 30.6,73.1 20.3,73.1',
  '51.9,51.9 57.8,51.9 78.5,73.1 68.4,73.1 51.9,56.5',
] as const;
function XGlyph() {
  return (
    <Svg width={30} height={30} viewBox="15 18 72 60">
      {X_BARS.map((points) => (
        <Polygon key={points} points={points} fill={colors.ink} />
      ))}
      <Circle cx={81.4} cy={68.3} r={4.2} fill={colors.brandMint} />
    </Svg>
  );
}

/** The raised centre: Trade, the thing XORR is for, as a lit square rather than one icon among four. */
const CENTER_W = 56;
const CENTER_H = 42;
const CENTER_R = 14;

export interface TabBarProps {
  active: TabKey | null;
  onHome: () => void;
  onTrade: () => void;
  onAgent: () => void;
  /** Unread count on Chats: new calls from your crews. */
  agentBadge?: string;
  onYou: () => void;
  /** The Discover deck: an action beside the places, not a place of its own. */
  onDeck?: () => void;
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The tab bar (2026-11-18): flat black across the whole width under a hairline, icons only, and Trade raised in the
 * middle as the X on the action blue. Home and Chats to its left; the Discover deck and You to its right.
 */
export function TabBar({
  active,
  onHome,
  onTrade,
  onAgent,
  agentBadge,
  onYou,
  onDeck,
  hidden = false,
  style,
  testID,
}: TabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const tint = (key: TabKey) => (active === key ? colors.ink : colors.ink38);

  /** The bar's whole height, padding and inset included: how far it moves to be entirely below the screen. */
  const travel = BAR_H + Math.max(insets.bottom, space.s12);
  const y = useSharedValue(hidden ? travel : 0);
  useEffect(() => {
    y.value = withTiming(hidden ? travel : 0, hidden ? arrival(duration.enter, reduced) : timing(duration.slow, reduced));
  }, [hidden, travel, reduced, y]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[
        {
          paddingTop: space.s4,
          paddingBottom: Math.max(insets.bottom - space.s8, space.s8),
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: colors.hairlineStrong,
          pointerEvents: hidden ? 'none' : 'auto',
        },
        style,
        slide,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', height: BAR_H }}>
        <Item label="Home" place selected={active === 'home'} onPress={onHome} reduced={reduced}>
          <HomeGlyph color={tint('home')} />
        </Item>
        <Item label="Chats" place selected={active === 'agent'} onPress={onAgent} badge={agentBadge} reduced={reduced}>
          <ChatGlyph color={tint('agent')} />
        </Item>
        <Press
          onPress={onTrade}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === 'trade' }}
          aria-selected={active === 'trade'}
          accessibilityLabel="Trade"
          hitHeight={ITEM_H}
          style={{
            width: CENTER_W,
            height: CENTER_H,
            borderRadius: CENTER_R,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: active === 'trade' ? 1 : 0.92,
          }}
        >
          <XGlyph />
        </Press>
        <Item label="Discover deck" onPress={onDeck ?? onTrade} reduced={reduced}>
          <Icon name="cards" size={GLYPH} color={colors.ink38} />
        </Item>
        <Item label="You" place selected={active === 'you'} onPress={onYou} reduced={reduced}>
          <Icon name="assets" size={GLYPH} color={tint('you')} />
        </Item>
      </View>
    </Animated.View>
  );
}

function Item({
  label,
  place = false,
  selected = false,
  badge,
  reduced = false,
  onPress,
  children,
}: {
  /** Not drawn: the name a screen reader says for the glyph. */
  label: string;
  /** A place is a tab and can be the selected one; an action is a button. */
  place?: boolean;
  selected?: boolean;
  badge?: string;
  /** The OS setting, from the bar: the mark is simply there or not, with no growth. */
  reduced?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  /* The mark under the selected place: a dot that grows in under the icon and shrinks away when another is chosen. */
  const mark = useSharedValue(selected ? 1 : MARK_FROM);
  useEffect(() => {
    mark.value = withTiming(selected ? 1 : MARK_FROM, timing(duration.fast, reduced));
  }, [selected, reduced, mark]);
  const grows = useAnimatedStyle(() => ({ transform: [{ scale: mark.value }] }));
  return (
    <Press
      onPress={onPress}
      accessibilityRole={place ? 'tab' : 'button'}
      accessibilityState={place ? { selected } : undefined}
      /*
       * `aria-selected` IS valid on `role="tab"` — and React Native Web still does not emit it,
       * so the bar announced its tab with no current one. Added explicitly.
       */
      aria-selected={place ? selected : undefined}
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      hitHeight={ITEM_H}
      style={{ width: CENTER_W, height: ITEM_H, alignItems: 'center', justifyContent: 'center' }}
    >
      <View>
        {children}
        {badge ? (
          <View
            style={{
              position: 'absolute',
              top: -5,
              left: GLYPH - 8,
              minWidth: BADGE_H,
              height: BADGE_H,
              paddingHorizontal: space.s4,
              borderRadius: BADGE_H / 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.accent,
              borderWidth: 2,
              borderColor: colors.bg,
            }}
          >
            <Text variant="tagSm" color={colors.ink}>
              {badge}
            </Text>
          </View>
        ) : null}
      </View>
      {place ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              bottom: space.s2,
              width: MARK,
              height: MARK,
              borderRadius: MARK / 2,
              backgroundColor: colors.ink,
            },
            grows,
          ]}
        />
      ) : null}
    </Press>
  );
}
