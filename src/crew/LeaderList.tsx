/**
 * The callers people copy most (2026-11-13), shared by the Crews screen's Top callers tab and the leaderboard screen.
 *
 * 2026-11-19, after Clashy's leaderboard: the top three stand on a podium (second, first, third, the first raised) with
 * the gold, silver and bronze glass medals, and everyone from fourth down is a row. A podium place nobody holds yet is
 * an open step, never a made-up caller.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Press, Text, WalletMark, colors, divider, radius, size, space } from '@/ui';
import { GlassIcon, type GlassIconName } from '@/ui/GlassIcon';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import type { Leader } from './api';

function plural(n: number, word: string, many = `${word}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? word : many}`;
}

const MEDAL: Record<1 | 2 | 3, GlassIconName> = { 1: 'medal-gold', 2: 'medal-silver', 3: 'medal-bronze' };
/** How tall each step stands, first in the middle and highest. */
const STEP: Record<1 | 2 | 3, number> = { 1: 74, 2: 54, 3: 40 };
/** The podium arrives third, second, first, so the top spot lands last; each medal settles in after its place. */
const BEAT: Record<1 | 2 | 3, number> = { 3: 0, 2: 1, 1: 2 };

function PodiumPlace({ place, leader }: { place: 1 | 2 | 3; leader: Leader | undefined }) {
  const router = useRouter();
  const first = place === 1;
  const mark = first ? 60 : 48;
  return (
    <Rise index={BEAT[place]} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
      {leader ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Rank ${place}, ${leader.walletShort}, ${plural(leader.copies, 'copy', 'copies')}. Open their profile`}
          onPress={() => router.push(`/u/${leader.wallet}`)}
          style={{ alignItems: 'center', gap: space.s6, paddingBottom: space.s10 }}
        >
          <View>
            <WalletMark address={leader.wallet} size={mark} />
            <PopIn index={BEAT[place] + 2} style={{ position: 'absolute', right: -10, bottom: -8 }}>
              <GlassIcon name={MEDAL[place]} size={first ? 32 : 28} />
            </PopIn>
          </View>
          <Text variant="rowTitle" figure="market" numberOfLines={1} style={{ marginTop: space.s4 }}>
            {leader.walletShort}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {plural(leader.copies, 'copy', 'copies')}
          </Text>
        </Press>
      ) : (
        <View style={{ alignItems: 'center', gap: space.s6, paddingBottom: space.s10 }} accessibilityLabel={`Rank ${place} is open`}>
          <View style={{ width: mark, height: mark, borderRadius: mark / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.ink40 }} />
          <Text variant="meta" color={colors.ink40} style={{ marginTop: space.s4 }}>
            Open spot
          </Text>
        </View>
      )}
      <View
        style={{
          alignSelf: 'stretch',
          height: STEP[place],
          marginHorizontal: space.s4,
          borderTopLeftRadius: radius.tileSm,
          borderTopRightRadius: radius.tileSm,
          backgroundColor: first ? colors.control : colors.surfaceAlt,
          alignItems: 'center',
          paddingTop: space.s8,
        }}
      >
        <Text variant="title" color={first ? colors.rankFirst : colors.ink55}>
          {String(place)}
        </Text>
      </View>
    </Rise>
  );
}

export function LeaderList({ leaders }: { leaders: readonly Leader[] }) {
  const router = useRouter();
  const byRank = (r: number) => leaders.find((l) => l.rank === r);
  const rest = leaders.filter((l) => l.rank > 3);
  return (
    <View>
      {leaders.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: space.s8, marginBottom: space.s12 }}>
          <PodiumPlace place={2} leader={byRank(2)} />
          <PodiumPlace place={1} leader={byRank(1)} />
          <PodiumPlace place={3} leader={byRank(3)} />
        </View>
      ) : null}
      {/* §8 Top callers from fourth down: rank, the caller's mark, their record, and how often they are copied. */}
      {rest.map((l, i) => (
        <ListRise key={l.userId} index={i} from={3}>
          <Press
            accessibilityRole="button"
            accessibilityLabel={`Rank ${l.rank}, ${l.walletShort}. Open their profile`}
            onPress={() => router.push(`/u/${l.wallet}`)}
            style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: size.listRow }, divider]}
          >
            <Text variant="rowValue" color={colors.ink55} style={{ width: 24 }}>
              {l.rank}
            </Text>
            <WalletMark address={l.wallet} size={size.listMark} />
            <View style={{ flex: 1, gap: space.s2 }}>
              <Text variant="rowTitle" figure="market">
                {l.walletShort}
              </Text>
              <Text variant="meta">
                {`${plural(l.calls, 'call')} · ${plural(l.crews, 'crew')}`}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
              <Text variant="rowValue">{l.copies.toLocaleString('en-US')}</Text>
              <Text variant="label">copies</Text>
            </View>
          </Press>
        </ListRise>
      ))}
      <Text variant="label" style={{ marginTop: space.s12 }}>
        Ranked by copies in public crews
      </Text>
    </View>
  );
}
