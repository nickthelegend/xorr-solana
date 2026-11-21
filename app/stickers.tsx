/**
 * Sticker packs (2026-11-21, after Clashy's): every pack the chat keyboard carries, with a peek at each. Tap a pack to
 * see all of it. The packs live in `src/stickers` (a generated catalogue; `scripts/make-stickers.py` adds one).
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGoBack } from '@/nav/useGoBack';
import { PACKS, STICKER_COUNT } from '@/stickers';
import { PackSheet } from '@/chat-thread';
import { Icon } from '@/design/Icon';
import { BackButton, Press, Screen, Text, colors, divider, space } from '@/ui';

export default function StickerPacks() {
  const back = useGoBack();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);
  // The first sticker of the first three packs, fanned out.
  const hero = PACKS.slice(0, 3).map((p) => p.stickers[0]!);
  return (
    <Screen gutter="none">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingHorizontal: space.gutter, paddingBottom: space.s10 }}>
        <BackButton onPress={back} />
        <Text variant="section">Stickers</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.s38 }}>
        <View style={{ alignItems: 'center', marginTop: space.s10 }}>
          <View style={{ flexDirection: 'row', height: 150, alignItems: 'center' }}>
            {hero.map((s, i) => (
              <View
                key={s.id}
                style={{ marginHorizontal: -14, transform: [{ rotate: `${(i - 1) * 11}deg` }, { translateY: i === 1 ? -10 : 6 }], zIndex: i === 1 ? 2 : 1 }}
              >
                <Image source={s.src} style={{ width: 132, height: 132 }} contentFit="contain" />
              </View>
            ))}
          </View>
          <Text variant="title" align="center" style={{ marginTop: space.s6 }}>
            {`${PACKS.length} packs, ${STICKER_COUNT} stickers`}
          </Text>
        </View>
        <View style={{ marginTop: space.s22 }}>
          {PACKS.map((p) => (
            <Press
              key={p.id}
              onPress={() => setOpen(p.id)}
              accessibilityRole="button"
              accessibilityLabel={`${p.name} pack, ${p.stickers.length} stickers`}
              style={[{ paddingHorizontal: space.gutter, paddingVertical: space.s12, gap: space.s8 }, divider]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
                <Image source={p.cover} style={{ width: 52, height: 52 }} contentFit="contain" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="rowTitle" numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text variant="meta" numberOfLines={1}>
                    {`${p.stickers.length} stickers · ${p.blurb}`}
                  </Text>
                </View>
                <Icon name="chevron" size={16} color={colors.ink45} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {p.stickers.slice(1, 6).map((s) => (
                  <Image key={s.id} source={s.src} style={{ width: '19%', aspectRatio: 1 }} contentFit="contain" />
                ))}
              </View>
            </Press>
          ))}
        </View>
      </ScrollView>
      <PackSheet packId={open} onClose={() => setOpen(null)} />
    </Screen>
  );
}
