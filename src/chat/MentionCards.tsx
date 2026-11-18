/**
 * Live quotes for what an agent's answer named (2026-11-13).
 *
 * The agent may not write a figure, so "GOOGLx and AAPLx are rising" left the person to go and look. The server returns
 * the instruments a reply named; this puts each one's price and day change under the sentence, read from the same
 * cached lists the Trade tab shows, and a tap opens its page. A name the lists do not have right now shows no price
 * rather than an invented one.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import type { Mention } from '@/bot/message';
import { useCachedAsync } from '@/data/cache';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { system } from '@/data/system';
import { assetGradient } from '@/design/gradients';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { Icon } from '@/design/Icon';
import { AssetMark, Press, Text, percent, pnlTone, price, space } from '@/ui';
import { chat, chatShadow, chatType } from './theme';

type Quote = { price: number | null; change: number | null; href: Href; image?: string | null };

export function MentionCards({
  mentions,
  onOpen,
}: {
  mentions: readonly Mention[];
  onOpen?: (href: Href) => void;
}) {
  const router = useRouter();
  const kinds = new Set(mentions.map((m) => m.kind));
  // Only the lists this reply needs are read. An unneeded one gets a key of its own, so its empty answer never
  // replaces the Trade tab's cached list under the shared key.
  const need = (k: Mention['kind'], key: string) => (kinds.has(k) ? key : `mentions:unused:${k}`);
  const stocks = useCachedAsync(need('stocks', 'xstocks'), () =>
    kinds.has('stocks') ? system.xstocks() : Promise.resolve(null),
  );
  const perps = useCachedAsync(need('perps', 'perps:all'), () =>
    kinds.has('perps') ? shellApi.allPerps() : Promise.resolve(null),
  );
  const hot = useCachedAsync(need('memes', 'memes:trending:'), () =>
    kinds.has('memes') ? memes.feed('trending') : Promise.resolve(null),
  );
  const logos = useLogos(mentions.filter((m) => m.kind !== 'memes').map((m) => m.symbol));

  const quoteFor = (m: Mention): Quote => {
    if (m.kind === 'stocks') {
      const r = stocks.data?.rows.find((x) => x.symbol === m.symbol);
      return {
        price: r?.price ?? null,
        change: r?.change24hPct ?? null,
        href: { pathname: '/venue-market', params: { kind: 'stocks', venue: 'jupiter', market: m.symbol } },
      };
    }
    if (m.kind === 'perps') {
      const hit = perps.data?.rows.find(({ row }) => row.market.replace(/[-/].*$/, '') === m.market);
      return {
        price: hit?.row.markPrice ?? null,
        change: null,
        href: hit
          ? { pathname: '/venue-market', params: { kind: 'perps', venue: hit.venues[0]!, market: hit.row.market } }
          : '/trade?kind=perps',
      };
    }
    const pools = (hot.data as { pools?: import('@/memes/api').MemePool[] } | null)?.pools ?? [];
    const p = pools.find((x) => x.mint === m.market);
    return {
      price: p?.priceUsd ?? null,
      change: p?.change24hPct ?? null,
      image: p?.imageUrl ?? m.image ?? null,
      href: {
        pathname: '/venue-market',
        params: { kind: 'memes', venue: 'jupiter', market: m.market, ...(m.image ? { seedImage: m.image } : {}) },
      },
    };
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s8 }}>
      {mentions.map((m) => {
        const q = quoteFor(m);
        const label = m.kind === 'perps' ? `${m.symbol} perp` : m.symbol;
        return (
          <Press
            key={`${m.kind}:${m.market}`}
            accessibilityRole="button"
            accessibilityLabel={`Open ${label}${q.price != null ? `, ${price(q.price)}` : ''}`}
            onPress={() => (onOpen ? onOpen(q.href) : router.push(q.href))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s8,
              minHeight: 44,
              paddingLeft: space.s8,
              paddingRight: space.s12,
              borderRadius: 14,
              backgroundColor: chat.card,
              borderWidth: 1,
              borderColor: chat.cardBorder,
              boxShadow: chatShadow,
            }}
          >
            <AssetMark
              gradient={assetGradient(m.symbol)}
              {...(m.kind === 'memes'
                ? { uri: q.image ?? null }
                : m.kind === 'perps'
                  ? perpLogoProps(logos, m.symbol)
                  : logoProps(logos, m.symbol))}
              size={26}
            />
            <View>
              <Text color={chat.ink} style={chatType.chip} numberOfLines={1}>
                {label}
              </Text>
              <View style={{ flexDirection: 'row', gap: space.s6 }}>
                <Text color={chat.inkSoft} style={chatType.chip}>
                  {q.price != null ? price(q.price) : 'Open'}
                </Text>
                {q.change != null ? (
                  <Text
                    color={
                      pnlTone(q.change, 1) === 'up' ? chat.up : pnlTone(q.change, 1) === 'down' ? chat.down : chat.inkSoft
                    }
                    style={chatType.chip}
                  >
                    {percent(q.change)}
                  </Text>
                ) : null}
              </View>
            </View>
            {/* The card opens the market: said with the chevron every other row in the app uses. */}
            <View style={{ marginLeft: space.s4 }}>
              <Icon name="chevron" size={12} color={chat.inkSoft} />
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}
