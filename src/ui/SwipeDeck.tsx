/**
 * SwipeDeck.tsx — a stack of cards you throw (2026-11-13).
 *
 * The top card follows the finger on the UI thread: it travels, tilts with the throw and lights the label for the way
 * it is headed. Crossing the line ticks once, so the thumb knows before it lets go. Let go past the line, or flick, and
 * the card leaves on the arrival curve and the screen hears which way; let go short and it settles back on the
 * interaction curve. The card underneath rises into place as the top one leaves.
 *
 * What a throw DOES is the screen's. On Discover a right throw opens the order sheet at its review step: the card
 * never trades on its own.
 *
 * The buttons under the deck throw the top card too (`command`), for a screen reader, a switch or a thumb that would
 * rather tap. Under reduced motion a throw is an instant swap and nothing tilts.
 *
 * Motion policy (motion.ts): timings only, no spring. The settle is `duration.base` on the interaction curve; the throw
 * is `duration.slow` on the arrival curve, because it is the card leaving, not a control answering.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { selectionTick } from './haptics';
import { arrival, timing, useReducedMotion } from './motion';
import { Text } from './Text';
import { alpha, colors, duration, radius, space } from './tokens';
import {
  DIRECTION_CODE,
  allowedMask,
  armedAt,
  directionOf,
  releaseAt,
  throwProgress,
  type SwipeDirection,
} from './swipeIntent';

export type { SwipeDirection };

export interface SwipeDeckLabel {
  text: string;
  /** The stamp's ink. Buy and long take the up colour, as their buttons already do; skip and watch stay neutral. */
  color: string;
}

export interface SwipeDeckProps<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  renderCard: (item: T, top: boolean) => React.ReactNode;
  /** Called once the thrown card has left. */
  onSwipe: (item: T, direction: SwipeDirection) => void;
  labels: Partial<Record<SwipeDirection, SwipeDeckLabel>>;
  /**
   * A throw asked for by a button: set a new `{ direction, id }` and the top card leaves that way, exactly as if
   * thrown. `id` makes two taps on the same button two throws.
   */
  command?: { direction: SwipeDirection; id: number } | null;
  height: number;
  style?: StyleProp<ViewStyle>;
}

/** How many cards are drawn: the top one and two behind it. */
const DEPTH = 3;
/** Each card behind steps back this much. */
const STEP_SCALE = 0.05;
const STEP_Y = 22;
/** The tilt at a full throw, in degrees. */
const TILT = 9;

export function SwipeDeck<T>({
  items,
  keyOf,
  renderCard,
  onSwipe,
  labels,
  command,
  height,
  style,
}: SwipeDeckProps<T>) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  // How far the top card is through its throw: the cards behind rise with it.
  const progress = useSharedValue(0);
  const shown = items.slice(0, DEPTH);
  const allowed = useMemo(() => allowedMask(Object.keys(labels) as SwipeDirection[]), [labels]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View style={[{ height }, style]} onLayout={onLayout}>
      {width > 0
        ? shown
            .map((item, depth) => (
              <SwipeCard
                key={keyOf(item)}
                depth={depth}
                width={width}
                height={height}
                progress={progress}
                allowed={allowed}
                reduced={reduced}
                labels={labels}
                command={depth === 0 ? command : null}
                onGone={(direction) => {
                  progress.set(0);
                  onSwipe(item, direction);
                }}
              >
                {renderCard(item, depth === 0)}
              </SwipeCard>
            ))
            .reverse()
        : null}
    </View>
  );
}

