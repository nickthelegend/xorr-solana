/**
 * The composer every XORR chat uses (2026-11-21, ported from Clashy), Telegram's arrangement:
 *
 *   [ 😊  message field that grows             📎 ]  ( ➤ )
 *
 *   - the emoji key swaps the system keyboard for the emoji and sticker keyboard, and back;
 *   - 📎 opens the attach sheet: round shortcuts for what the room adds (Share a trade, Share a position) plus Stickers
 *     and Emoji;
 *   - the round button is a sticker key while the field is empty and turns into the send plane as you type;
 *   - replying shows the quoted message above the field, with ✕ to drop it;
 *   - typing one emoji or a word a sticker answers to ("gm", "long", 🚀) floats matching stickers above the field.
 */
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backspace, rememberSticker, stickerById, suggestStickers, type Sticker } from '@/stickers';
import { Press, Text, alpha, colors, duration, radius, shadow, space, timing, typeScale, useReducedMotion } from '@/ui';
import { Clip, KeyboardGlyph, Plane, Smile, StickerGlyph } from './icons';
import { StickerKeyboard, type KbTab } from './StickerKeyboard';
import type { ThreadReply } from './model';

export type AttachItem = { key: string; label: string; icon: ReactNode; onPress: () => void };

export function ChatComposer({
  value,
  onChange,
  onSend,
  onSticker,
  placeholder,
  maxLength = 500,
  busy,
  reply,
  onCancelReply,
  attach = [],
  above,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onSticker: (s: Sticker) => void;
  placeholder: string;
  maxLength?: number;
  busy?: boolean;
  reply?: ThreadReply | null;
  onCancelReply?: () => void;
  /** The room's own shortcuts in the attach sheet; Stickers and Emoji are always there. */
  attach?: AttachItem[];
  /** A line above the field (a send error). */
  above?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [panel, setPanel] = useState(false);
  const [tab, setTab] = useState<KbTab>('stickers');
  const [sheet, setSheet] = useState(false);
  const input = useRef<TextInput>(null);
  const sel = useRef({ start: 0, end: 0 });
  useEffect(() => {
    if (!value) sel.current = { start: 0, end: 0 };
  }, [value]);
  useEffect(() => {
    if (reply && !panel) input.current?.focus();
    // Only a new reply focuses the field; closing the panel must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reply]);
  const tips = useMemo(() => (busy ? [] : suggestStickers(value)), [value, busy]);
  const has = !!value.trim();

  // The round button: a sticker key while empty, the send plane once there is something to send.
  const morph = useSharedValue(has ? 1 : 0);
  useEffect(() => {
    morph.value = withTiming(has ? 1 : 0, timing(duration.base, reduced));
  }, [has, morph, reduced]);
  const planeSt = useAnimatedStyle(() => ({
    opacity: morph.value,
    transform: [{ scale: 0.5 + 0.5 * morph.value }, { rotate: `${(1 - morph.value) * -45}deg` }],
  }));
  const keySt = useAnimatedStyle(() => ({ opacity: 1 - morph.value, transform: [{ scale: 1 - 0.5 * morph.value }] }));

  const open = (t: KbTab) => {
    setTab(t);
    Keyboard.dismiss();
    setPanel(true);
  };
  const toggle = () => {
    void Haptics.selectionAsync();
    if (panel) {
      setPanel(false);
      input.current?.focus();
    } else open(tab);
  };
  const insert = (e: string) => {
    const { start, end } = sel.current;
    const s = Math.min(start, value.length);
    const en = Math.min(end, value.length);
    const next = (value.slice(0, s) + e + value.slice(en)).slice(0, maxLength);
    sel.current = { start: s + e.length, end: s + e.length };
    onChange(next);
  };
  const del = () => {
    const at = sel.current.end || value.length;
    const next = backspace(value.slice(0, at)) + value.slice(at);
    sel.current = { start: next.length, end: next.length };
    onChange(next);
  };
  const sendTip = (s: Sticker) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    rememberSticker(s.id);
    onChange('');
    onSticker(s);
  };
  const press = () => {
    if (busy) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (has) onSend();
    else open('stickers');
  };
  const items: AttachItem[] = [
    ...attach,
    { key: 'stickers', label: 'Stickers', icon: <StickerGlyph size={24} color={colors.accentInk} />, onPress: () => open('stickers') },
    { key: 'emoji', label: 'Emoji', icon: <Smile size={24} color={colors.accentInk} />, onPress: () => open('emoji') },
  ];
  const replySticker = reply?.stickerId ? stickerById(reply.stickerId) : undefined;

  return (
    <View style={{ backgroundColor: panel ? colors.sheetBg : 'transparent' }}>
      {tips.length ? (
        <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(150)} style={{ paddingHorizontal: space.s10, paddingBottom: space.s4 }}>
          <View style={{ backgroundColor: alpha(colors.sheetBg, 0.96), borderRadius: radius.card, paddingVertical: space.s4, boxShadow: shadow.chatPill }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: space.s4 }}>
              {tips.map((s) => (
                <Press key={s.id} onPress={() => sendTip(s)} accessibilityRole="button" accessibilityLabel={`Send ${s.word} sticker`} style={{ width: 70, height: 70, padding: 3 }}>
                  <Image source={s.src} style={{ flex: 1 }} contentFit="contain" />
                </Press>
              ))}
            </ScrollView>
          </View>
        </Animated.View>
      ) : null}
      {above}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 7,
          paddingHorizontal: space.s8,
          paddingTop: space.s6,
          paddingBottom: panel ? space.s8 : Math.max(insets.bottom, space.s8) + space.s4,
        }}
      >
        <View style={{ flex: 1, minHeight: 46, borderRadius: 23, backgroundColor: colors.control, overflow: 'hidden' }}>
          {reply ? (
            <Animated.View
              entering={FadeInDown.duration(150)}
              style={{
                margin: 5,
                marginBottom: 0,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s8,
                borderRadius: radius.tile,
                backgroundColor: colors.surfaceAlt,
                borderLeftWidth: 3,
                borderLeftColor: colors.accent,
                paddingVertical: 7,
                paddingLeft: space.s10,
                paddingRight: space.s6,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="label" color={colors.accent} numberOfLines={1}>
                  {`Replying to ${reply.name}`}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {reply.text}
                </Text>
              </View>
              {replySticker ? <Image source={replySticker.src} style={{ width: 34, height: 34 }} contentFit="contain" /> : null}
              <Press
                onPress={onCancelReply}
                accessibilityRole="button"
                accessibilityLabel="Cancel reply"
                hitHeight={26}
                hitWidth={26}
                style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text variant="pill">✕</Text>
              </Press>
            </Animated.View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Press
              onPress={toggle}
              accessibilityRole="button"
              accessibilityLabel={panel ? 'Show keyboard' : 'Emoji and stickers'}
              style={{ width: 44, height: 46, alignItems: 'center', justifyContent: 'center' }}
            >
              {panel ? <KeyboardGlyph size={23} color={colors.accent} /> : <Smile size={23} color={colors.ink55} />}
            </Press>
            <TextInput
              ref={input}
              value={value}
              onChangeText={(t) => onChange(t.slice(0, maxLength))}
              placeholder={placeholder}
              placeholderTextColor={colors.ink45}
              multiline
              onFocus={() => setPanel(false)}
              onSelectionChange={(e) => {
                sel.current = e.nativeEvent.selection;
              }}
              accessibilityLabel={placeholder}
              style={[typeScale.body, { flex: 1, minWidth: 0, maxHeight: 132, color: colors.ink, paddingTop: 12, paddingBottom: 11, paddingHorizontal: 0 }]}
            />
            <Press
              onPress={() => {
                void Haptics.selectionAsync();
                Keyboard.dismiss();
                setPanel(false);
                setSheet(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Attach"
              style={{ width: 44, height: 46, alignItems: 'center', justifyContent: 'center' }}
            >
              <Clip size={21} color={colors.ink55} />
            </Press>
          </View>
        </View>
        <Press
          onPress={press}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={has ? 'Send' : 'Stickers'}
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: has ? colors.accent : colors.control,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: busy ? 0.6 : 1,
          }}
        >
          <Animated.View style={[{ position: 'absolute' }, keySt]}>
            <StickerGlyph size={22} color={colors.ink65} />
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', marginLeft: 3 }, planeSt]}>
            <Plane size={20} color={colors.accentInk} />
          </Animated.View>
        </Press>
      </View>
      {panel ? (
        <View style={{ paddingBottom: insets.bottom, backgroundColor: colors.sheetBg }}>
          <StickerKeyboard height={300} tab={tab} onTab={setTab} onSticker={onSticker} onEmoji={insert} onBackspace={del} />
        </View>
      ) : null}
      <AttachSheet open={sheet} items={items} onClose={() => setSheet(false)} bottom={insets.bottom + 70} />
    </View>
  );
}

/**
 * The attach sheet: a card of round shortcuts above the field, over a blurred chat. A shortcut runs once the sheet has
 * gone: iOS will not present a second modal (the trade sheet) while this one is still dismissing.
 */
function AttachSheet({ open, items, onClose, bottom }: { open: boolean; items: AttachItem[]; onClose: () => void; bottom: number }) {
  const pending = useRef<(() => void) | null>(null);
  const run = () => {
    const f = pending.current;
    pending.current = null;
    f?.();
  };
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} onDismiss={run} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={{ flex: 1 }}>
        <BlurView intensity={25} tint="dark" style={StyleSheet.absoluteFill} />
        <Press style={[StyleSheet.absoluteFill, { backgroundColor: alpha(colors.bg, 0.3) }]} onPress={onClose} accessibilityLabel="Close" />
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: bottom, paddingHorizontal: space.s10 }}>
          <Animated.View
            entering={FadeInDown.duration(220)}
            style={{
              backgroundColor: colors.sheetBg,
              borderRadius: radius.panelXl,
              paddingVertical: space.s18,
              paddingHorizontal: space.s8,
              flexDirection: 'row',
              flexWrap: 'wrap',
              rowGap: space.s16,
              boxShadow: shadow.chatPill,
            }}
          >
            {items.map((it) => (
              <View key={it.key} style={{ width: '25%', alignItems: 'center' }}>
                <Press
                  onPress={() => {
                    void Haptics.selectionAsync();
                    pending.current = it.onPress;
                    onClose();
                    if (Platform.OS !== 'ios') run();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={it.label}
                  style={{ alignItems: 'center', gap: 7, paddingHorizontal: space.s4 }}
                >
                  <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>{it.icon}</View>
                  <Text variant="label" color={colors.ink70} numberOfLines={2} align="center">
                    {it.label}
                  </Text>
                </Press>
              </View>
            ))}
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}
