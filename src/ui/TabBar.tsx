/** Four icon-only destinations, retaining the existing capsule, glyphs, tokens and selection motion. */
import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon } from '@/design/Icon';
import { arrival, duration, timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { colors, space } from './tokens';

/** Every destination is selectable; labels remain available to assistive technology. */
export type TabKey = 'home' | 'trade' | 'agent' | 'you';

export const TAB_ORDER: readonly TabKey[] = ['home', 'trade', 'agent', 'you'];

const BAR_H = 60;
const ITEM_H = 50;
/** Where the mark under the open place starts and ends: nothing, to itself. */
const MARK_FROM = 0;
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
function SwapGlyph({ color }: { color: string }) {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24">
      <Path d="M8 19V5M8 5 4.5 8.5M8 5l3.5 3.5" {...stroked(color)} />
      <Path d="M16 5v14m0 0-3.5-3.5M16 19l3.5-3.5" {...stroked(color)} />
    </Svg>
  );
}

/**
 * Chats: a speech bubble with three dots — the agent and your crews live behind it (2026-11-12). The smiling face it
 * used to carry read as a toy on a trading app.
 */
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

export interface TabBarProps {
  active: TabKey | null;
  onHome: () => void;
  onTrade: () => void;
  onAgent: () => void;
  /** Unread count on Chats: new calls from your crews. */
  agentBadge?: string;
  onYou: () => void;
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function TabBar({
  active,
  onHome,
  onTrade,
  onAgent,
  agentBadge,
  onYou,
  hidden = false,
  style,
  testID,
}: TabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const home = active === 'home';
  // The open place is the accent (2026-11-18, purple theme); the rest are the reference's grey.
  const tint = (key: TabKey) => (active === key ? colors.accent : colors.ink55);

  /** The bar's whole height, padding and inset included: how far it moves to be entirely below the screen. */
  const travel = space.s6 + BAR_H + Math.max(insets.bottom, space.s12);
  const y = useSharedValue(hidden ? travel : 0);
  useEffect(() => {
    // The drawer's own curves, so the two move as one: down on its rise, back on its fall; instant under reduced motion.
    // prettier-ignore
    y.value = withTiming(hidden ? travel : 0, hidden ? arrival(duration.enter, reduced) : timing(duration.slow, reduced));
  }, [hidden, travel, reduced, y]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <Animated.View
      testID={testID}
      // Out of view is out of reach: no taps, and nothing for a screen reader to land on behind the drawer.
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[
        {
          paddingHorizontal: space.s16,
          paddingTop: space.s6,
          paddingBottom: Math.max(insets.bottom, space.s12),
          backgroundColor: colors.bg,
          pointerEvents: hidden ? 'none' : 'auto',
        },
        style,
        slide,
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          height: BAR_H,
          paddingHorizontal: space.s6,
          borderRadius: BAR_H / 2,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.hairline,
        }}
      >
        <Item label="Home" place selected={home} onPress={onHome} reduced={reduced}>
          <HomeGlyph color={tint('home')} />
        </Item>
        <Item label="Trade" place selected={active === 'trade'} onPress={onTrade} reduced={reduced}>
          <SwapGlyph color={tint('trade')} />
        </Item>
        <Item
          label="Chats"
          place
          selected={active === 'agent'}
          onPress={onAgent}
          reduced={reduced}
          badge={agentBadge}
        >
          <ChatGlyph color={tint('agent')} />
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
  /* The mark under the selected place. Drawn always and scaled to nothing when it is not this item's turn. */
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
      style={{
        flex: 1,
        height: ITEM_H,
        borderRadius: ITEM_H / 2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {place ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              borderRadius: ITEM_H / 2,
              backgroundColor: colors.chip,
            },
            grows,
          ]}
        />
      ) : null}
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
              borderColor: colors.surfaceAlt,
            }}
          >
            <Text variant="tagSm" color={colors.accentInk}>
              {badge}
            </Text>
          </View>
        ) : null}
      </View>
    </Press>
  );
}
