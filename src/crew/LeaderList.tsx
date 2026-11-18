/**
 * The callers people copy most, as rows that open each caller's profile (2026-11-13). Shared by the Crews screen's
 * Top callers tab and the leaderboard screen.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Press, Text, WalletMark, colors, divider, size, space } from '@/ui';
import type { Leader } from './api';

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}

export function LeaderList({ leaders }: { leaders: readonly Leader[] }) {
  const router = useRouter();
  // §8 Top callers: rank, the caller's mark, their record, and how often they are copied on the right.
  return (
    <View>
      {leaders.map((l) => (
        <Press
          key={l.userId}
          accessibilityRole="button"
          accessibilityLabel={`Rank ${l.rank}, ${l.walletShort}. Open their profile`}
          onPress={() => router.push(`/u/${l.wallet}`)}
          style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: size.listRow }, divider]}
        >
          <Text variant="rowValue" color={l.rank === 1 ? colors.rankFirst : colors.ink55} style={{ width: 24 }}>
            {l.rank}
          </Text>
          <WalletMark address={l.wallet} size={size.listMark} />
          <View style={{ flex: 1, gap: space.s2 }}>
            <Text variant="rowTitle" figure="market">
              {l.walletShort}
            </Text>
            <Text variant="meta">
              {`${plural(l.calls, 'call')} \u00B7 ${plural(l.crews, 'crew')}`}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
            <Text variant="rowValue">{l.copies.toLocaleString('en-US')}</Text>
            <Text variant="label">copies</Text>
          </View>
        </Press>
      ))}
      <Text variant="label" style={{ marginTop: space.s12 }}>
        Ranked by copies in public crews
      </Text>
    </View>
  );
}
