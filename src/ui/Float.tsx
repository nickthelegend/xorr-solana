/**
 * Float.tsx — hero art, drifting.
 *
 * The art on an empty state or an onboarding card drifts up `FLOAT_TRAVEL` (4pt) and back, `duration.breathe` (3.6s)
 * each way — a 7.2s round trip. On a screen with nothing in it yet, a still picture reads as a screen that has stopped;
 * the drift says the app is alive and waiting, which is the empty state's whole message.
 *
 * The third loop in the app, after the skeleton and a working agent's orb, and it keeps their rules:
 *
 *   - **Art only.** Never a figure, a control or a row: a value that moves is a value that looks like it changed, and a
 *     button that drifts is a target that moves. It is decorative, hidden from a screen reader by the art itself.
 *   - **Slow and small.** 4pt over 3.6s is under 1.2pt a second, too slow for the eye to follow and too small to pull
 *     it back from the words beside it.
 *   - **It stops when it unmounts**, and under reduced motion it never starts — the art is simply still.
 */
import React, { useEffect } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { duration, FLOAT_TRAVEL, timing, useReducedMotion } from './motion';

export interface FloatProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Float({ children, style }: FloatProps) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      cancelAnimation(lift);
      lift.value = 0;
      return;
    }
    lift.value = withRepeat(
      withTiming(1, { ...timing(duration.breathe, reduced), reduceMotion: ReduceMotion.System }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    );
    return () => cancelAnimation(lift);
  }, [reduced, lift]);

  const drifting = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value * FLOAT_TRAVEL }] }));

  return (
    <Animated.View pointerEvents="none" style={[style, drifting]}>
      {children}
    </Animated.View>
  );
}
