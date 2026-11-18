/**
 * "From your crews" on Home (LAYOUT-BLUEPRINT §1 block 7, after fomo's top-trades strip): a row of cards, each one call
 * with the caller, the call, the move since it and the entry. fomo shows strangers' wins; these are the calls of the
 * person's own crews, priced now.
 *
 * In no crew, the cards come from the public top callers' calls instead, under "Top callers". With neither, the strip
 * is gone. Every figure is real: the entry is the call's own, and the move is `callMove` against the live price.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { crewApi, callTitle, since, type CrewMessage } from '@/crew/api';
import { callMove } from '@/crew/callMove';
import { useCallPrices } from '@/crew/useCallPrices';
import { ChangePill, Press, SectionHeader, Text, WalletMark, colors, percent, pnlTone, price, radius, space } from '@/ui';

type Card = CrewMessage & { crew: { id: string; name: string } };

export function CrewCalls() {
  const router = useRouter();
  const now = useCallPrices();
  const feed = useCachedAsync('home:crew-feed', () => crewApi.feed(), []);
  const mine = (feed.data?.calls ?? []).filter((c) => c.call);
  // In no crew: the top callers' public calls. Read only when the person's own feed came back empty.
  const publicCalls = useCachedAsync(
    'home:top-calls',
    async () => {
      if (feed.loading || mine.length) return [] as Card[];
      const { leaders } = await crewApi.leaderboard();
      const profiles = await Promise.allSettled(leaders.slice(0, 3).map((l) => crewApi.trader(l.wallet)));
      return profiles.flatMap((p) => (p.status === 'fulfilled' ? p.value.calls : [])).filter((c) => c.call) as Card[];
    },
    [feed.loading, mine.length],
  );
  const own = mine.length > 0;
  const cards: Card[] = (own ? mine : (publicCalls.data ?? []))
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 8);
  if (!cards.length) return null;
  return (
    <View style={{ gap: space.s12 }} testID="home-crew-calls">
      <SectionHeader
        title={own ? 'From your crews' : 'Top callers'}
        action="Crews"
        onAction={() => router.push('/crews')}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s10 }}>
        {cards.map((m) => {
          const call = m.call!;
          const move = callMove(call, now(call));
          return (
            <Press
              key={`${m.crew.id}:${m.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${callTitle(call)} by ${m.author.walletShort} in ${m.crew.name}`}
              onPress={() => router.push({ pathname: '/crew/[id]', params: { id: m.crew.id } })}
              style={{
                width: 168,
                height: 116,
                borderRadius: radius.tile,
                backgroundColor: colors.surfaceAlt,
                padding: space.s12,
                justifyContent: 'space-between',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <WalletMark address={m.author.wallet} size={24} />
                <Text variant="meta" numberOfLines={1} style={{ flex: 1 }}>
                  {m.author.walletShort}
                </Text>
                <Text variant="label">{since(m.createdAt)}</Text>
              </View>
              <Text variant="rowTitle" numberOfLines={1}>
                {callTitle(call)}
              </Text>
              {move === null ? (
                <Text variant="meta">Not priced now</Text>
              ) : (
                <ChangePill label={percent(move)} tone={pnlTone(move, 1)} />
              )}
              <Text variant="meta" numberOfLines={1}>
                {call.entryPrice != null ? `from ${price(call.entryPrice)}` : m.crew.name}
              </Text>
            </Press>
          );
        })}
      </ScrollView>
    </View>
  );
}
