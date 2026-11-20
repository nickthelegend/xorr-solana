/**
 * PullToFind.tsx — pull a screen down past its top to open search (2026-11-13; Clashy's hold, 2026-11-20).
 *
 * Nick asked for Clashy's pull search: the pill reads "Pull down to search", fills lavender and reads "Hold to search"
 * once the pull is far enough, and search opens after a short hold there (`HOLD_MS`) with the finger still down. Letting
 * go while it is lit opens it too; letting go short of it cancels.
 *
 * A scroll view whose overscroll at the top reveals a search pill. The pill grows into view with the pull on the UI
 * thread; past `THRESHOLD` it fills and the phone ticks once. The pill is a picture of the gesture, hidden from screen
 * readers: the screen keeps its own search button, so the same search is one tap away for anyone who never pulls.
 *
 * No animation of its own: every frame of it is the finger’s position, read in the scroll handler. Reduced motion changes
 * nothing that moves on its own, because nothing here does.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { View, type ScrollViewProps } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Icon } from '@/design/Icon';
import { selectionTick } from './haptics';
import { Text } from './Text';
import { colors, radius, size, space } from './tokens';

/** How far past the top, in points, a pull must reach to open search. */
export const THRESHOLD = 84;
const PILL_H = 44;
/** How long the lit pill must be held before search opens by itself (Clashy's 380 ms). */
const HOLD_MS = 380;

export interface PullToFindProps extends Omit<ScrollViewProps, 'onScroll' | 'onScrollEndDrag'> {
  onOpen: () => void;
  children: React.ReactNode;
}

export function PullToFind({ onOpen, children, ...rest }: PullToFindProps) {
  const pull = useSharedValue(0);
  const armed = useSharedValue(0);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);

  const cancelHold = useCallback(() => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  }, []);
  const lit = useCallback(() => {
    selectionTick();
    cancelHold();
    hold.current = setTimeout(() => {
      hold.current = null;
      fired.current = true;
      onOpen();
    }, HOLD_MS);
  }, [cancelHold, onOpen]);
  const released = useCallback(
    (wasLit: boolean) => {
      cancelHold();
      if (wasLit && !fired.current) onOpen();
      fired.current = false;
    },
    [cancelHold, onOpen],
  );
  useEffect(() => cancelHold, [cancelHold]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const p = Math.max(0, -e.contentOffset.y);
      pull.set(p);
      const now = p >= THRESHOLD ? 1 : 0;
      if (now !== armed.value) {
        armed.set(now);
        runOnJS(now === 1 ? lit : cancelHold)();
      }
    },
    onEndDrag: () => {
      const wasLit = armed.value === 1;
      armed.set(0);
      runOnJS(released)(wasLit);
    },
  });

  const pill = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [8, THRESHOLD * 0.6], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: Math.max(0, pull.value - PILL_H) / 2 },
      { scale: interpolate(pull.value, [0, THRESHOLD], [0.86, 1], Extrapolation.CLAMP) },
    ],
    backgroundColor: interpolateColor(armed.value, [0, 1], [colors.control, colors.accent]),
  }));
  const idle = useAnimatedStyle(() => ({ opacity: 1 - armed.value }));
  const ready = useAnimatedStyle(() => ({ opacity: armed.value }));

  return (
    <View style={{ flex: 1 }}>
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, right: 0, top: space.s4, alignItems: 'center' }}
      >
        <Animated.View style={[{ borderRadius: radius.full, height: PILL_H }, pill]}>
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{
              height: PILL_H,
              justifyContent: 'center',
              paddingHorizontal: space.s18,
              minWidth: size.hit * 4,
            }}
          >
            <Animated.View
              style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }, idle]}
            >
              <Icon name="search" size={16} color={colors.ink70} />
              <Text variant="control" color={colors.ink70}>
                Pull down to search
              </Text>
            </Animated.View>
            <Animated.View
              style={[
                {
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: space.s8,
                },
                ready,
              ]}
            >
              <Icon name="search" size={16} color={colors.accentInk} />
              <Text variant="control" color={colors.accentInk}>
                Hold to search
              </Text>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
      <Animated.ScrollView
        {...rest}
        onScroll={onScroll}
        scrollEventThrottle={16}
        alwaysBounceVertical
      >
        {children}
      </Animated.ScrollView>
    </View>
  );
}
