/**
 * The message list every XORR chat shares (2026-11-21, ported from Clashy's WhatsApp-grade thread): club rooms and
 * direct messages.
 *
 *   - Bubbles: mine in lavender with dark ink, theirs in the card grey; a tail on the first of a run; the time and the
 *     read ticks tucked inside the bubble; a day pill where the date changes; a faint XORR doodle behind it all.
 *   - Stickers and one to three emoji alone are drawn big, without a bubble, with a small time pill.
 *   - A call is the room's own card (`renderCall`), standing alone in the thread.
 *   - Swipe a message right to reply (or press and hold → Reply); the reply quotes it, and tapping the quote jumps back.
 *   - Press and hold opens the menu over a blurred chat: quick reactions, Reply, Copy text, and what the room adds (Pin,
 *     Ask the agent). Reactions sit under the bubble; tap yours to take it back, tap another to add it.
 *   - Scrolled up, a button takes you to the newest message, with a count of what arrived meanwhile.
 */
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Extrapolation, FadeInDown, FadeOut, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { jumboCount, packOf, stickerById } from '@/stickers';
import { MessageIn, useArrivals } from '@/ui/MessageIn';
import { MiniBadge, Press, Text, alpha, colors, duration, radius, shadow, space, timing, typeScale, useReducedMotion } from '@/ui';
import { EMOJI_FONT, JumboEmoji, StickerMsg, Wallpaper } from './bits';
import { ArrowDown, CopyGlyph, ReplyArrow, StickerGlyph, Ticks } from './icons';
import { MessageMenu, type MenuAction } from './MessageMenu';
import { clock, dayLabel, nameTone, placements, type ThreadMessage, type ThreadReaction } from './model';

/** Names in a club, one tone per person, all from the lavender family. */
const NAME_TONES = [colors.accent, colors.agent.drawdown.c1, colors.agent.strategist.c1, colors.agent.momentum.c1, colors.accentDeep];
const BUBBLE_MINE = colors.accent;
const BUBBLE_THEIRS = colors.surfaceAlt;
const META_MINE = alpha(colors.accentInk, 0.62);

export type ChatThreadProps = {
  messages: ThreadMessage[];
  /** The history has arrived: what is there now stays put, anything later slides in. */
  ready: boolean;
  /** A club: names and avatars beside other people's messages. */
  group?: boolean;
  /** A call's card. */
  renderCall?: (m: ThreadMessage) => ReactNode;
  /** A system line (joins, leaves, role changes); null hides it. */
  renderSystem?: (m: ThreadMessage, index: number) => ReactNode;
  avatar?: (m: ThreadMessage) => ReactNode;
  onAuthor?: (m: ThreadMessage) => void;
  onReply?: (m: ThreadMessage) => void;
  onReact?: (m: ThreadMessage, emoji: string, add: boolean) => void;
  /** The room's own actions in the press-and-hold menu, after Reply and Copy text. */
  actions?: (m: ThreadMessage) => MenuAction[];
  /** What floats in the menu for a call. */
  menuPreview?: (m: ThreadMessage) => ReactNode | undefined;
  onPack?: (packId: string) => void;
  top?: ReactNode;
  footer?: ReactNode;
};

