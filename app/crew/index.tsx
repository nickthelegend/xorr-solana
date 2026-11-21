/**
 * Clubs (2026-11-21), in Clashy's Squads arrangement: the large title with Start a club, where you stand, the top clubs
 * as cards you swipe through, a search, your best club, then every club ranked. A club's figure is its last 30 days of
 * calls priced at live prices (`src/chats/club/record.ts`): the average move in the callers' favour and how many are up.
 * A club with no call that can be priced shows a dash, never a zero.
 */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrews } from '@/web/crews/WebCrews';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { NotSignedIn, apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { crewApi, since } from '@/crew/api';
import { useCallPrices } from '@/crew/useCallPrices';
import { JoinWithCodeRow } from '@/crew/JoinWithCode';
import { chatsApi, type TopClub } from '@/chats/api';
import { ClubFace } from '@/chats/Faces';
import { clubRecord, ranked, type ClubRecord } from '@/chats/club/record';
import {
  BackButton,
  Button,
  EmptyLine,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  Press,
  Price,
  Screen,
  Text,
  colors,
  divider,
  percent,
  pnlTone,
  radius,
  signIn,
  size,
  space,
  typeScale,
} from '@/ui';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

// Three agents huddled with a megaphone (2026-11-19 ChatGPT scene), for a club list with nothing in it yet.
const EMPTY_CREW = require('../../assets/art/scenes/crew.png');
// The agent on the winners' podium (2026-11-19 ChatGPT scene), for the top callers row.
const TOP_CALLER = require('../../assets/art/top-caller.png');

/** A desktop window gets the three-pane crews page (`src/web/crews`); a phone keeps this screen. */
export default function DiscoverClubsRoute() {
  return useDesktop() ? <WebCrews /> : <DiscoverClubs />;
}

export function DiscoverClubs() {
  const router = useRouter();
  const back = useGoBack();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const top = useCachedAsync(`clubs:top:${query}`, () => chatsApi.top(query), [query]);
  useFreshOnReturn(top);
  const priceOf = useCallPrices();
  const signedOut = top.error instanceof NotSignedIn;

  const clubs = top.data?.clubs ?? [];
  const records = new Map(clubs.map((c) => [c.id, clubRecord(c.calls30d, priceOf)]));
  const recordOf = (c: TopClub) => records.get(c.id)!;
  const order = ranked(clubs, recordOf);
  const rank = new Map(order.map((c, i) => [c.id, i + 1]));
  const mine = order.filter((c) => c.myRole);
  const best = mine[0];

  return (
    <Screen gutter="none">
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter }}>
        <BackButton onPress={back} />
        <View style={{ flex: 1 }} />
        <Press
          testID="clubs-new"
          accessibilityRole="button"
          accessibilityLabel="Start a club"
          onPress={() => (signedOut ? signIn() : router.push('/crew/new'))}
          style={{
            height: 36,
            paddingHorizontal: space.s14,
            borderRadius: radius.full,
            backgroundColor: colors.control,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s6,
          }}
        >
          <Icon name="plus" size={15} color={colors.accent} />
          <Text variant="pill">Start a club</Text>
        </Press>
      </View>
      <ScrollView
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.s44 }}
      >
        <Rise index={0} style={{ paddingHorizontal: space.gutter, gap: space.s4 }}>
          <Text variant="displayM">Clubs</Text>
          {mine.length ? (
            <Text variant="meta">
              {`You’re in ${mine.length} club${mine.length === 1 ? '' : 's'} · best #${rank.get(best!.id)}`}
            </Text>
          ) : null}
        </Rise>

        {signedOut ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <EmptyLine title="Trade with a club" line="Sign in to join one" action="Sign in" onAction={signIn} art={EMPTY_CREW} />
          </View>
        ) : (
          <>
            {!query && order.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: space.s16 }}
                contentContainerStyle={{ gap: space.s10, paddingHorizontal: space.gutter }}
              >
                {order.slice(0, 6).map((c, i) => (
                  <ListRise key={c.id} index={i}>
                    <TopCard club={c} rank={i + 1} record={recordOf(c)} onPress={() => router.push(`/crew/${c.id}/info`)} />
                  </ListRise>
                ))}
              </ScrollView>
            ) : null}

            <View style={{ paddingHorizontal: space.gutter, marginTop: space.s16 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s8,
                  height: size.search,
                  paddingHorizontal: space.s14,
                  borderRadius: radius.card,
                  backgroundColor: colors.control,
                }}
              >
                <Icon name="search" size={15} color={colors.ink55} />
                <TextInput
                  testID="clubs-search"
                  accessibilityLabel="Search clubs"
                  placeholder="Search clubs"
                  placeholderTextColor={colors.ink55}
                  value={q}
                  onChangeText={setQ}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[typeScale.body, { flex: 1, color: colors.ink, height: size.search }]}
                />
              </View>
            </View>

            {top.error ? (
              <View style={{ paddingHorizontal: space.gutter, marginTop: space.s12 }}>
                <NoticeRow text="Clubs didn’t load" onAction={top.reload} />
              </View>
            ) : top.loading ? (
              <View style={{ paddingHorizontal: space.gutter }}>
                <LoadingRows count={5} />
              </View>
            ) : (
              <View style={{ paddingHorizontal: space.gutter }}>
                {best && !query ? (
                  <>
                    <Text variant="label" style={{ marginTop: space.s20, marginBottom: space.s6 }}>
                      Your best club
                    </Text>
                    <ClubRow club={best} rank={rank.get(best.id)!} record={recordOf(best)} highlight onOpen={() => router.push(`/crew/${best.id}`)} />
                  </>
                ) : null}
                {order.length ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: space.s20, marginBottom: space.s2 }}>
                    <Text variant="label" style={{ flex: 1 }}>
                      {query ? 'Matches' : 'All clubs'}
                    </Text>
                    <Text variant="label">30d calls</Text>
                  </View>
                ) : null}
                {order.map((c, i) => (
                  <ListRise key={c.id} index={i}>
                    <ClubRow
                      club={c}
                      rank={rank.get(c.id)!}
                      record={recordOf(c)}
                      onOpen={() => router.push(c.myRole ? `/crew/${c.id}` : `/crew/${c.id}/info`)}
                    />
                  </ListRise>
                ))}
                {!order.length ? (
                  <EmptyLine
                    title={query ? 'No clubs match' : 'No public clubs yet'}
                    action="Start a club"
                    onAction={() => router.push('/crew/new')}
                    art={EMPTY_CREW}
                  />
                ) : null}
                {!query ? (
                  <View style={{ marginTop: space.s12 }}>
                    <JoinWithCodeRow />
                    <Press
                      accessibilityRole="button"
                      accessibilityLabel="Top callers"
                      onPress={() => router.push('/crew/leaderboard')}
                      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64 }, divider]}
                    >
                      <Image source={TOP_CALLER} style={{ width: 44, height: 44 }} resizeMode="contain" accessibilityIgnoresInvertColors />
                      <Text variant="rowTitle" style={{ flex: 1 }}>
                        Top callers
                      </Text>
                      <Icon name="chevron" size={14} color={colors.ink55} />
                    </Press>
                    <StartCard onPress={() => router.push('/crew/new')} />
                  </View>
                ) : null}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/** "+4.2%" in the P&L colour, or a dash when nothing can be priced. */
