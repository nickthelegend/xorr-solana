/**
 * Short tasks on the desktop open as a dialog over the page they were asked from (2026-11-13): Deposit, Send, New crew,
 * New alert and Recovery. Each keeps its own address, so a link, a reload and the back button work as they do for any page; the
 * route is presented as a transparent modal on a desktop window (`app/_layout.tsx`), so the page underneath stays drawn
 * behind the scrim. Opened straight from a link there is nothing underneath, and the dialog sits over the empty desk.
 *
 * Escape and the scrim close it, back to where it was opened or Home when there is no history (`useGoBack`).
 */
import React, { useEffect } from 'react';
import { Platform, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { alpha, colors, typeScale } from '@/ui';
import { Hoverable, IconBtn, WText } from './kit';
import { wcolor, wradius, wspace } from './theme';

/**
 * Routes that open as a dialog on a desktop window. Route names as the Stack knows them, and the paths they answer: a
 * `[param]` segment answers any one segment, so `/explain/42` is the dialog `explain/[seq]`.
 */
export const DIALOG_ROUTES = [
  'deposit',
  'send',
  'crew/new',
  'alerts/new',
  'recovery',
  'explain/[seq]',
  'strategy/dca',
  'crew/[id]/info',
] as const;
export type DialogRoute = (typeof DIALOG_ROUTES)[number];
const DIALOG_PATTERNS = DIALOG_ROUTES.map((r) => new RegExp(`^/${r.replace(/\[[^\]]+\]/g, '[^/]+')}$`));
export const isDialogPath = (p: string) => DIALOG_PATTERNS.some((re) => re.test(p));
/** How a dialog route presents on a phone, where it is a screen of its own: a sheet where it always rose as one. */
export const PHONE_PRESENTATION: Partial<Record<DialogRoute, 'modal'>> = {
  'explain/[seq]': 'modal',
  'strategy/dca': 'modal',
};

export function WDialog({
  title,
  sub,
  right,
  width = 520,
  children,
  footer,
  testID,
}: {
  title: string;
  sub?: string;
  /** Controls beside the close button, such as the network chip. */
  right?: React.ReactNode;
  width?: number;
  children: React.ReactNode;
  /** Pinned under the scrolling body: the dialog's primary action. */
  footer?: React.ReactNode;
  testID?: string;
}) {
  const close = useGoBack();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: wspace.x6 }}>
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={`Close ${title}`}
        onPress={close}
        hoverStyle={null}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: wcolor.scrim }}
      />
      <View
        testID={testID}
        accessibilityRole={'dialog' as never}
        accessibilityLabel={title}
        aria-modal
        style={
          {
            width: '100%',
            maxWidth: width,
            maxHeight: '100%',
            backgroundColor: colors.surface,
            borderRadius: wradius.panel + 2,
            borderWidth: 1,
            borderColor: wcolor.borderStrong,
            overflow: 'hidden',
            boxShadow: `0px 24px 64px ${alpha(colors.bg, 0.7)}`,
          } as never
        }
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: wspace.x3,
            paddingHorizontal: wspace.x5,
            paddingTop: wspace.x5,
            paddingBottom: wspace.x4,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <WText role="title" accessibilityRole="header" numberOfLines={1}>
              {title}
            </WText>
            {sub ? (
              <WText role="small" color={colors.ink50}>
                {sub}
              </WText>
            ) : null}
          </View>
          {right}
          <IconBtn icon="close" label="Close (Esc)" onPress={close} />
        </View>
        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ padding: wspace.x5, gap: wspace.x4 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={{
              paddingHorizontal: wspace.x5,
              paddingVertical: wspace.x4,
              borderTopWidth: 1,
              borderTopColor: colors.hairline,
              gap: wspace.x2,
            }}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A labelled section inside a dialog or a panel: the small caps label, an optional control at its right, the body. */
export function WField({
  label,
  right,
  hint,
  children,
}: {
  label: string;
  right?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: wspace.x2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
        <WText role="label" color={colors.ink45} style={{ flex: 1 }}>
          {label}
        </WText>
        {right}
      </View>
      {children}
      {typeof hint === 'string' ? (
        <WText role="micro" color={colors.ink45}>
          {hint}
        </WText>
      ) : (
        hint
      )}
    </View>
  );
}

/** A desktop text field: the input well, 36px, the 13px body; multiline grows to `minHeight`. */
export function WInput({
  style,
  multiline,
  minHeight,
  large,
  ...rest
}: TextInputProps & { minHeight?: number; large?: boolean }) {
  return (
    <TextInput
      placeholderTextColor={colors.ink38}
      multiline={multiline}
      {...rest}
      style={[
        typeScale.body,
        {
          color: colors.ink,
          backgroundColor: colors.inputBg,
          borderRadius: wradius.control,
          borderWidth: 1,
          borderColor: colors.inputBorder,
          paddingHorizontal: wspace.x3,
          fontSize: large ? 22 : 13,
          lineHeight: large ? 28 : 18,
          height: multiline ? undefined : large ? 52 : 36,
          minHeight: multiline ? (minHeight ?? 84) : undefined,
          paddingVertical: multiline ? wspace.x2 + 2 : 0,
          textAlignVertical: multiline ? 'top' : 'center',
        },
        style,
      ]}
    />
  );
}

/** One of a few choices as a card: a title, one line, and the radio dot. Selection is white on dark. */
export function WChoice({
  title,
  detail,
  selected,
  onPress,
  disabled,
}: {
  title: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Hoverable
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hoverStyle={selected ? null : { backgroundColor: wcolor.hover }}
      style={{
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: wspace.x3,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: selected ? colors.ink70 : wcolor.borderStrong,
        backgroundColor: selected ? wcolor.selected : 'transparent',
      }}
    >
      <View
        style={{
          width: 16,
          height: 16,
          marginTop: 1,
          borderRadius: 8,
          borderWidth: selected ? 5 : 1.5,
          borderColor: selected ? colors.ink : colors.ink38,
        }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="bodyStrong" numberOfLines={1}>
          {title}
        </WText>
        {detail ? (
          <WText role="small" color={colors.ink50}>
            {detail}
          </WText>
        ) : null}
      </View>
    </Hoverable>
  );
}

/** A line that tells the reader something that matters for the action: a tick in a ring, or a warning. */
export function WNote({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' | 'down' | 'ok' }) {
  const c = tone === 'warn' ? colors.warn : tone === 'down' ? colors.down : tone === 'ok' ? colors.brandMint : colors.ink55;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: wspace.x2,
        alignItems: 'flex-start',
        padding: wspace.x3,
        borderRadius: wradius.control,
        backgroundColor: alpha(c, 0.08),
        borderWidth: 1,
        borderColor: alpha(c, 0.18),
      }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name={tone === 'ok' ? 'check' : 'shield'} size={13} color={c} />
      </View>
      <WText role="small" color={tone === 'info' ? colors.ink70 : c} style={{ flex: 1 }}>
        {children}
      </WText>
    </View>
  );
}