export function ChatThread({
  messages,
  ready,
  group,
  renderCall,
  renderSystem,
  avatar,
  onAuthor,
  onReply,
  onReact,
  actions,
  menuPreview,
  onPack,
  top,
  footer,
}: ChatThreadProps) {
  const place = useMemo(() => placements(messages), [messages]);
  const byId = useMemo(() => new Map(messages.map((m) => [String(m.id), m])), [messages]);
  const isNew = useArrivals(messages.map((m) => m.id), ready);
  const sv = useRef<ScrollView>(null);
  const ys = useRef(new Map<string, number>());
  const atBottom = useRef(true);
  const first = useRef(true);
  const prevLast = useRef<string | null>(null);
  const [down, setDown] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [menu, setMenu] = useState<ThreadMessage | null>(null);

  // New messages: follow them when you are at the bottom (always for your own), otherwise count them on the button.
  useEffect(() => {
    const last = messages.at(-1);
    if (!last) return;
    const key = String(last.id);
    if (prevLast.current !== null && key !== prevLast.current) {
      if (last.mine || atBottom.current) setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 40);
      else {
        const from = messages.findIndex((m) => String(m.id) === prevLast.current);
        setUnseen((u) => u + (from >= 0 ? messages.length - 1 - from : 1));
      }
    }
    prevLast.current = key;
  }, [messages]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const dist = contentSize.height - contentOffset.y - layoutMeasurement.height;
    atBottom.current = dist < 140;
    setDown(dist > 320);
    if (atBottom.current) setUnseen(0);
  };
  const jump = (id: string) => {
    const y = ys.current.get(id);
    if (y === undefined) return;
    sv.current?.scrollTo({ y: Math.max(0, y - 90), animated: true });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400);
  };
  const reply = (m: ThreadMessage) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onReply?.(m);
  };
  const long = (m: ThreadMessage) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenu(m);
  };

  const menuActions = (m: ThreadMessage): MenuAction[] => {
    const out: MenuAction[] = [];
    if (onReply) out.push({ key: 'reply', label: 'Reply', icon: <ReplyArrow size={18} color={colors.ink} />, onPress: () => reply(m) });
    if (m.kind === 'text' && m.text)
      out.push({
        key: 'copy',
        label: 'Copy text',
        icon: <CopyGlyph size={18} color={colors.ink} />,
        onPress: () => void Clipboard.setStringAsync(m.text),
      });
    const s = m.kind === 'sticker' ? stickerById(m.text) : undefined;
    if (s && onPack)
      out.push({
        key: 'pack',
        label: `${packOf(s.pack)?.name ?? 'Sticker'} pack`,
        icon: <StickerGlyph size={18} color={colors.ink} />,
        onPress: () => onPack(s.pack),
      });
    for (const a of actions?.(m) ?? []) out.push(a);
    return out;
  };

  return (
    <View style={{ flex: 1 }}>
      <Wallpaper />
      <ScrollView
        ref={sv}
        style={{ flex: 1 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (first.current && messages.length) {
            first.current = false;
            sv.current?.scrollToEnd({ animated: false });
          }
        }}
        contentContainerStyle={{ paddingHorizontal: space.s10, paddingTop: space.s12, paddingBottom: space.s16 }}
      >
        {top}
        {messages.map((m, i) => {
          const p = place[i]!;
          const key = String(m.id);
          const others = group && !m.mine;
          const system = m.kind === 'system' ? renderSystem?.(m, i) : null;
          if (m.kind === 'system' && system == null) return p.newDay ? <DayPill key={key} at={m.at} /> : null;
          return (
            <View key={key} onLayout={(e) => ys.current.set(key, e.nativeEvent.layout.y)}>
              {p.newDay ? <DayPill at={m.at} /> : null}
              <MessageIn fresh={isNew(m.id)}>
                {m.kind === 'system' ? (
                  system
                ) : (
                  <View
                    style={{
                      marginTop: p.firstOfRun ? space.s8 : 2,
                      borderRadius: radius.square,
                      backgroundColor: flash === key ? colors.accentBg : 'transparent',
                      marginHorizontal: -space.s6,
                      paddingHorizontal: space.s6,
                    }}
                  >
                    <SwipeToReply onReply={() => reply(m)} enabled={!!onReply}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: m.mine ? 'flex-end' : 'flex-start', gap: space.s6 }}>
                        {others ? (
                          <View style={{ width: 30 }}>
                            {(p.lastOfRun || m.kind === 'call') && avatar ? (
                              <Press accessibilityRole="link" accessibilityLabel={`${m.author.name}'s profile`} onPress={() => onAuthor?.(m)}>
                                {avatar(m)}
                              </Press>
                            ) : null}
                          </View>
                        ) : null}
                        {m.kind === 'call' && renderCall ? (
                          <View style={{ flex: 1, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
                            <Press onLongPress={() => long(m)} delayLongPress={300} accessibilityHint="Press and hold for reactions, reply and more" style={{ width: '100%', alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
                              {renderCall(m)}
                            </Press>
                            <Reactions list={m.reactions} mine={m.mine} onToggle={onReact ? (e, add) => onReact(m, e, add) : undefined} />
                          </View>
                        ) : (
                          <Message
                            m={m}
                            tail={p.firstOfRun}
                            name={p.firstOfRun && others ? m.author : null}
                            quote={m.replyTo ? quoteOf(m, byId) : null}
                            onQuote={() => m.replyTo && jump(String(m.replyTo.id))}
                            fresh={isNew(m.id)}
                            onLong={() => long(m)}
                            onAuthor={() => onAuthor?.(m)}
                            onPack={onPack}
                            onReact={onReact ? (e, add) => onReact(m, e, add) : undefined}
                          />
                        )}
                      </View>
                    </SwipeToReply>
                  </View>
                )}
              </MessageIn>
            </View>
          );
        })}
        {footer}
      </ScrollView>
      {down || unseen ? (
        <Animated.View entering={FadeInDown.duration(150)} exiting={FadeOut.duration(150)} style={{ position: 'absolute', right: space.s14, bottom: space.s12 }}>
          <Press
            onPress={() => {
              sv.current?.scrollToEnd({ animated: true });
              setUnseen(0);
            }}
            accessibilityRole="button"
            accessibilityLabel={unseen ? `${unseen} new messages` : 'Scroll to the newest message'}
            style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center', boxShadow: shadow.chatPill }}
          >
            <ArrowDown size={19} color={colors.ink} />
          </Press>
          {unseen ? (
            <View
              style={{
                position: 'absolute',
                top: -6,
                right: -4,
                minWidth: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 5,
              }}
            >
              <Text variant="micro" color={colors.accentInk}>
                {unseen > 99 ? '99+' : String(unseen)}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
      <MessageMenu
        message={menu}
        preview={menu ? (menu.kind === 'call' ? menuPreview?.(menu) : undefined) : undefined}
        actions={menu ? menuActions(menu) : []}
        onReact={menu && onReact ? (e, add) => onReact(menu, e, add) : undefined}
        onClose={() => setMenu(null)}
      />
    </View>
  );
}

function DayPill({ at }: { at: number }) {
  return (
    <View style={{ alignItems: 'center', marginVertical: space.s12 }}>
      <View style={{ backgroundColor: alpha(colors.control, 0.92), borderRadius: 10, paddingHorizontal: 11, paddingVertical: 5 }}>
        <Text variant="label" color={colors.ink70}>
          {dayLabel(at)}
        </Text>
      </View>
    </View>
  );
}

type Quote = { name: string; text: string; stickerId: string | null; tone: string };

function quoteOf(m: ThreadMessage, byId: Map<string, ThreadMessage>): Quote {
  const r = m.replyTo!;
  const target = byId.get(String(r.id));
  return {
    name: r.name,
    text: r.text,
    stickerId: r.stickerId ?? null,
    tone: target?.mine ? colors.accent : nameTone(target?.author.key ?? r.name, NAME_TONES),
  };
}

function Message({
  m,
  tail,
  name,
  quote,
  onQuote,
  fresh,
  onLong,
  onAuthor,
  onPack,
  onReact,
}: {
  m: ThreadMessage;
  tail: boolean;
  name: ThreadMessage['author'] | null;
  quote: Quote | null;
  onQuote: () => void;
  fresh: boolean;
  onLong: () => void;
  onAuthor: () => void;
  onPack?: (p: string) => void;
  onReact?: (emoji: string, add: boolean) => void;
}) {
  const mine = m.mine;
  const time = clock(m.at);
  const jumbo = m.kind === 'text' ? jumboCount(m.text) : 0;
  const reacts = <Reactions list={m.reactions} mine={mine} onToggle={onReact} />;

  if (m.kind === 'sticker' || jumbo) {
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
        {name ? <NameLine author={name} onPress={onAuthor} /> : null}
        {quote ? (
          <View style={{ backgroundColor: mine ? BUBBLE_MINE : BUBBLE_THEIRS, borderRadius: radius.tileSm, padding: space.s4, marginBottom: space.s4, maxWidth: 260 }}>
            <QuoteBlock q={quote} mine={mine} onPress={onQuote} />
          </View>
        ) : null}
        <Press onLongPress={onLong} delayLongPress={300} accessibilityHint="Press and hold for reactions and reply">
          {m.kind === 'sticker' ? (
            <StickerMsg id={m.text} fresh={fresh} onPress={(s) => onPack?.(s.pack)} onLongPress={onLong} />
          ) : (
            <JumboEmoji text={m.text.trim()} n={jumbo} />
          )}
          <View
            style={{
              position: 'absolute',
              right: 2,
              bottom: 2,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 3,
              backgroundColor: alpha(colors.bg, 0.72),
              borderRadius: 9,
              paddingHorizontal: space.s6,
              paddingVertical: 2,
            }}
          >
            <Text variant="label" color={colors.ink70}>
              {time}
            </Text>
            {m.ticks ? <Ticks size={12} double={m.ticks === 'seen'} color={colors.ink70} /> : null}
          </View>
        </Press>
        {reacts}
      </View>
    );
  }

  const ink = mine ? colors.accentInk : colors.ink;
  const meta = mine ? META_MINE : colors.ink45;
  return (
    <View style={{ maxWidth: '80%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <Press onLongPress={onLong} delayLongPress={300} accessibilityHint="Press and hold for reactions and reply">
        <View
          style={{
            backgroundColor: mine ? BUBBLE_MINE : BUBBLE_THEIRS,
            borderRadius: 18,
            borderTopRightRadius: mine && tail ? 5 : 18,
            borderTopLeftRadius: !mine && tail ? 5 : 18,
            paddingHorizontal: 11,
            paddingTop: name ? 6 : 7,
            paddingBottom: 7,
            minWidth: 64,
          }}
        >
          {tail ? <Tail mine={mine} /> : null}
          {name ? <NameLine author={name} onPress={onAuthor} inBubble /> : null}
          {quote ? <QuoteBlock q={quote} mine={mine} onPress={onQuote} /> : null}
          <Text variant="body" color={ink} selectable={false}>
            {m.text}
            {/* Room for the time inside the last line, as WhatsApp and Telegram leave it. */}
            <Text style={[typeScale.label, { color: 'transparent' }]}>{`   ${time}${m.ticks ? '   ' : ''}`}</Text>
          </Text>
          <View style={{ position: 'absolute', right: 9, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Text variant="label" color={meta}>
              {time}
            </Text>
            {m.ticks ? <Ticks size={13} double={m.ticks === 'seen'} color={m.ticks === 'seen' ? colors.accentInk : meta} /> : null}
          </View>
        </View>
      </Press>
      {reacts}
    </View>
  );
}

function NameLine({ author, onPress, inBubble }: { author: ThreadMessage['author']; onPress: () => void; inBubble?: boolean }) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${author.name}'s profile`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s4, marginBottom: 2, marginHorizontal: inBubble ? 0 : space.s4 }}
    >
      <Text variant="pill" color={nameTone(author.key, NAME_TONES)} numberOfLines={1} style={{ flexShrink: 1 }}>
        {author.name}
      </Text>
      {author.badge ? <MiniBadge label={author.badge} /> : null}
    </Press>
  );
}

/** The little curl on the first bubble of a run, pointing at its sender's side. */
function Tail({ mine }: { mine: boolean }) {
  return (
    <Svg width={9} height={13} viewBox="0 0 9 13" style={{ position: 'absolute', top: 0, ...(mine ? { right: -7 } : { left: -7 }) }}>
      <Path d={mine ? 'M0 0h9L1.6 9.4C1 10.2 0 9.8 0 8.8z' : 'M9 0H0l7.4 9.4c.6.8 1.6.4 1.6-.6z'} fill={mine ? BUBBLE_MINE : BUBBLE_THEIRS} />
    </Svg>
  );
}

function QuoteBlock({ q, mine, onPress }: { q: Quote; mine: boolean; onPress: () => void }) {
  const s = q.stickerId ? stickerById(q.stickerId) : undefined;
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Reply to ${q.name}: ${q.text}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s8,
        borderRadius: 10,
        backgroundColor: mine ? alpha(colors.accentInk, 0.12) : alpha(colors.ink, 0.06),
        borderLeftWidth: 3,
        borderLeftColor: mine ? colors.accentInk : q.tone,
        paddingVertical: 5,
        paddingLeft: space.s8,
        paddingRight: space.s6,
        marginBottom: 5,
        overflow: 'hidden',
      }}
    >
      <View style={{ flexShrink: 1, minWidth: 40 }}>
        <Text variant="pill" numberOfLines={1} color={mine ? colors.accentInk : q.tone}>
          {q.name}
        </Text>
        <Text variant="meta" numberOfLines={2} color={mine ? alpha(colors.accentInk, 0.75) : colors.ink55}>
          {q.text}
        </Text>
      </View>
      {s ? <Image source={s.src} style={{ width: 36, height: 36 }} contentFit="contain" /> : null}
    </Press>
  );
}

/** Reactions under a message: one pill per emoji with its count; yours are lavender. */
function Reactions({ list, mine, onToggle }: { list: ThreadReaction[]; mine: boolean; onToggle?: (emoji: string, add: boolean) => void }) {
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s4, marginTop: -6, alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: space.s8, zIndex: 2 }}>
      {list.map((x) => (
        <Press
          key={x.emoji}
          disabled={!onToggle}
          onPress={() => {
            void Haptics.selectionAsync();
            onToggle?.(x.emoji, !x.mine);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${x.emoji} ${x.count}${x.mine ? ', yours' : ''}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            paddingHorizontal: space.s8,
            height: 28,
            borderRadius: 14,
            backgroundColor: x.mine ? colors.accent : colors.control,
            borderWidth: 2,
            borderColor: colors.bg,
          }}
        >
          <Text variant="body" style={{ fontSize: 15, lineHeight: 19, ...EMOJI_FONT }} allowFontScaling={false}>
            {x.emoji}
          </Text>
          {x.count > 1 ? (
            <Text variant="pill" color={x.mine ? colors.accentInk : colors.ink}>
              {String(x.count)}
            </Text>
          ) : null}
        </Press>
      ))}
    </View>
  );
}

/** Drag a message right to reply: a reply arrow grows in behind it, with a tick of haptics at the threshold. */
function SwipeToReply({ children, onReply, enabled }: { children: ReactNode; onReply: () => void; enabled: boolean }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const armed = useSharedValue(0);
  const back = timing(duration.slow, reduced);
  const buzz = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  const pan = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX(16)
    .failOffsetX(-16)
    .failOffsetY([-12, 12])
    .onChange((e) => {
      x.value = Math.max(0, Math.min(84, x.value + e.changeX * 0.8));
      if (x.value > 58 && !armed.value) {
        armed.value = 1;
        runOnJS(buzz)();
      }
      if (x.value < 58) armed.value = 0;
    })
    .onEnd(() => {
      if (x.value > 58) runOnJS(onReply)();
      x.value = withTiming(0, back);
      armed.value = 0;
    });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const icon = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [12, 58], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(x.value, [12, 58], [0.4, 1], Extrapolation.CLAMP) }],
  }));
  return (
    <GestureDetector gesture={pan}>
      <View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: 'center', left: 2, right: undefined }, icon]}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
            <ReplyArrow size={15} color={colors.ink} />
          </View>
        </Animated.View>
        <Animated.View style={move}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
