/**
 * The emoji and sticker keyboard, Telegram's (2026-11-21, ported from Clashy). It takes the system keyboard's place under
 * the composer. Two tabs share one frame:
 *
 *   Stickers: a strip of pack covers (recents, favourites, then every pack) over one long grid with a header per pack;
 *             scrolling lights the current pack, tapping a cover jumps to it. Tap sends; press and hold for a big preview
 *             with Send and favourite. A search box at the top finds stickers by word, tag or emoji.
 *   Emoji:    the same frame with a category strip and search; tap inserts into the message, ⌫ deletes a whole emoji.
 *
 * Every pick is remembered on the device, so the next chat starts with your recents.
 */
import React, { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Modal, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import {
  EMOJI_GROUPS,
  PACKS,
  packOf,
  rememberEmoji,
  rememberSticker,
  searchEmoji,
  searchStickers,
  toggleFav,
  useStickerMemory,
  type Sticker,
} from '@/stickers';
import { Button, Press, Text, alpha, colors, radius, space, typeScale } from '@/ui';
import { EMOJI_FONT } from './bits';
import { Backspace, Clock, SearchGlyph, Smile, StarGlyph, StickerGlyph } from './icons';

export type KbTab = 'emoji' | 'stickers';
const HEAD_H = 34;
const SEARCH_H = 50;

type ViewToken<T> = { item: T; isViewable: boolean };
type Row<T> = { type: 'head'; key: string; title: string; group: string } | { type: 'row'; key: string; items: T[]; group: string };

function rowsOf<T>(groups: { key: string; title: string; items: T[] }[], cols: number): Row<T>[] {
  const out: Row<T>[] = [];
  for (const g of groups) {
    if (!g.items.length) continue;
    out.push({ type: 'head', key: `h:${g.key}`, title: g.title, group: g.key });
    for (let i = 0; i < g.items.length; i += cols) out.push({ type: 'row', key: `r:${g.key}:${i}`, items: g.items.slice(i, i + cols), group: g.key });
  }
  return out;
}

/** Heads and rows have fixed heights, so jumping to a section lands exactly. */
function layoutOf<T>(rows: Row<T>[], rowH: number, top: number) {
  const off: number[] = [];
  let y = top;
  for (const r of rows) {
    off.push(y);
    y += r.type === 'head' ? HEAD_H : rowH;
  }
  return (_: unknown, i: number) => ({ length: rows[i]?.type === 'head' ? HEAD_H : rowH, offset: off[i] ?? 0, index: i });
}

export function StickerKeyboard({
  height,
  tab,
  onTab,
  onSticker,
  onEmoji,
  onBackspace,
  only,
}: {
  height: number;
  tab: KbTab;
  onTab: (t: KbTab) => void;
  onSticker: (s: Sticker) => void;
  onEmoji?: (e: string) => void;
  onBackspace?: () => void;
  /** Lock to one tab (the reaction picker shows emoji only). */
  only?: KbTab;
}) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const t = only ?? tab;
  return (
    <View onLayout={onLayout} style={{ height, backgroundColor: colors.sheetBg, borderTopWidth: 1, borderTopColor: colors.hairline }}>
      <View style={{ flex: 1 }}>
        {w > 0 ? (t === 'stickers' ? <StickerTab width={w} onSticker={onSticker} /> : <EmojiTab width={w} onEmoji={(e) => onEmoji?.(e)} />) : null}
      </View>
      {only ? null : (
        <View style={{ height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.hairline }}>
          <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.tileSm, padding: 3, gap: 2 }}>
            {(['emoji', 'stickers'] as const).map((k) => (
              <Press
                key={k}
                onPress={() => {
                  onTab(k);
                  void Haptics.selectionAsync();
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: t === k }}
                accessibilityLabel={k === 'emoji' ? 'Emoji' : 'Stickers'}
                style={{
                  height: 32,
                  paddingHorizontal: space.s16,
                  borderRadius: 11,
                  backgroundColor: t === k ? colors.control : 'transparent',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s6,
                }}
              >
                {k === 'emoji' ? <Smile size={16} color={t === k ? colors.ink : colors.ink55} /> : <StickerGlyph size={16} color={t === k ? colors.ink : colors.ink55} />}
                <Text variant="pill" color={t === k ? colors.ink : colors.ink55}>
                  {k === 'emoji' ? 'Emoji' : 'Stickers'}
                </Text>
              </Press>
            ))}
          </View>
          {t === 'emoji' && onBackspace ? (
            <Press
              onPress={() => {
                onBackspace();
                void Haptics.selectionAsync();
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete"
              style={{ position: 'absolute', right: space.s10, width: 44, height: 36, borderRadius: radius.square, alignItems: 'center', justifyContent: 'center' }}
            >
              <Backspace size={21} color={colors.ink55} />
            </Press>
          ) : null}
        </View>
      )}
    </View>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View
      style={{
        height: 38,
        marginHorizontal: space.s8,
        marginTop: space.s8,
        marginBottom: space.s4,
        borderRadius: radius.square,
        backgroundColor: colors.surfaceAlt,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 11,
        gap: space.s8,
      }}
    >
      <SearchGlyph size={16} color={colors.ink45} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.ink45}
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={placeholder}
        style={[typeScale.body, { flex: 1, minWidth: 0, color: colors.ink, height: 36, paddingVertical: 0 }]}
      />
      {value ? (
        <Press onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel="Clear search" hitHeight={28}>
          <Text variant="meta">Clear</Text>
        </Press>
      ) : null}
    </View>
  );
}

