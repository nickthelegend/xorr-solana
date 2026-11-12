/**
 * Sheet.tsx — the one bottom sheet every flow opens.
 *
 * A modal card that rises from the bottom edge, with a grabber, a title, an optional close button and an
 * optional sticky footer (the sheet's one action). Drag the header down, tap the scrim, or press back to
 * dismiss — unless `dismissable` is false (a transaction is in flight).
 *
 * Motion follows motion.ts: the rise is an arrival (`duration.enter`, ease-out), the drag-release is an
 * interaction (`duration.slow`), nothing springs, and everything is instant under reduced motion.
 *
 * `InfoSheet` is the home for every paragraph the screens used to carry inline: compliance notices, venue
 * terms, how a number is estimated. A screen shows one short line and an info button; the words live one tap away.
 * `PickerSheet` is a list of options with a check on the chosen one (venue, slippage, cluster).
 */
import React, { useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
import { NavigationContext } from 'expo-router/react-navigation';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/design/Icon';
import { CloseButton } from './IconButton';
import { arrival, timing, useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { selectionTick } from './haptics';
import { colors, divider, duration, radius, size, space } from './tokens';

const SCRIM = 0.62;
/** From this window width up, on the web, the sheet opens as a centred dialog. Matches the desktop app's breakpoint. */
const DIALOG_MIN_WIDTH = 1024;
const DRAG_SLOP = 8;
const DISMISS_AFTER = 110;
const DISMISS_VELOCITY = 900;

export interface SheetProps {
  visible?: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  /** Small line under the title: the asset, the market. */
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
  /** Pinned under the scroll area: the sheet's one action. */
  footer?: React.ReactNode;
  /** False while a transaction is in flight: no drag, no scrim tap, no back. */
  dismissable?: boolean;
  /** Show the close button in the header. Defaults to true when there is a title. */
  closeButton?: boolean;
  /** Body scrolls (default). Off for a sheet that lays out its own list. */
  scroll?: boolean;
  /** Fraction of the window the card may take. */
  maxHeight?: number;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Whether the screen this sheet was opened from is the one in view.
 *
 * A sheet is a native modal, drawn over everything, so a link or a push that opened another screen left the sheet on
 * top of it: the call composer floating over Discover. Outside a screen (the Messages drawer at the root) there is no
 * navigation to follow, and the sheet counts as in view.
 */
function useHostInView(): boolean {
  const navigation = useContext(NavigationContext);
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!navigation) return () => undefined;
      const offFocus = navigation.addListener('focus', changed);
      const offBlur = navigation.addListener('blur', changed);
      return () => {
        offFocus();
        offBlur();
      };
    },
    [navigation],
  );
  const read = useCallback(() => navigation?.isFocused() ?? true, [navigation]);
  return useSyncExternalStore(subscribe, read, read);
}

export function Sheet(props: SheetProps) {
  const inView = useHostInView();
  // Mounted fresh each time it opens, so the rise always starts from the bottom edge. Away while its screen is covered,
  // and back, rising again, when that screen is in view: the screen still holds it open.
  if (props.visible === false || !inView) return null;
  return <SheetBody {...props} />;
}

