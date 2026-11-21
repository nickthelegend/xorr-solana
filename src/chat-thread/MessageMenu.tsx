/**
 * Press and hold a message (2026-11-21, after Clashy and Telegram): the chat blurs, the message floats with a row of
 * quick reactions above it (plus any emoji behind +) and its actions below — Reply, Copy text, Pin, Ask the agent, the
 * sticker's pack — each as the room allows.
 */
import React, { useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { stickerById } from '@/stickers';
import { Press, Text, alpha, colors, radius, shadow, space } from '@/ui';
import { EMOJI_FONT } from './bits';
import { StickerKeyboard } from './StickerKeyboard';
import { canAddReaction, clock, dayLabel, type ThreadMessage } from './model';

export const QUICK_REACTIONS = ['🔥', '🚀', '😂', '👍', '😮', '💀'];

export type MenuAction = { key: string; label: string; icon: ReactNode; onPress: () => void; destructive?: boolean };

export function MessageMenu({
  message,
  preview,
  actions,
  onReact,
  onClose,
}: {
  message: ThreadMessage | null;
  /** What floats in the middle: the bubble, the sticker, or a call's one-line title. */
  preview?: ReactNode;
  actions: MenuAction[];
  onReact?: (emoji: string, add: boolean) => void;
  onClose: () => void;
}) {
  const [more, setMore] = useState(false);
  // An action runs once the menu has gone: iOS will not present the next modal (a pack, a sheet) while this one is
  // still dismissing.
  const pending = useRef<(() => void) | null>(null);
  const run = () => {
    const f = pending.current;
    pending.current = null;
    f?.();
  };
  if (!message) return <Modal visible={false} transparent onDismiss={run} />;
  const mine = message.mine;
  const myOwn = new Set(message.reactions.filter((r) => r.mine).map((r) => r.emoji));
  const room = canAddReaction(message.reactions);
  const react = (e: string) => {
    void Haptics.selectionAsync();
    const add = !myOwn.has(e);
    if (add && !room) return;
    onReact?.(e, add);
    setMore(false);
    onClose();
  };
  const close = () => {
    setMore(false);
    onClose();
  };
  return (
    <Modal visible transparent animationType="none" onRequestClose={close} onDismiss={run} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1 }}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(colors.bg, 0.42) }]} />
        <Press style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View
          pointerEvents="box-none"
          style={{ flex: 1, justifyContent: 'center', padding: space.s18, width: '100%', alignItems: mine ? 'flex-end' : 'flex-start' }}
        >
          {onReact ? (
            <Animated.View
              entering={ZoomIn.duration(180)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.sheetBg,
                borderRadius: radius.full,
                padding: space.s6,
                gap: 2,
                marginBottom: space.s10,
                boxShadow: shadow.chatPill,
              }}
            >
              {QUICK_REACTIONS.map((e) => (
                <Press
                  key={e}
                  onPress={() => react(e)}
                  accessibilityRole="button"
                  accessibilityLabel={myOwn.has(e) ? `Take back ${e}` : `React ${e}`}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: myOwn.has(e) ? colors.accentBg : 'transparent',
                  }}
                >
                  <Text variant="body" style={{ fontSize: 27, lineHeight: 34, ...EMOJI_FONT }} allowFontScaling={false}>
                    {e}
                  </Text>
                </Press>
              ))}
              <Press
                onPress={() => setMore((m) => !m)}
                accessibilityRole="button"
                accessibilityLabel="More reactions"
                style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center', marginLeft: 2 }}
              >
                <Text variant="section">{more ? '–' : '+'}</Text>
              </Press>
            </Animated.View>
          ) : null}
          {more && onReact ? (
            <Animated.View entering={FadeInDown.duration(150)} style={{ width: '100%', borderRadius: radius.card, overflow: 'hidden', marginBottom: space.s10 }}>
              <StickerKeyboard height={290} tab="emoji" onTab={() => undefined} only="emoji" onSticker={() => undefined} onEmoji={react} />
            </Animated.View>
          ) : (
            <Animated.View entering={ZoomIn.duration(180)} style={{ maxWidth: '86%', marginBottom: space.s10 }}>
              {preview ?? <DefaultPreview message={message} />}
            </Animated.View>
          )}
          {actions.length ? (
            <Animated.View
              entering={FadeInDown.duration(200)}
              style={{ backgroundColor: colors.sheetBg, borderRadius: radius.note, minWidth: 230, overflow: 'hidden', boxShadow: shadow.chatPill }}
            >
              {actions.map((a, i) => (
                <Press
                  key={a.key}
                  onPress={() => {
                    pending.current = a.onPress;
                    close();
                    if (Platform.OS !== 'ios') run();
                  }}
                  accessibilityRole="button"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: space.s18,
                    paddingHorizontal: space.s16,
                    height: 48,
                    borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                    borderTopColor: colors.hairlineStrong,
                  }}
                >
                  <Text variant="rowTitle" color={a.destructive ? colors.down : colors.ink}>
                    {a.label}
                  </Text>
                  {a.icon}
                </Press>
              ))}
            </Animated.View>
          ) : null}
          <Text variant="label" style={{ marginTop: space.s10 }}>
            {`${clock(message.at)} · ${dayLabel(message.at)}`}
          </Text>
        </View>
      </Animated.View>
    </Modal>
  );
}

function DefaultPreview({ message }: { message: ThreadMessage }) {
  if (message.kind === 'sticker') {
    const s = stickerById(message.text);
    return s ? <Image source={s.src} style={{ width: 170, height: 170 }} contentFit="contain" /> : <Text variant="meta">Sticker</Text>;
  }
  return (
    <View style={{ backgroundColor: message.mine ? colors.accent : colors.surfaceAlt, borderRadius: radius.note, paddingHorizontal: 13, paddingVertical: 9 }}>
      <Text variant="body" color={message.mine ? colors.accentInk : colors.ink} numberOfLines={8}>
        {message.text}
      </Text>
    </View>
  );
}