function Strip({ children }: { children: ReactNode }) {
  return (
    <View style={{ height: 54, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.s6, alignItems: 'center', gap: 2 }}>
        {children}
      </ScrollView>
    </View>
  );
}

function StripBtn({ on, onPress, label, children }: { on: boolean; onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={{ width: 46, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.control : 'transparent' }}
    >
      {children}
      {on ? <View style={{ position: 'absolute', bottom: -4, width: 16, height: 3, borderRadius: 2, backgroundColor: colors.accent }} /> : null}
    </Press>
  );
}

function SectionHead({ title }: { title: string }) {
  return (
    <View style={{ height: HEAD_H, justifyContent: 'flex-end', paddingHorizontal: space.s8, paddingBottom: space.s6 }}>
      <Text variant="micro" color={colors.ink55} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

// ---------- stickers ----------
const StickerCell = memo(function StickerCell({ s, size, onPress, onLong }: { s: Sticker; size: number; onPress: (s: Sticker) => void; onLong: (s: Sticker) => void }) {
  return (
    <Press
      onPress={() => onPress(s)}
      onLongPress={() => onLong(s)}
      delayLongPress={320}
      accessibilityRole="button"
      accessibilityLabel={`${s.word} sticker`}
      style={{ width: size, height: size, padding: space.s4, borderRadius: radius.tileSm }}
    >
      <Image source={s.src} style={{ flex: 1 }} contentFit="contain" recyclingKey={s.id} transition={120} />
    </Press>
  );
});

function StickerTab({ width, onSticker }: { width: number; onSticker: (s: Sticker) => void }) {
  const mem = useStickerMemory();
  const [q, setQ] = useState('');
  const [active, setActive] = useState<string>('recent');
  const [peek, setPeek] = useState<Sticker | null>(null);
  const list = useRef<FlatList<Row<Sticker>>>(null);
  const cols = width >= 560 ? 7 : width >= 420 ? 6 : 5;
  const cell = Math.floor((width - 8) / cols);
  const groups = useMemo(() => {
    if (q.trim()) return [{ key: 'search', title: 'Results', items: searchStickers(q) }];
    return [
      { key: 'favs', title: 'Favourites', items: mem.favs },
      { key: 'recent', title: 'Recently used', items: mem.recent },
      ...PACKS.map((p) => ({ key: p.id, title: p.name, items: p.stickers })),
    ];
  }, [q, mem.favs, mem.recent]);
  const rows = useMemo(() => rowsOf(groups, cols), [groups, cols]);
  const getItemLayout = useMemo(() => layoutOf(rows, cell, SEARCH_H), [rows, cell]);
  const send = useCallback(
    (s: Sticker) => {
      rememberSticker(s.id);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSticker(s);
    },
    [onSticker],
  );
  const long = useCallback((s: Sticker) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setPeek(s);
  }, []);
  const jump = (key: string) => {
    const i = rows.findIndex((r) => r.type === 'head' && r.group === key);
    if (i >= 0) list.current?.scrollToIndex({ index: i, animated: true });
    setActive(key);
    void Haptics.selectionAsync();
  };
  // One function for the list's life: FlatList refuses a new onViewableItemsChanged.
  const [onView] = useState(() => ({ viewableItems }: { viewableItems: ViewToken<Row<Sticker>>[] }) => {
    const first = viewableItems.find((v) => v.item);
    if (first?.item) setActive(first.item.group);
  });

  return (
    <>
      <Strip>
        {mem.favs.length ? (
          <StripBtn on={active === 'favs'} onPress={() => jump('favs')} label="Favourites">
            <StarGlyph size={21} color={active === 'favs' ? colors.accent : colors.ink55} fill={active === 'favs' ? colors.accent : 'none'} />
          </StripBtn>
        ) : null}
        <StripBtn on={active === 'recent'} onPress={() => (mem.recent.length ? jump('recent') : jump(PACKS[0]?.id ?? ''))} label="Recently used">
          <Clock size={21} color={active === 'recent' ? colors.ink : colors.ink55} />
        </StripBtn>
        {PACKS.map((p) => (
          <StripBtn key={p.id} on={active === p.id} onPress={() => jump(p.id)} label={`${p.name} pack`}>
            <Image source={p.cover} style={{ width: 34, height: 34 }} contentFit="contain" />
          </StripBtn>
        ))}
      </Strip>
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={(r) => r.key}
        getItemLayout={getItemLayout}
        onViewableItemsChanged={onView}
        viewabilityConfig={{ itemVisiblePercentThreshold: 10 }}
        initialNumToRender={12}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ height: SEARCH_H }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search stickers" />
          </View>
        }
        ListEmptyComponent={
          q.trim() ? (
            <Text variant="meta" align="center" style={{ marginTop: space.s26 }}>
              {`No stickers for “${q.trim()}”`}
            </Text>
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: space.s4, paddingBottom: space.s8 }}
        renderItem={({ item }) =>
          item.type === 'head' ? (
            <SectionHead title={item.title} />
          ) : (
            <View style={{ flexDirection: 'row', height: cell }}>
              {item.items.map((s) => (
                <StickerCell key={s.id} s={s} size={cell} onPress={send} onLong={long} />
              ))}
            </View>
          )
        }
      />
      <StickerPeek
        s={peek}
        onClose={() => setPeek(null)}
        onSend={(s) => {
          setPeek(null);
          send(s);
        }}
        fav={!!peek && mem.favIds.has(peek.id)}
      />
    </>
  );
}