function SheetBody({
  onClose,
  title,
  subtitle,
  children,
  footer,
  dismissable = true,
  closeButton,
  scroll = true,
  maxHeight = 0.92,
  contentStyle,
  testID,
}: SheetProps) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const travel = height;
  // On a desktop window the sheet is a centred dialog (2026-11-13): a bottom sheet across a laptop screen is a phone
  // gesture with no thumb to make it. Same body, same rise, no grabber.
  const dialog = Platform.OS === 'web' && width >= DIALOG_MIN_WIDTH;
  const y = useSharedValue(travel);
  // Plain objects, built here: a worklet can capture a config but cannot call the JS function that makes one.
  const fallCfg = timing(duration.slow, reduced);

  /* eslint-disable react-hooks/immutability -- shared values are UI-thread mutable by design */
  useEffect(() => {
    y.value = withTiming(0, arrival(duration.enter, reduced));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    if (!dismissable) return;
    y.value = withTiming(travel, fallCfg);
    setTimeout(onClose, reduced ? 0 : duration.slow);
  }

  // Escape closes the dialog on a desktop window, as the scrim does (2026-11-13).
  useEffect(() => {
    if (!dialog || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog, dismissable]);

  const drag = Gesture.Pan()
    .enabled(dismissable)
    .activeOffsetY(DRAG_SLOP)
    .failOffsetX([-DRAG_SLOP, DRAG_SLOP])
    .onUpdate((e) => {
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > DISMISS_AFTER || e.velocityY > DISMISS_VELOCITY) {
        y.value = withTiming(travel, fallCfg);
        runOnJS(onClose)();
      } else {
        y.value = withTiming(0, fallCfg);
      }
    });
  /* eslint-enable react-hooks/immutability */

  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrim = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, travel], [SCRIM, 0], Extrapolation.CLAMP),
  }));

  const showClose = closeButton ?? !!title;
  const Body = scroll ? ScrollView : View;

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }, scrim]}>
          <Press
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          />
        </Animated.View>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: dialog ? 'center' : 'flex-end' }}
          pointerEvents="box-none"
        >
          <Animated.View
            testID={testID}
            accessibilityViewIsModal
            style={[
              {
                width: '100%',
                maxWidth: dialog ? 460 : 520,
                alignSelf: 'center',
                maxHeight: height * (dialog ? Math.min(maxHeight, 0.86) : maxHeight),
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.sheet,
                borderTopRightRadius: radius.sheet,
                ...(dialog ? { borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet } : null),
                borderWidth: 1,
                borderBottomWidth: dialog ? 1 : 0,
                borderColor: colors.cardBorder,
                paddingBottom: footer ? 0 : Math.max(insets.bottom, space.s18),
              },
              slide,
            ]}
          >
            <GestureDetector gesture={drag}>
              <View style={{ paddingHorizontal: space.s20, paddingTop: dialog ? space.s14 : space.s8 }}>
                {dialog ? null : (
                  <View
                    style={{
                      alignSelf: 'center',
                      width: 38,
                      height: 5,
                      borderRadius: radius.full,
                      backgroundColor: colors.ink28,
                      marginBottom: space.s10,
                    }}
                  />
                )}
                {title || showClose ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.s12,
                      minHeight: size.hit,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {typeof title === 'string' ? (
                        <Text variant="sheetTitle" numberOfLines={2}>
                          {title}
                        </Text>
                      ) : (
                        title
                      )}
                      {typeof subtitle === 'string' ? (
                        <Text variant="secondary" color={colors.ink55} numberOfLines={1}>
                          {subtitle}
                        </Text>
                      ) : (
                        subtitle
                      )}
                    </View>
                    {showClose ? <CloseButton onPress={dismissable ? close : undefined} /> : null}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <Body
              style={{ flexShrink: 1, minHeight: 0 }}
              {...(scroll
                ? {
                    keyboardShouldPersistTaps: 'handled' as const,
                    keyboardDismissMode: 'on-drag' as const,
                    contentContainerStyle: [
                      {
                        paddingHorizontal: space.s20,
                        paddingTop: space.s12,
                        paddingBottom: space.s16,
                        gap: space.s12,
                      },
                      contentStyle,
                    ],
                  }
                : {
                    style: [
                      {
                        flexShrink: 1,
                        minHeight: 0,
                        paddingHorizontal: space.s20,
                        paddingTop: space.s12,
                      },
                      contentStyle,
                    ],
                  })}
            >
              {children}
            </Body>
            {footer ? (
              <View
                style={{
                  paddingHorizontal: space.s20,
                  paddingTop: space.s12,
                  paddingBottom: Math.max(insets.bottom, space.s18),
                  gap: space.s10,
                }}
              >
                {footer}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** A paragraph's new home: the screen keeps a line and an info button, the sheet keeps the words. */
export function InfoSheet({
  title,
  lines,
  children,
  onClose,
  visible = true,
}: {
  title: string;
  lines?: (string | null | undefined | false)[];
  children?: React.ReactNode;
  onClose: () => void;
  visible?: boolean;
}) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {(lines ?? []).filter(Boolean).map((line, i) => (
        <Text key={i} variant="body" color={colors.ink70} selectable>
          {line as string}
        </Text>
      ))}
      {children}
    </Sheet>
  );
}

/** The info button that opens an InfoSheet. 44pt hit, 22pt glyph. */
export function InfoButton({
  onPress,
  accessibilityLabel = 'More information',
  style,
}: {
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitHeight={size.hit}
      style={[
        {
          width: 24,
          height: 24,
          borderRadius: radius.full,
          borderWidth: 1.5,
          borderColor: colors.ink38,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Text variant="chip" color={colors.ink55}>
        i
      </Text>
    </Press>
  );
}

export interface PickerOption<T extends string> {
  value: T;
  label: string;
  detail?: string;
  /** A short trailing figure: a price, a fee. */
  trailing?: string;
  badge?: string;
  disabled?: boolean;
}

/** Choose one: venue, slippage, network. The chosen row carries a check. */
export function PickerSheet<T extends string>({
  title,
  options,
  value,
  onChange,
  onClose,
  footer,
}: {
  title: string;
  options: PickerOption<T>[];
  value: T;
  onChange: (v: T) => void;
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  return (
    <Sheet title={title} onClose={onClose} contentStyle={{ gap: 0 }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Press
            key={o.value}
            disabled={o.disabled}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: o.disabled }}
            accessibilityLabel={`${o.label}${o.detail ? `. ${o.detail}` : ''}`}
            onPress={() => {
              if (!selected) selectionTick();
              onChange(o.value);
              onClose();
            }}
            style={[
              {
                minHeight: size.row,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s12,
                opacity: o.disabled ? 0.4 : 1,
              },
              divider,
            ]}
          >
            <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                <Text variant="rowPrimary" numberOfLines={1}>
                  {o.label}
                </Text>
                {o.badge ? <MiniBadge label={o.badge} /> : null}
              </View>
              {o.detail ? (
                <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                  {o.detail}
                </Text>
              ) : null}
            </View>
            {o.trailing ? (
              <Text variant="value" figure="market">
                {o.trailing}
              </Text>
            ) : null}
            <View style={{ width: 22, alignItems: 'flex-end' }}>
              {selected ? (
                <Icon name="check" size={18} color={colors.ink} strokeWidth={2.4} />
              ) : null}
            </View>
          </Press>
        );
      })}
      {footer}
    </Sheet>
  );
}

