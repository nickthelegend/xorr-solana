/**
 * The callers people copy most, as rows that open each caller's profile (2026-11-13). Shared by the Crews screen's
 * Top callers tab and the leaderboard screen.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Press, Text, colors, divider, space } from '@/ui';
import { CrewAvatar } from './CrewAvatar';
import type { Leader } from './api';

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}

export function LeaderList({ leaders }: { leaders: readonly Leader[] }) {
  const router = useRouter();
  return (
    <View>
      {leaders.map((l) => (
        <Press
          key={l.userId}
          accessibilityRole="button"
          accessibilityLabel={`Rank ${l.rank}, ${l.walletShort}. Open their profile`}
          onPress={() => router.push(`/u/${l.wallet}`)}
          style={[
            { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 },
            divider,
          ]}
        >
          <Text
            variant="cardTitle"
            color={l.rank === 1 ? colors.rankFirst : colors.ink45}
            style={{ width: 28 }}
          >
            {l.rank}
          </Text>
          <CrewAvatar name={l.walletShort} size={36} />
          <View style={{ flex: 1 }}>
            <Text variant="rowPrimary" figure="market">
              {l.walletShort}
            </Text>
            <Text variant="secondarySm" color={colors.ink45}>
              {plural(l.calls, 'call')} · {plural(l.crews, 'crew')}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="value">{l.copies.toLocaleString('en-US')}</Text>
            <Text variant="secondarySm" color={colors.ink45}>
              copies
            </Text>
          </View>
        </Press>
      ))}
      <Text variant="footnote" color={colors.ink38} style={{ marginTop: space.s12 }}>
        Ranked by how many times members copied their calls, in public crews.
      </Text>
    </View>
  );
}
