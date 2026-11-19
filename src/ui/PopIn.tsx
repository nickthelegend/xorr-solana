/**
 * PopIn.tsx — a mark settling into place, once.
 *
 * For the marks a person has EARNED or CHOSEN: a medal, a crew's crest, a strategy's verdict, a badge, the avatar they
 * just picked. It fades in while it grows to `POP_PEAK` (1.06) over `duration.base`, then settles back to its own size
 * over `duration.slow`: about 0.43s, once, on mount. Re-key it (`key={choice}`) to pop again for a new choice.
 *
 * The one thing in the app that goes past its final state, and only this far. animations.md's rule 4 bans overshoot
 * because, on a confirmation control, it says the value is still settling. A medal has no value to settle, and it is
 * never a control; what the extra 6% says is "this is yours". Two eased timings, never a spring, never a loop.
 *
 * Never on a figure: a number that grows and shrinks is a number that looks like it changed. Under reduced motion the
 * mark is simply there.
 */
import React, { useEffect } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { arrival, duration, POP_PEAK, STAGGER, timing, useReducedMotion } from './motion';

export interface PopInProps {
  /** Land with the section it sits in: the same index as its `<Rise>`. */
  index?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PopIn({ index = 0, children, style, testID }: PopInProps) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    const beat = reduced ? 0 : index * STAGGER;
    const sys = ReduceMotion.System;
    shown.value = withDelay(beat, withTiming(1, { ...arrival(duration.base, reduced), reduceMotion: sys }), sys);
    scale.value = reduced
      ? 1
      : withDelay(
          beat,
          withSequence(
            withTiming(POP_PEAK, { ...arrival(duration.base, reduced), reduceMotion: sys }),
            withTiming(1, { ...timing(duration.slow, reduced), reduceMotion: sys }),
          ),
          sys,
        );
    // Once, on mount; the reduced setting answering late lands it at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const popping = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View testID={testID} style={[style, popping]}>
      {children}
    </Animated.View>
  );
}
