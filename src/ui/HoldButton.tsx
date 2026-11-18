/**
 * HoldButton.tsx — the stop, which asks to be held (FEATURES.md #3).
 *
 * design.md §5's destructive button — #EF3B36 under white, on the pill radius — filling from the left while a finger
 * stays on it, and committing at 600 ms with one heavy tap. Lifted sooner, the fill runs back and nothing is sent. Why a
 * hold, and why only where one is possible, is `holdToCommit.ts`; this file is the gesture and the drawing.
 *
 * The fill is the hold's clock drawn, so it is linear and reaches the end at the moment the commit happens (motion.ts,
 * HOLD). Under reduced motion it is simply full while the press is down, and the press is still held for the commit.
 * The label never moves.
 *
 * Only the stop asks for a hold. Resume, Reconnect and a grant stay `Button` taps.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Press } from './Press';
import { Text } from './Text';
import { chargeTap, heavyTap } from './haptics';
import { HOLD_IDLE, HOLD_MS, holdRemaining, holdStep, type HoldEvent, type HoldState } from './holdToCommit';
import { duration, holdFill, timing, useReducedMotion } from './motion';
import { alpha, colors, radius, size, space } from './tokens';

/** The fill: the button's own red, deepened, so the white label keeps its contrast as the fill passes under it. */
const FILL = alpha(colors.bg, 0.24);

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
/** The charge ring beside the label: its size, stroke and circumference. */
const RING = 22;
const RING_STROKE = 2.5;
const RING_R = (RING - RING_STROKE) / 2;
const RING_C = 2 * Math.PI * RING_R;
/** The two beats of the ramp, as shares of the hold; the commit's heavy tap is the third. */
const RAMP = [1 / 3, 2 / 3] as const;

export interface HoldButtonProps {
  label: string;
  /**
   * Runs when the hold completes, or on the one activation a screen reader, a key or a switch makes. May return a
   * promise; nothing commits again until it settles.
   */
  onCommit: () => void | Promise<unknown>;
  /** What a screen reader says after the label: the gesture, e.g. "Hold to stop". */
  accessibilityHint?: string;
  /** In flight: presses are refused and a spinner shows. */
  loading?: boolean;
  disabled?: boolean;
  /** §5: 52–56. The stop is the tall one. */
  height?: number;
  /**
   * The order commit's hold (2026-11-13): a ring beside the label charges with the hold, and the phone beats twice on
   * the way (light, then medium) before the commit's heavy tap, so the finger feels the order getting closer to sent.
   * Under reduced motion the ring is full at once and the beats still come: they are timing, not movement.
   */
  ramp?: boolean;
  /**
   * `stop` (the default) is the red of a kill switch. `accent` is a commitment that is not a stop (2026-11-18): the
   * lavender primary with deep ink on it, the way every other primary action in the purple theme reads.
   */
  tone?: 'stop' | 'accent';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Whether a screen reader is on, where that can be known.
 *
 * On the web it cannot: react-native-web answers `true` for every visitor. Believing it would turn every click into a
 * commit and leave the hold nowhere a mouse is. There the press says instead — a key never starts a hold
 * (`pressedByKey`), and an assistive click arrives with no press before it, which commits (`holdToCommit.ts`).
 */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (alive) setOn(enabled);
    });
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return on;
}

/** A press made with Enter or Space: react-native-web passes the key event as the press's own. */
function pressedByKey(event: GestureResponderEvent): boolean {
  return typeof (event.nativeEvent as unknown as { key?: unknown }).key === 'string';
}

export function HoldButton({
  label,
  onCommit,
  accessibilityHint,
  loading = false,
  disabled = false,
  height = size.buttonLg,
  ramp = false,
  tone = 'stop',
  style,
  testID,
}: HoldButtonProps) {
  const reduced = useReducedMotion();
  const screenReader = useScreenReader();
  const off = disabled || loading;
  const fill = useSharedValue(0);
  const machine = useRef<HoldState>(HOLD_IDLE);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const beats = useRef<ReturnType<typeof setTimeout>[]>([]);
  // The handler and the motion setting as of the latest render, for a timer an earlier render armed.
  const latest = useRef({ onCommit, reduced, ramp });
  useEffect(() => {
    latest.current = { onCommit, reduced, ramp };
  }, [onCommit, reduced, ramp]);

  const send = useCallback(
    function send(event: HoldEvent): void {
      const before = machine.current;
      const { state, commit } = holdStep(before, event);
      machine.current = state;
      const stillness = latest.current.reduced;

      if (state.phase === 'holding') {
        if (before.phase !== 'holding') {
          fill.value = withTiming(1, holdFill(stillness));
          if (latest.current.ramp) beats.current = RAMP.map((share, i) => setTimeout(() => chargeTap(i), share * HOLD_MS));
        }
        // Armed as the hold begins, and again when the timer fired a moment early.
        if ((before.phase !== 'holding' || event.type === 'elapsed') && 'at' in event) {
          clearTimeout(timer.current);
          timer.current = setTimeout(() => send({ type: 'elapsed', at: Date.now() }), holdRemaining(state, event.at));
        }
      } else if (before.phase === 'holding') {
        clearTimeout(timer.current);
        beats.current.forEach(clearTimeout);
        beats.current = [];
        // Let go too soon, or switched off: the fill runs back, and nothing was sent.
        if (state.phase === 'idle') fill.value = withTiming(0, timing(duration.fast, stillness));
      }

      if (!commit) return;
      heavyTap();
      const result = latest.current.onCommit();
      void Promise.resolve(result).finally(() => {
        machine.current = holdStep(machine.current, { type: 'settled' }).state;
        fill.value = withTiming(0, timing(duration.fast, latest.current.reduced));
      });
    },
    [fill],
  );

  // Switched off mid-hold, the hold ends. And a timer outliving the button commits nothing.
  useEffect(() => {
    if (off) send({ type: 'cancel' });
  }, [off, send]);
  useEffect(() => {
    const pending = timer;
    const pendingBeats = beats;
    return () => {
      clearTimeout(pending.current);
      pendingBeats.current.forEach(clearTimeout);
    };
  }, []);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: RING_C * (1 - fill.value) }));
  const ink = disabled ? colors.ink35 : tone === 'accent' ? colors.accentInk : colors.ink;

  return (
    <Press
      testID={testID}
      disabled={off}
      onPressIn={(event) => send({ type: 'down', at: Date.now(), hold: !screenReader && !pressedByKey(event) })}
      onPressOut={() => send({ type: 'up', at: Date.now() })}
      onPress={() => send({ type: 'activate', at: Date.now() })}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: off, busy: loading }}
      style={[
        {
          height,
          borderRadius: radius.sheet,
          overflow: 'hidden',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.s8,
          paddingHorizontal: space.s20,
          backgroundColor: disabled ? colors.control : tone === 'accent' ? colors.accent : colors.candleDown,
        },
        style,
      ]}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, pointerEvents: 'none' }}>
        <Animated.View style={[{ height: '100%', backgroundColor: FILL }, fillStyle]} />
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={ink} />
      ) : ramp ? (
        <Svg width={RING} height={RING} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke={alpha(colors.bg, 0.25)} strokeWidth={RING_STROKE} />
          <AnimatedCircle
            cx={RING / 2}
            cy={RING / 2}
            r={RING_R}
            fill="none"
            stroke={ink}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={[RING_C, RING_C]}
            animatedProps={ringProps}
          />
        </Svg>
      ) : null}
      <Text variant="button" color={ink} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}