/** Press and hold: the sticker big over a blur, its pack, Send and favourite. */
export function StickerPeek({ s, onClose, onSend, fav }: { s: Sticker | null; onClose: () => void; onSend?: (s: Sticker) => void; fav: boolean }) {
  const p = s ? packOf(s.pack) : undefined;
  return (
    <Modal visible={!!s} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {s ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s24 }}>
          <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(colors.bg, 0.45) }]} />
          <Press style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close preview" />
          <Text variant="title" style={{ fontSize: 30, lineHeight: 36, marginBottom: space.s6, ...EMOJI_FONT }}>
            {s.emoji}
          </Text>
          <Animated.View entering={ZoomIn.duration(180)}>
            <Image source={s.src} style={{ width: 240, height: 240 }} contentFit="contain" accessibilityLabel={`${s.word} sticker`} />
          </Animated.View>
          <Text variant="meta" style={{ marginTop: space.s10 }}>
            {`${p?.name ?? ''} pack`}
          </Text>
          <View style={{ marginTop: space.s18, width: '100%', maxWidth: 320, gap: space.s8 }}>
            {onSend ? <Button label="Send sticker" variant="accent" onPress={() => onSend(s)} /> : null}
            <Press
              onPress={() => {
                toggleFav(s.id);
                void Haptics.selectionAsync();
              }}
              accessibilityRole="button"
              style={{ height: 48, borderRadius: radius.tile, backgroundColor: colors.control, flexDirection: 'row', gap: space.s8, alignItems: 'center', justifyContent: 'center' }}
            >
              <StarGlyph size={18} color={colors.accent} fill={fav ? colors.accent : 'none'} />
              <Text variant="rowTitle">{fav ? 'Remove from favourites' : 'Add to favourites'}</Text>
            </Press>
          </View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

