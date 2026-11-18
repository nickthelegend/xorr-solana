/**
 * Top calls right now (2026-11-18): the crew calls doing best since their entry, as a row of cards on Home.
 *
 * Read from the person's own crews (`/crews/feed`) and the public crews' rooms, priced at the live mark the call card in
 * a room uses, and ranked by the move in the caller's favour. Every figure is a real call at a real price; with no
 * priced call there is no row at all rather than an empty shelf.
 */
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { crewApi, type CrewMessage } from '@/crew/api';
import { callMove } from '@/crew/callMove';
import { useCallPrices } from '@/crew/useCallPrices';
import { useCachedAsync } from '@/data/cache';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { AssetMark, Press, Text, WalletMark, colors, percent, pnlTone, price, radius, space } from '@/ui';

type Pick = CrewMessage & { crewId: string; crewName: string };

async function readCalls(): Promise<Pick[]> {
  const [mine, open] = await Promise.all([
    crewApi.feed().catch(() => ({ calls: [] })),
    crewApi.list('discover').catch(() => ({ scope: 'discover', crews: [] })),
  ]);
  const rooms = await Promise.all(
    open.crews.slice(0, 4).map((c) =>
      crewApi
        .messages(c.id)
        .then((r) => r.messages.map((m) => ({ ...m, crewId: c.id, crewName: c.name })))
        .catch(() => [] as Pick[]),
    ),
  );
  const all = [...mine.calls.map((m) => ({ ...m, crewId: m.crew.id, crewName: m.crew.name })), ...rooms.flat()];
  const seen = new Set<number>();
  return all.filter((m) => m.kind === 'call' && m.call && !seen.has(m.id) && (seen.add(m.id), true));
}

const CARD_W = 156;

export function TopCalls() {
  const router = useRouter();
  const state = useCachedAsync('home:top-calls', readCalls, []);
  const priceOf = useCallPrices();
  const ranked = useMemo(
    () =>
      (state.data ?? [])
        .map((m) => ({ m, now: priceOf(m.call!), move: callMove(m.call!, priceOf(m.call!)) }))
        .filter((r) => r.move != null)
        .sort((a, b) => b.move! - a.move!)
        .slice(0, 6),
    [state.data, priceOf],
  );
  const logos = useLogos(ranked.map((r) => r.m.call!.market.replace(/[-/].*$/, '')));
  if (!ranked.length) return null;
  return (
    <View style={{ gap: space.s10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="cardTitle">Top calls right now</Text>
        <Press accessibilityRole="link" accessibilityLabel="Open crews" onPress={() => router.push('/crew')}>
          <Text variant="secondary" color={colors.accent}>
            Crews ›
          </Text>
        </Press>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s10 }}>
        {ranked.map(({ m, move }) => {
          const call = m.call!;
          const base = call.market.replace(/[-/].*$/, '');
          return (
            <Press
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.author.walletShort} called ${call.side} ${call.market}, ${percent(move!)} since the call. Open the crew`}
              onPress={() => router.push(`/crew/${m.crewId}`)}
              style={{
                width: CARD_W,
                padding: space.s12,
                gap: space.s10,
                borderRadius: radius.tile,
                backgroundColor: colors.card,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <WalletMark address={m.author.wallet} size={22} />
                <Text variant="secondarySm" numberOfLines={1} style={{ flex: 1 }}>
                  {m.author.walletShort}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <AssetMark
                  gradient={assetGradient(base)}
                  {...(call.kind === 'stocks' ? logoProps(logos, base) : perpLogoProps(logos, base))}
                  size={20}
                />
                <Text variant="secondary" color={colors.ink70} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {`${call.side === 'short' || call.side === 'sell' || call.side === 'no' ? 'Short' : 'Long'} ${base}${call.leverage && call.kind === 'perps' ? ` ${call.leverage}×` : ''}`}
                </Text>
              </View>
              <View style={{ gap: space.s2 }}>
                <Text
                  variant="cardTitleLg"
                  figure="market"
                  color={
                    pnlTone(move!, 1) === 'up' ? colors.up : pnlTone(move!, 1) === 'down' ? colors.down : colors.ink
                  }
                >
                  {percent(move!)}
                </Text>
                <Text variant="secondarySm" color={colors.ink45} figure="market" numberOfLines={1}>
                  {call.entryPrice != null ? `from ${price(call.entryPrice)}` : m.crewName}
                </Text>
              </View>
            </Press>
          );
        })}
      </ScrollView>
    </View>
  );
}
