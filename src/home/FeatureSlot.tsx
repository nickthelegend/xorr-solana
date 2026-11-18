/**
 * Home's feature slot (LAYOUT-BLUEPRINT §1 block 9): one 72pt card that swipes between XORR's own features, the way
 * Binance and Bitget keep one banner slot, with a dots indicator under it. No ads, nothing bought: the market deck,
 * xorrpad, the Strategy Market, and the perps setup while setup is not done.
 */
import React, { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { Icon, type IconName } from '@/design/Icon';
import { useStore } from '@/state/store';
import { onboardingApi } from '@/trade/onboarding';
import { Press, Text, colors, radius, space } from '@/ui';

type Slide = { key: string; title: string; line: string; href: string; icon: IconName | 'deck' };

const GUTTER = space.gutter;

export function FeatureSlot() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const owner = useStore((s) => s.wallet?.address);
  const [page, setPage] = useState(0);
  // The perps card shows only while Phoenix says this wallet still has setup to do.
  const setup = useAsync(
    () => (owner ? onboardingApi.venue('phoenix', owner).catch(() => null) : Promise.resolve(null)),
    [owner],
  );
  const slides: Slide[] = [
    { key: 'deck', title: 'Swipe the market', line: 'Right to buy, left to skip, up to watch', href: '/deck', icon: 'deck' },
    ...(setup.data?.needs === 'onboarding'
      ? [{ key: 'perps', title: 'Set up perps', line: 'One signature on Phoenix, then trade', href: '/perps-setup?venue=phoenix', icon: 'candles' as const }]
      : []),
    { key: 'market', title: 'Strategy Market', line: 'Strategies proven live, checked for luck', href: '/market', icon: 'strategies' },
    { key: 'pad', title: 'xorrpad', line: 'Answer trade signals on the pad', href: '/pad', icon: 'device' },
  ];
  const cardW = width - GUTTER * 2;
  return (
    <View style={{ gap: space.s8 }} testID="home-feature-slot">
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / cardW))}
        style={{ marginHorizontal: -GUTTER }}
        contentContainerStyle={{ paddingHorizontal: GUTTER }}
        snapToInterval={cardW}
        decelerationRate="fast"
      >
        {slides.map((s) => (
          <Press
            key={s.key}
            testID={`home-feature-${s.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${s.title}. ${s.line}`}
            onPress={() => router.push(s.href as never)}
            style={{
              width: cardW,
              height: 72,
              borderRadius: radius.tile,
              backgroundColor: colors.surfaceAlt,
              paddingHorizontal: space.s14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s12,
            }}
          >
            {s.icon === 'deck' ? (
              <DeckGlyph />
            ) : (
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: radius.full,
                  backgroundColor: colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={s.icon} size={20} color={colors.accent} />
              </View>
            )}
            <View style={{ flex: 1, gap: space.s2 }}>
              <Text variant="rowTitle">{s.title}</Text>
              <Text variant="meta" numberOfLines={1}>
                {s.line}
              </Text>
            </View>
            <Icon name="chevron" size={14} color={colors.ink55} />
          </Press>
        ))}
      </ScrollView>
      {slides.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.s6 }}>
          {slides.map((s, i) => (
            <View
              key={s.key}
              style={{
                width: i === page ? 14 : 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: i === page ? colors.accent : colors.switchOff,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Three cards fanned like the deck they open: a still picture, not an animation. */
function DeckGlyph() {
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44" accessibilityElementsHidden importantForAccessibility="no">
      <Rect x={9} y={6} width={22} height={30} rx={6} fill={colors.control} stroke={colors.ghostBorder} transform="rotate(-14 20 21)" />
      <Rect x={13} y={6} width={22} height={30} rx={6} fill={colors.control} stroke={colors.ghostBorder} transform="rotate(12 24 21)" />
      <Rect x={11} y={7} width={22} height={30} rx={6} fill={colors.surfaceAlt} stroke={colors.selectedBorder} />
      <Path
        d="M14.5 29 L18.5 24.5 L21.5 26.5 L25.5 19 L29.5 21"
        fill="none"
        stroke={colors.accent}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={29.5} cy={21} r={1.8} fill={colors.ink} />
    </Svg>
  );
}