// ---------- emoji ----------
const CAT_ICON: Record<string, string> = {
  recent: '🕘',
  smileys: '😀',
  people: '👋',
  nature: '🐻',
  food: '🍔',
  activity: '⚽',
  travel: '🚗',
  objects: '💡',
  symbols: '💯',
  flags: '🏁',
};

const EmojiCell = memo(function EmojiCell({ e, size, onPress }: { e: string; size: number; onPress: (e: string) => void }) {
  return (
    <Press
      onPress={() => onPress(e)}
      accessibilityRole="button"
      accessibilityLabel={e}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }}
    >
      <Text variant="body" style={{ fontSize: Math.round(size * 0.66), lineHeight: Math.round(size * 0.86), ...EMOJI_FONT }} allowFontScaling={false}>
        {e}
      </Text>
    </Press>
  );
});

function EmojiTab({ width, onEmoji }: { width: number; onEmoji: (e: string) => void }) {
  const mem = useStickerMemory();
  const [q, setQ] = useState('');
  const [active, setActive] = useState('recent');
  const list = useRef<FlatList<Row<string>>>(null);
  const cols = Math.max(7, Math.floor((width - 8) / 44));
  const cell = Math.floor((width - 8) / cols);
  const groups = useMemo(
    () =>
      q.trim()
        ? [{ key: 'search', title: 'Results', items: searchEmoji(q) }]
        : [
            { key: 'recent', title: 'Recently used', items: [...mem.recentEmoji] },
            ...EMOJI_GROUPS.map((g) => ({ key: g.key, title: g.name, items: g.list.map((x) => x[0]) })),
          ],
    [q, mem.recentEmoji],
  );
  const rows = useMemo(() => rowsOf(groups, cols), [groups, cols]);
  const getItemLayout = useMemo(() => layoutOf(rows, cell, SEARCH_H), [rows, cell]);
  const pick = useCallback(
    (e: string) => {
      rememberEmoji(e);
      void Haptics.selectionAsync();
      onEmoji(e);
    },
    [onEmoji],
  );
  const jump = (key: string) => {
    const i = rows.findIndex((r) => r.type === 'head' && r.group === key);
    if (i >= 0) list.current?.scrollToIndex({ index: i, animated: true });
    setActive(key);
    void Haptics.selectionAsync();
  };
  // One function for the list's life: FlatList refuses a new onViewableItemsChanged.
  const [onView] = useState(() => ({ viewableItems }: { viewableItems: ViewToken<Row<string>>[] }) => {
    const first = viewableItems.find((v) => v.item);
    if (first?.item) setActive(first.item.group);
  });
  return (
    <>
      <Strip>
        {['recent', ...EMOJI_GROUPS.map((g) => g.key)].map((k) => (
          <StripBtn
            key={k}
            on={active === k}
            onPress={() => (k === 'recent' && !mem.recentEmoji.length ? jump('smileys') : jump(k))}
            label={k === 'recent' ? 'Recently used' : (EMOJI_GROUPS.find((g) => g.key === k)?.name ?? k)}
          >
            <Text variant="body" style={{ fontSize: 21, lineHeight: 26, opacity: active === k ? 1 : 0.5, ...EMOJI_FONT }} allowFontScaling={false}>
              {CAT_ICON[k] ?? '•'}
            </Text>
          </StripBtn>
        ))}
      </Strip>
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={(r) => r.key}
        getItemLayout={getItemLayout}
        onViewableItemsChanged={onView}
        viewabilityConfig={{ itemVisiblePercentThreshold: 10 }}
        initialNumToRender={14}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ height: SEARCH_H }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search emoji" />
          </View>
        }
        ListEmptyComponent={
          q.trim() ? (
            <Text variant="meta" align="center" style={{ marginTop: space.s26 }}>
              {`No emoji for “${q.trim()}”`}
            </Text>
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: space.s4, paddingBottom: space.s8 }}
        renderItem={({ item }) =>
          item.type === 'head' ? (
            <SectionHead title={item.title} />
          ) : (
            <View style={{ flexDirection: 'row', height: cell }}>
              {item.items.map((e, i) => (
                <EmojiCell key={`${e}${i}`} e={e} size={cell} onPress={pick} />
              ))}
            </View>
          )
        }
      />
    </>
  );
}