function Return({ record, variant = 'rowValue' }: { record: ClubRecord; variant?: 'rowValue' | 'section' }) {
  if (record.avgPct == null) {
    return (
      <Text variant={variant} color={colors.ink55}>
        —
      </Text>
    );
  }
  return (
    <Price variant={variant} tone={pnlTone(record.avgPct)} figure="market">
      {percent(record.avgPct)}
    </Price>
  );
}

function hitLine(r: ClubRecord): string {
  if (!r.calls) return 'No calls yet';
  if (!r.priced) return `${r.calls} call${r.calls === 1 ? '' : 's'}`;
  return `${r.up}/${r.priced} up`;
}

/** One of the top clubs as a card: its place, crest, name, members and its 30-day figure. */
function TopCard({ club, rank, record, onPress }: { club: TopClub; rank: number; record: ClubRecord; onPress: () => void }) {
  return (
    <Press
      testID={`club-card-${club.handle}`}
      accessibilityRole="button"
      accessibilityLabel={`Number ${rank}, ${club.name}, ${club.memberCount} members. Open club`}
      onPress={onPress}
      style={{
        width: 164,
        padding: space.s14,
        borderRadius: radius.panel,
        backgroundColor: rank === 1 ? colors.accentBg : colors.surfaceAlt,
        gap: space.s8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <ClubFace name={club.name} size={52} />
        <Text variant="pill" color={rank === 1 ? colors.accent : colors.ink55}>
          {`#${rank}`}
        </Text>
      </View>
      <View style={{ gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {club.name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {`${club.memberCount} member${club.memberCount === 1 ? '' : 's'}${club.agentCount ? ` · ${club.agentCount} agent${club.agentCount === 1 ? '' : 's'}` : ''}`}
        </Text>
      </View>
      <View>
        <Return record={record} variant="section" />
        <Text variant="label">{record.priced ? `30d calls · ${hitLine(record)}` : hitLine(record)}</Text>
      </View>
    </Press>
  );
}

/** One club in the ranked list: its place, crest, name with its badges, the counts, and its 30-day figure. */
function ClubRow({
  club,
  rank,
  record,
  highlight = false,
  onOpen,
}: {
  club: TopClub;
  rank: number;
  record: ClubRecord;
  highlight?: boolean;
  onOpen: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const meta = [
    `${club.memberCount} member${club.memberCount === 1 ? '' : 's'}`,
    `${club.callCount} call${club.callCount === 1 ? '' : 's'}`,
    club.lastAt ? `active ${since(club.lastAt)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Press
      testID={`club-row-${club.handle}`}
      accessibilityRole="button"
      accessibilityLabel={`Number ${rank}, ${club.name}. ${meta}`}
      onPress={onOpen}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 70 },
        highlight
          ? { paddingHorizontal: space.s12, borderRadius: radius.panel, backgroundColor: colors.accentBg }
          : divider,
      ]}
    >
      <Text variant="pill" color={rank <= 3 ? colors.accent : colors.ink55} style={{ width: 22, textAlign: 'center' }}>
        {String(rank)}
      </Text>
      <ClubFace name={club.name} size={44} />
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
            {club.name}
          </Text>
          {club.myRole ? <MiniBadge label="In" /> : club.privacy === 'invite' ? <MiniBadge label="Invite" /> : null}
          {club.agentCount ? <MiniBadge label={`${club.agentCount} agent${club.agentCount === 1 ? '' : 's'}`} /> : null}
        </View>
        <Text variant="meta" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {club.myRole || highlight ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Return record={record} />
          <Text variant="label">{hitLine(record)}</Text>
        </View>
      ) : (
        <View style={{ alignItems: 'flex-end', gap: space.s4 }}>
          <Return record={record} />
          <Button
            label="Join"
            variant="accent"
            height={size.chipH}
            loading={busy}
            style={{ minWidth: 60, paddingHorizontal: space.s12 }}
            onPress={async () => {
              if (club.privacy === 'invite') return router.push(`/crew/${club.id}/info`);
              setBusy(true);
              try {
                await crewApi.join(club.id);
                toast.success(`Joined ${club.name}`);
                router.push(`/crew/${club.id}`);
              } catch (e) {
                toast.error('Could not join', apiReason(e) ?? undefined);
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      )}
    </Press>
  );
}

/** The last thing on the list: start your own, with the crest you would get. */
function StartCard({ onPress }: { onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel="Start your own club"
      onPress={onPress}
      style={{
        marginTop: space.s16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s12,
        padding: space.s14,
        borderRadius: radius.panel,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <Image source={EMPTY_CREW} style={{ width: 56, height: 56 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Text variant="section" style={{ flex: 1 }}>
        Start your own club
      </Text>
      <Icon name="chevron" size={14} color={colors.ink55} />
    </Press>
  );
}
