/** Four icon-only destinations, retaining the existing capsule, glyphs, tokens and selection motion. */
import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { arrival, duration, timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { TourTarget } from '@/tour/TourTarget';
import { Text } from './Text';
import { TabGlyph } from './TabIcons';
import { colors, space } from './tokens';

/** Every destination is selectable; labels remain available to assistive technology. */
export type TabKey = 'home' | 'trade' | 'agent' | 'you';

export const TAB_ORDER: readonly TabKey[] = ['home', 'trade', 'agent', 'you'];

const BAR_H = 60;
const ITEM_H = 50;
/** A walkthrough wrapper takes the item's place in the row: a share of the width at the item's height. */
const TOUR_SLOT = { flex: 1, height: ITEM_H } as const;
/** Where the mark under the open place starts and ends: nothing, to itself. */
const MARK_FROM = 0;
const GLYPH = 26;
const BADGE_H = 17;

export interface TabBarProps {
  active: TabKey | null;
  onHome: () => void;
  onTrade: () => void;
  onAgent: () => void;
  /** Unread count on Chats: new calls from your crews. */
  agentBadge?: string;
  onYou: () => void;
  /** The black round button beside the bar (Sanctum's "+"): the quick actions. */
  onPlus?: () => void;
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
  onPlus,
  hidden = false,
  style,
  testID,
}: TabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const home = active === 'home';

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
      {/*
        PROTOTYPE (mono-proto), after the Sanctum app: three places in a grey pill, the open one on a lighter pill, and
        a separate black round "+" for the quick actions. The wallet ("You") moved to the avatar on Home.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            height: BAR_H,
            paddingHorizontal: space.s6,
            borderRadius: BAR_H / 2,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <Item label="Home" place selected={home} onPress={onHome} reduced={reduced}>
            <TabGlyph name="home" on={home} />
          </Item>
          {/* The guided walkthrough (src/tour) lights these two; the wrappers hold the item's own size. */}
          <TourTarget id="tab-markets" style={TOUR_SLOT}>
            <Item label="Markets" place selected={active === 'trade'} onPress={onTrade} reduced={reduced}>
              <TabGlyph name="markets" on={active === 'trade'} />
            </Item>
          </TourTarget>
          <TourTarget id="tab-agents" style={TOUR_SLOT}>
            <Item
              label="Agents"
              place
              selected={active === 'agent'}
              onPress={onAgent}
              reduced={reduced}
              badge={agentBadge}
            >
              <TabGlyph name="agents" on={active === 'agent'} />
            </Item>
          </TourTarget>
        </View>
        {onPlus ? (
          <TourTarget id="tab-plus">
            <Press
              testID="tab-plus"
              onPress={onPlus}
              accessibilityRole="button"
              accessibilityLabel="Quick actions"
              hitHeight={BAR_H}
              style={{
                width: BAR_H,
                height: BAR_H,
                borderRadius: BAR_H / 2,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Path d="M12 4.5v15M4.5 12h15" stroke={colors.accentInk} strokeWidth={2.6} strokeLinecap="round" />
              </Svg>
            </Press>
          </TourTarget>
        ) : null}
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