function SwipeCard({
  depth,
  width,
  height,
  progress,
  allowed,
  reduced,
  labels,
  command,
  onGone,
  children,
}: {
  depth: number;
  width: number;
  height: number;
  progress: SharedValue<number>;
  allowed: number;
  reduced: boolean;
  labels: Partial<Record<SwipeDirection, SwipeDeckLabel>>;
  command?: { direction: SwipeDirection; id: number } | null;
  onGone: (direction: SwipeDirection) => void;
  children: React.ReactNode;
}) {
  const top = depth === 0;
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const armed = useSharedValue(0);
  // Configs made here, on the JS thread: a worklet cannot call `timing` or `arrival`.
  const settle = timing(duration.base, reduced);
  const away = arrival(duration.slow, reduced);
  const far = width * 1.6;
  const gone = (code: number) => {
    const d = directionOf(code);
    if (d) onGone(d);
  };

  const throwCard = (code: number) => {
    'worklet';
    armed.value = code;
    progress.set(withTiming(1, away));
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) runOnJS(gone)(code);
    };
    if (code === DIRECTION_CODE.up) {
      x.value = withTiming(x.value * 0.4, away);
      y.value = withTiming(-height * 1.4, away, done);
    } else {
      y.value = withTiming(y.value, away);
      x.value = withTiming(code === DIRECTION_CODE.right ? far : -far, away, done);
    }
  };

  const pan = Gesture.Pan()
    .enabled(top)
    .onUpdate((e) => {
      x.value = e.translationX;
      // Down is not a direction: the card gives a little, then stops.
      y.value = e.translationY > 0 ? e.translationY * 0.2 : e.translationY;
      progress.set(throwProgress(x.value, y.value, width));
      const code = armedAt(x.value, y.value, width, allowed);
      if (code !== armed.value) {
        armed.value = code;
        if (code !== 0) runOnJS(selectionTick)();
      }
    })
    .onEnd((e) => {
      const code = releaseAt(x.value, y.value, e.velocityX, e.velocityY, width, allowed);
      if (code !== 0) {
        throwCard(code);
      } else {
        armed.value = 0;
        x.value = withTiming(0, settle);
        y.value = withTiming(0, settle);
        progress.set(withTiming(0, settle));
      }
    });

  // A button's throw: the same leave, started from the JS thread.
  const asked = command && top ? command.id : null;
  useEffect(() => {
    if (asked === null || !command) return;
    selectionTick();
    const code = DIRECTION_CODE[command.direction];
    if (code === undefined) return;
    runOnUI(throwCard)(code);
    // Only a new command throws; the card's own values are stable for its life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const cardStyle = useAnimatedStyle(() => {
    if (top) {
      const tilt = reduced ? 0 : interpolate(x.value, [-width, 0, width], [-TILT, 0, TILT], Extrapolation.CLAMP);
      return {
        transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${tilt}deg` }],
      };
    }
    // A card behind steps forward one place as the top card's throw completes.
    const place = Math.max(0, depth - progress.value);
    return {
      transform: [{ translateY: place * STEP_Y }, { scale: 1 - place * STEP_SCALE }],
      opacity: depth >= 2 ? 1 - (place - 1) * 0.6 : 1,
    };
  });

  // Each stamp shows for the way the card is pointing, growing with the throw and full once it would go. The shared
  // values are read in each style's own body, so each one is a declared input of its mapper.
  const rightStamp = useAnimatedStyle(() => ({
    opacity: stampOpacity(DIRECTION_CODE.right, top, armed.value, progress.value, x.value, y.value),
  }));
  const leftStamp = useAnimatedStyle(() => ({
    opacity: stampOpacity(DIRECTION_CODE.left, top, armed.value, progress.value, x.value, y.value),
  }));
  const upStamp = useAnimatedStyle(() => ({
    opacity: stampOpacity(DIRECTION_CODE.up, top, armed.value, progress.value, x.value, y.value),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { borderRadius: radius.panelXl, overflow: 'hidden' }, cardStyle]}
        pointerEvents={top ? 'auto' : 'none'}
        accessibilityElementsHidden={!top}
        importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
      >
        {children}
        {top ? (
          <>
            {labels.right ? <Stamp label={labels.right} style={[styles.left, rightStamp]} angle={-12} /> : null}
            {labels.left ? <Stamp label={labels.left} style={[styles.right, leftStamp]} angle={12} /> : null}
            {labels.up ? <Stamp label={labels.up} style={[styles.bottom, upStamp]} angle={0} /> : null}
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** A stamp is full while its direction is armed, and grows toward 0.6 while the card merely points that way. */
function stampOpacity(code: number, top: boolean, armed: number, progress: number, x: number, y: number): number {
  'worklet';
  if (!top) return 0;
  if (armed === code) return 1;
  const pointing =
    Math.abs(x) >= -y ? (x > 0 ? DIRECTION_CODE.right : DIRECTION_CODE.left) : DIRECTION_CODE.up;
  return pointing === code ? Math.min(0.6, progress * 0.6) : 0;
}

function Stamp({
  label,
  style,
  angle,
}: {
  label: SwipeDeckLabel;
  style: React.ComponentProps<typeof Animated.View>['style'];
  angle: number;
}) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.stamp,
        { borderColor: label.color, backgroundColor: alpha(colors.bg, 0.55), transform: [{ rotate: `${angle}deg` }] },
        style,
      ]}
    >
      <Text variant="cardTitleLg" color={label.color}>
        {label.text.toUpperCase()}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: {
    position: 'absolute',
    borderWidth: 3,
    borderRadius: radius.tile,
    paddingHorizontal: space.s12,
    paddingVertical: space.s4,
  },
  left: { top: space.s26, left: space.s20 },
  right: { top: space.s26, right: space.s20 },
  bottom: { bottom: space.s26, alignSelf: 'center' },
});