/** A tiny white-on-dark badge ("Best", "Devnet"). Never green: it is a label, not a profit. */
export function MiniBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'warn';
}) {
  return (
    <View
      style={{
        paddingHorizontal: space.s6,
        paddingVertical: space.s2,
        borderRadius: radius.glyph,
        backgroundColor: tone === 'warn' ? colors.warnBg : colors.neutralBg,
      }}
    >
      <Text variant="tagSm" color={tone === 'warn' ? colors.warn : colors.ink70}>
        {label}
      </Text>
    </View>
  );
}

/** A label/value line inside a sheet or card. Tappable when it opens a picker. */
export function DetailRow({
  label,
  value,
  onPress,
  info,
  testID,
}: {
  label: string;
  value: React.ReactNode;
  onPress?: () => void;
  info?: () => void;
  testID?: string;
}) {
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s8,
        minHeight: onPress || info ? size.hit : 34,
      }}
    >
      <Text variant="body" color={colors.ink55} numberOfLines={1}>
        {label}
      </Text>
      {info ? <InfoButton onPress={info} accessibilityLabel={`About ${label}`} /> : null}
      <View style={{ flex: 1 }} />
      {typeof value === 'string' ? (
        <Text
          variant="rowPrimary"
          figure="own"
          numberOfLines={1}
          style={{ flexShrink: 1 }}
          align="right"
        >
          {value}
        </Text>
      ) : (
        value
      )}
      {onPress ? <Icon name="chevron" size={14} color={colors.ink38} /> : null}
    </View>
  );
  return onPress ? (
    <Press testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Press>
  ) : (
    <View testID={testID}>{body}</View>
  );
}
