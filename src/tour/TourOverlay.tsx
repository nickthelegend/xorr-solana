/**
 * The guided walkthrough (2026-11-20): the screen dims, one thing at a time is lit with a lavender ring, and a small
 * card beside it says what it is in one line. Next moves on (switching tabs when the next thing lives elsewhere), Back
 * goes back, Skip ends it, and the last step's button is "Let's go". Finishing or skipping remembers that this phone
 * has seen it; You → "Take the tour" plays it again.
 *
 * The lit area follows the thing as it is on screen when its step opens (measured, not assumed). A step whose thing is
 * not on screen is passed over rather than lighting empty space. Nothing loops (motion.ts); under reduced motion the
 * light jumps instead of gliding.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { markTourSeen } from '@/home/tour';
import { permissionUnasked } from '@/notifications';
import { Press, Text, alpha, colors, radius, space } from '@/ui';
import { selectionTick } from '@/ui/haptics';
import { useReducedMotion } from '@/ui/motion';
import { TOUR_STEPS } from './steps';
import { measureTarget, useTour, type TourRect } from './store';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Room around the lit thing, so the ring does not sit on its edge. */
const PAD = 6;
/** The tab bar's height above the home indicator (TabBar.tsx: 6 above a 60 pill). */
const TAB_BAR = 66;
const GLIDE_MS = 320;
const CARD_GAP = 14;
const CARET = 12;

export function TourOverlay() {
  const active = useTour((s) => s.active);
  return active ? <TourLayer /> : null;
}

