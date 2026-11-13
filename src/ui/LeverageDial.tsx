/**
 * LeverageDial.tsx — leverage as a knob you turn (2026-11-13).
 *
 * Turn it with a thumb anywhere on the knob: it follows the finger round on the UI thread and stops on the steps of
 * `dial.ts`. Each step ticks; the figures people say out loud (2×, 5×, 10×…) knock harder, and the venue's cap knocks
 * hardest, so 5× can be found without looking. Let go and the knob settles onto its step on the interaction curve.
 *
 * Beside the knob, the screen's own readout: the leverage, and the liquidation price from the live quote at that size.
 * The dial does not estimate anything itself, so between a turn and the next quote the readout says it is waiting.
 *
 * The ring fills from 1× to the chosen step and turns `warn` from 60% of the cap, a caution rather than a P&L colour.
 * Reduced motion: the knob jumps to the finger's step and the settle is instant. − and + step one at a time, and a
 * screen reader adjusts it as one control.
 */
import React, { useEffect, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { detentTap, edgeTap, selectionTick } from './haptics';
import { timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { colors, duration, radius, space } from './tokens';
import { SWEEP, angleOf, fingerAngle, indexAt, indexOfValue, isDetent, leverageSteps, turnBetween } from './dial';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The knob's diameter. */
const D = 92;
const STROKE = 5;
const R = D / 2 - STROKE - 6;
const C = 2 * Math.PI * R;
/** The share of the circle the scale covers. */
const ARC = SWEEP / 360;
/** From this share of the cap the ring turns to caution. */
const CAUTION = 0.6;

export interface LeverageDialProps {
  value: number;
  max: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  /** The screen's readout beside the knob: the liquidation price, the position size. */
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function LeverageDial({ value, max, onChange, disabled = false, children, style }: LeverageDialProps) {
  const reduced = useReducedMotion();
  const steps = useMemo(() => leverageSteps(max), [max]);
  const count = steps.length;
  const index = indexOfValue(value, steps);
  // The knob's angle (degrees from straight up) and where the drag began.
  const rot = useSharedValue(angleOf(index, count));
  const from = useSharedValue(0);
  const startRot = useSharedValue(0);
  const last = useSharedValue(index);
  const settle = timing(duration.fast, reduced);

  // A value set from outside (− / +, a copied call, the cap changing) turns the knob there.
  useEffect(() => {
    last.set(index);
    rot.set(withTiming(angleOf(index, count), settle));
    // `settle` is remade every render with the same contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count]);

  const land = (i: number) => {
    const v = steps[i]!;
    if (i === count - 1 && count > 1) edgeTap();
    else if (isDetent(v, max)) detentTap();
    else selectionTick();
    onChange(v);
  };

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onBegin((e) => {
      from.set(fingerAngle(e.x, e.y, D / 2, D / 2));
      startRot.set(rot.value);
    })
    .onUpdate((e) => {
      const now = fingerAngle(e.x, e.y, D / 2, D / 2);
      const turned = startRot.value + turnBetween(from.value, now);
      // Accumulate the short-way turn so a full lap around the knob keeps counting.
      from.set(now);
      const held = Math.max(-SWEEP / 2, Math.min(SWEEP / 2, turned));
      startRot.set(held);
      rot.set(held);
      const i = indexAt(held, count);
      if (i !== last.value) {
        last.set(i);
        runOnJS(land)(i);
      }
    })
    .onFinalize(() => {
      rot.set(withTiming(angleOf(last.value, count), settle));
    });

  const knob = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const fill = useAnimatedProps(() => {
    const share = (rot.value + SWEEP / 2) / SWEEP;
    return {
      strokeDashoffset: C - C * ARC * Math.max(0, Math.min(1, share)),
      stroke: interpolateColor(share, [CAUTION - 0.05, CAUTION], [colors.ink, colors.warn]),
    };
  });

  const ticks = useMemo(
    () =>
      steps.map((v, i) => {
        const a = ((angleOf(i, count) - 90) * Math.PI) / 180;
        const big = isDetent(v, max);
        const r1 = D / 2 - 2;
        const r2 = r1 - (big ? 5 : 3);
        return { key: v, x1: D / 2 + r1 * Math.cos(a), y1: D / 2 + r1 * Math.sin(a), x2: D / 2 + r2 * Math.cos(a), y2: D / 2 + r2 * Math.sin(a), big };
      }),
    [steps, count, max],
  );

  const step = (by: 1 | -1) => {
    const i = Math.max(0, Math.min(count - 1, index + by));
    if (i !== index) land(i);
  };

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s14 }, style]}>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Leverage"
          accessibilityValue={{ min: 1, max: steps[count - 1], now: steps[index], text: `${steps[index]} times` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => !disabled && step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          style={{ width: D, height: D, opacity: disabled ? 0.45 : 1 }}
        >
          <Svg width={D} height={D}>
            {ticks.map((t) => (
              <Line
                key={t.key}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.big ? colors.ink55 : colors.ink28}
                strokeWidth={t.big ? 1.6 : 1}
                strokeLinecap="round"
              />
            ))}
            <G rotation={135} origin={`${D / 2}, ${D / 2}`}>
              <Circle
                cx={D / 2}
                cy={D / 2}
                r={R}
                fill="none"
                stroke={colors.control}
                strokeWidth={STROKE}
                strokeLinecap="round"
                strokeDasharray={[C * ARC, C]}
              />
              <AnimatedCircle
                cx={D / 2}
                cy={D / 2}
                r={R}
                fill="none"
                strokeWidth={STROKE}
                strokeLinecap="round"
                strokeDasharray={[C, C]}
                animatedProps={fill}
              />
            </G>
          </Svg>
          {/* The knob's face, turning with it: a raised disc with one notch at the pointer. */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                left: STROKE + 12,
                top: STROKE + 12,
                width: D - (STROKE + 12) * 2,
                height: D - (STROKE + 12) * 2,
                borderRadius: radius.full,
                backgroundColor: colors.control,
                borderWidth: 1,
                borderColor: colors.ghostBorder,
                alignItems: 'center',
              },
              knob,
            ]}
          >
            <View style={{ width: 6, height: 6, marginTop: 4, borderRadius: 3, backgroundColor: colors.ink }} />
          </Animated.View>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="control" figure="market">{`${steps[index]}×`}</Text>
          </View>
        </View>
      </GestureDetector>
      <View style={{ flex: 1, gap: space.s2 }}>{children}</View>
      <View style={{ gap: space.s4 }}>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Increase leverage"
          disabled={disabled || index >= count - 1}
          onPress={() => step(1)}
          style={stepButton(disabled || index >= count - 1)}
        >
          <Text variant="cardTitle" color={colors.ink70}>
            +
          </Text>
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Decrease leverage"
          disabled={disabled || index <= 0}
          onPress={() => step(-1)}
          style={stepButton(disabled || index <= 0)}
        >
          <Text variant="cardTitle" color={colors.ink70}>
            −
          </Text>
        </Press>
      </View>
    </View>
  );
}

const stepButton = (off: boolean): ViewStyle => ({
  width: 44,
  height: 40,
  borderRadius: radius.tile,
  backgroundColor: colors.control,
  alignItems: 'center',
  justifyContent: 'center',
  opacity: off ? 0.4 : 1,
});
