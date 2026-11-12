/**
 * Toast — the app's one pop-up for "that worked" and "that did not": a card that drops in under the status bar, says one
 * line (and an optional second), and leaves on its own after a few seconds or on a tap.
 *
 * `toast.success / .error / .info` can be called from anywhere — a screen, a sheet, a data layer — without a hook. One
 * toast shows at a time; a new one replaces the last, because a stack of notices is a wall of text again.
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { Icon, type IconName } from '@/design/Icon';
import { successTap, warningTap } from './haptics';
import { arrival, timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { colors, duration, radius, space } from './tokens';

type Tone = 'success' | 'error' | 'info';
type ToastItem = {
  id: number;
  tone: Tone;
  title: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
};

const HOLD_MS = 3200;
let next = 1;

const useToasts = create<{
  current: ToastItem | null;
  show: (t: Omit<ToastItem, 'id'>) => void;
  hide: () => void;
}>((set) => ({
  current: null,
  show: (t) => set({ current: { ...t, id: next++ } }),
  hide: () => set({ current: null }),
}));

function show(tone: Tone, title: string, detail?: string, action?: ToastItem['action']) {
  if (tone === 'success') successTap();
  if (tone === 'error') warningTap();
  useToasts.getState().show({ tone, title, detail, action });
}

export const toast = {
  success: (title: string, detail?: string, action?: ToastItem['action']) =>
    show('success', title, detail, action),
  error: (title: string, detail?: string, action?: ToastItem['action']) =>
    show('error', title, detail, action),
  info: (title: string, detail?: string, action?: ToastItem['action']) =>
    show('info', title, detail, action),
  hide: () => useToasts.getState().hide(),
};

const ICON: Record<Tone, IconName> = { success: 'check', error: 'close', info: 'bell' };

/** Mount once, at the root, above every screen and sheet's host. */
export function ToastHost() {
  const current = useToasts((s) => s.current);
  const hide = useToasts((s) => s.hide);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const y = useSharedValue(-140);

  useEffect(() => {
    if (!current) return;
    y.value = -140;
    y.value = withTiming(0, arrival(duration.enter, reduced));
    const t = setTimeout(() => {
      y.value = withTiming(-140, timing(duration.slow, reduced));
      setTimeout(hide, reduced ? 0 : duration.slow);
    }, HOLD_MS);
    return () => clearTimeout(t);
  }, [current, hide, reduced, y]);

  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!current) return null;
  const tint =
    current.tone === 'success' ? colors.up : current.tone === 'error' ? colors.down : colors.accent;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: 'absolute',
          left: space.s12,
          right: space.s12,
          top: insets.top + space.s6,
          zIndex: 1000,
        },
        slide,
      ]}
    >
      <Press
        accessibilityRole="alert"
        accessibilityLabel={`${current.title}${current.detail ? `. ${current.detail}` : ''}`}
        onPress={hide}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s12,
          paddingHorizontal: space.s14,
          paddingVertical: space.s12,
          borderRadius: radius.card,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.cardBorder,
          boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor:
              current.tone === 'success'
                ? colors.upBg
                : current.tone === 'error'
                  ? colors.downBg
                  : colors.neutralBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={ICON[current.tone]} size={16} color={tint} strokeWidth={2.6} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="rowPrimary" numberOfLines={1}>
            {current.title}
          </Text>
          {current.detail ? (
            <Text variant="secondarySm" color={colors.ink55} numberOfLines={2}>
              {current.detail}
            </Text>
          ) : null}
        </View>
        {current.action ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel={current.action.label}
            hitHeight={44}
            onPress={() => {
              current.action!.onPress();
              hide();
            }}
          >
            <Text variant="control" color={colors.accent}>
              {current.action.label}
            </Text>
          </Press>
        ) : null}
      </Press>
    </Animated.View>
  );
}