function TourLayer() {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const step = useTour((s) => s.step);
  const next = useTour((s) => s.next);
  const back = useTour((s) => s.back);
  const stop = useTour((s) => s.stop);
  const current = TOUR_STEPS[step]!;
  const last = step === TOUR_STEPS.length - 1;
  const onRoute = pathname === current.route;
  const [hole, setHole] = useState<TourRect | null>(null);
  const direction = useRef<1 | -1>(1);

  const hx = useSharedValue(W / 2);
  const hy = useSharedValue(H / 2);
  const hw = useSharedValue(0);
  const hh = useSharedValue(0);
  const hr = useSharedValue(20);
  const shown = useSharedValue(0);
  const cardIn = useSharedValue(0);

  const finish = useCallback(async () => {
    stop();
    await markTourSeen();
    if (pathname !== '/') router.navigate('/');
    if (await permissionUnasked()) router.push('/notify');
  }, [stop, pathname, router]);

  // The overlay fades in once.
  useEffect(() => {
    shown.value = withTiming(1, { duration: reduced ? 0 : 220 });
  }, [reduced, shown]);

  // Each step runs on its own tab: move there first. A screen shown as a sheet is drawn by iOS above this layer, so any
  // open sheet or pushed screen is closed first, back to the tabs.
  useEffect(() => {
    if (onRoute) return;
    if (router.canDismiss()) router.dismissAll();
    router.navigate(current.route);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find the step's thing on screen once it has stopped moving (screens rise in), then light it.
  useEffect(() => {
    if (!onRoute) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    let previous: TourRect | null = null;
    cardIn.value = 0;
    const visible = (r: TourRect): TourRect | null => {
      const top = insets.top + 4;
      const bottom = current.target.startsWith('tab-')
        ? H
        : H - TAB_BAR - Math.max(insets.bottom, space.s12);
      const y0 = Math.max(r.y, top);
      const y1 = Math.min(r.y + r.height, bottom);
      if (y1 - y0 < Math.min(40, r.height * 0.5)) return null;
      return { x: r.x - PAD, y: y0 - PAD, width: r.width + PAD * 2, height: y1 - y0 + PAD * 2 };
    };
    const light = (r: TourRect) => {
      const glide = { duration: reduced ? 0 : GLIDE_MS, easing: Easing.out(Easing.cubic) };
      hx.value = withTiming(r.x, glide);
      hy.value = withTiming(r.y, glide);
      hw.value = withTiming(r.width, glide);
      hh.value = withTiming(r.height, glide);
      hr.value = withTiming(current.radius ?? radius.card, glide);
      setHole(r);
      cardIn.value = withTiming(1, {
        duration: reduced ? 0 : 260,
        easing: Easing.out(Easing.cubic),
      });
      AccessibilityInfo.announceForAccessibility(`${current.title}. ${current.body}`);
    };
    const passOver = () => {
      if (direction.current > 0) {
        if (last) void finish();
        else next();
      } else if (step > 0) back();
      else next();
    };
    const tick = async () => {
      const measured = await measureTarget(current.target);
      if (!alive) return;
      const r = measured ? visible(measured) : null;
      const settled =
        r &&
        previous &&
        Math.abs(r.x - previous.x) < 1 &&
        Math.abs(r.y - previous.y) < 1 &&
        Math.abs(r.height - previous.height) < 1;
      if (settled) return light(r);
      previous = r;
      if (Date.now() - startedAt > 3000) return r ? light(r) : passOver();
      timer = setTimeout(() => void tick(), 120);
    };
    timer = setTimeout(() => void tick(), 80);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [step, onRoute]); // eslint-disable-line react-hooks/exhaustive-deps

  const dim = useAnimatedProps(() => {
    const x = hx.value;
    const y = hy.value;
    const w = hw.value;
    const h = hh.value;
    const r = Math.max(0, Math.min(hr.value, w / 2, h / 2));
    return {
      d:
        `M0 0H${W}V${H}H0Z ` +
        `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
        `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}` +
        `A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
    };
  });
  const layer = useAnimatedStyle(() => ({ opacity: shown.value }));
  const ring = useAnimatedStyle(() => ({
    left: hx.value,
    top: hy.value,
    width: hw.value,
    height: hh.value,
    borderRadius: hr.value,
    opacity: hw.value > 0 ? 1 : 0,
  }));
  const glow = useAnimatedStyle(() => ({
    left: hx.value - 6,
    top: hy.value - 6,
    width: hw.value + 12,
    height: hh.value + 12,
    borderRadius: hr.value + 6,
    opacity: hw.value > 0 ? 0.35 : 0,
  }));

  // The card goes under the lit thing when there is room, else over it, with a caret pointing at it.
  const below = hole
    ? H - (hole.y + hole.height) - insets.bottom >= 210 || H - (hole.y + hole.height) > hole.y
    : true;
  const cardWidth = W - space.gutter * 2;
  const caretLeft = hole
    ? Math.min(
        Math.max(hole.x + hole.width / 2 - space.gutter - CARET / 2, 22),
        cardWidth - 22 - CARET,
      )
    : 0;
  const card = useAnimatedStyle(() => ({
    opacity: cardIn.value,
    transform: [{ translateY: (1 - cardIn.value) * (below ? 8 : -8) }],
  }));

  const onNext = () => {
    selectionTick();
    direction.current = 1;
    if (last) void finish();
    else next();
  };
  const onBack = () => {
    selectionTick();
    direction.current = -1;
    back();
  };

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }, layer]}
      accessibilityViewIsModal
      // Every touch stays with the walkthrough while it is up; the screen under it is only to be looked at.
      onStartShouldSetResponder={() => true}
    >
      <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
        <AnimatedPath animatedProps={dim} fill="#000000" fillOpacity={0.74} fillRule="evenodd" />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderColor: alpha(colors.accent, 0.5) }, glow]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderColor: colors.accent }, ring]}
      />

      {hole ? (
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: space.gutter,
              width: cardWidth,
              borderRadius: 22,
              backgroundColor: colors.ink,
              padding: space.s16,
              paddingTop: space.s14,
              gap: space.s6,
            },
            below ? { top: hole.y + hole.height + CARD_GAP } : { bottom: H - hole.y + CARD_GAP },
            card,
          ]}
        >
          <View
            style={{
              position: 'absolute',
              left: caretLeft,
              width: CARET,
              height: CARET,
              backgroundColor: colors.ink,
              borderRadius: 2,
              transform: [{ rotate: '45deg' }],
              ...(below ? { top: -CARET / 2 + 1 } : { bottom: -CARET / 2 + 1 }),
            }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              variant="label"
              color={alpha(colors.bg, 0.5)}
              style={{ flex: 1, fontVariant: ['tabular-nums'] }}
            >
              {`${step + 1} of ${TOUR_STEPS.length}`}
            </Text>
            {last ? null : (
              <Press
                accessibilityRole="button"
                accessibilityLabel="Skip the tour"
                onPress={() => void finish()}
                hitHeight={44}
                hitWidth={64}
              >
                <Text variant="label" color={alpha(colors.bg, 0.6)}>
                  Skip
                </Text>
              </Press>
            )}
          </View>
          <Text variant="section" color={colors.bg}>
            {current.title}
          </Text>
          <Text variant="body" color={alpha(colors.bg, 0.66)}>
            {current.body}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: space.s8,
              marginTop: space.s10,
            }}
          >
            {step > 0 ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={onBack}
                style={{
                  height: 44,
                  paddingHorizontal: space.s16,
                  borderRadius: radius.full,
                  justifyContent: 'center',
                }}
              >
                <Text variant="button" color={alpha(colors.bg, 0.7)}>
                  Back
                </Text>
              </Press>
            ) : null}
            <Press
              accessibilityRole="button"
              accessibilityLabel={last ? "Let's go" : 'Next'}
              onPress={onNext}
              style={{
                height: 44,
                minWidth: 104,
                paddingHorizontal: space.s20,
                borderRadius: radius.full,
                backgroundColor: last ? colors.accent : colors.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="button" color={last ? colors.accentInk : colors.ink}>
                {last ? 'Let’s go' : 'Next'}
              </Text>
            </Press>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 2 },
});
