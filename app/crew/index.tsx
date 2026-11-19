/**
 * Crews (LAYOUT-BLUEPRINT §8, after fomo's Clans and Polymarket's Squads join row): text tabs Yours · Discover · Top
 * callers, a search, the invite-code row, and 72pt crew rows. A member's row shows how many calls the crew has made; the
 * 30-day call pill waits for an endpoint that averages the crew's calls (the blueprint's data gap).
 */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrews } from '@/web/crews/WebCrews';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { crewApi, since, type CrewSummary } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { JoinWithCodeRow } from '@/crew/JoinWithCode';
import { LeaderList } from '@/crew/LeaderList';
import {
  Button,
  EmptyLine,
  ListRow,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  Press,
  Screen,
  Text,
  TextTabs,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { Float } from '@/ui/Float';
import { ListRise } from '@/ui/ListRise';
import { TabFade } from '@/ui/TabFade';

// Three agents huddled with a megaphone (2026-11-19 ChatGPT scene), for a crew list with nothing in it yet.
const EMPTY_CREW = require('../../assets/art/scenes/crew.png');
// The agent on the winners' podium (2026-11-19 ChatGPT scene), for a callers' board with nobody on it yet.
const TOP_CALLER = require('../../assets/art/scenes/leaderboard.png');

type Tab = 'mine' | 'discover' | 'callers';

/** A desktop window gets the three-pane crews page (`src/web/crews`); a phone keeps this screen. */
export default function DiscoverCrewsRoute() {
  return useDesktop() ? <WebCrews /> : <DiscoverCrews />;
}

export function DiscoverCrews({ initialTab }: { initialTab?: 'crews' | 'callers' | 'mine' }) {
  const router = useRouter();
  const back = useGoBack();
  const [chosen, setChosen] = useState<Tab | undefined>(
    initialTab === 'callers' ? 'callers' : initialTab === 'crews' ? 'discover' : initialTab,
  );
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const mine = useCachedAsync('crews:mine', () => crewApi.list('mine'), []);
  const list = useCachedAsync(`crews:discover:${query}`, () => crewApi.list('discover', query), []);
  const leaders = useCachedAsync('crews:leaders', () => crewApi.leaderboard(), []);
  // Opened without a tab: your crews when you have one, the public ones when you have none.
  const tab: Tab = chosen ?? (mine.data?.crews.length ? 'mine' : 'discover');
  const shown = tab === 'mine' ? mine : list;
  const crews = (shown.data?.crews ?? []).filter(
    (c) => tab !== 'mine' || !query || `${c.name} ${c.handle}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Screen>
      {/* G2b, a stack header: back, the title, and + for a new crew. */}
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <HeaderIcon name="back" label="Back" onPress={back} />
        <Text variant="title" style={{ flex: 1 }}>
          Crews
        </Text>
        <HeaderIcon name="plus" label="Create a crew" onPress={() => router.push('/crew/new')} testID="crews-new" />
      </View>
      <TextTabs
        testID="crews-tabs"
        options={[
          { value: 'mine', label: 'Yours' },
          { value: 'discover', label: 'Discover' },
          { value: 'callers', label: 'Top callers' },
        ]}
        value={tab}
        onChange={setChosen}
      />
      {tab !== 'callers' ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s8,
            height: size.search,
            marginTop: space.s8,
            paddingHorizontal: space.s14,
            borderRadius: radius.card,
            backgroundColor: colors.inputBg,
          }}
        >
          <Icon name="search" size={16} color={colors.ink55} />
          <TextInput
            accessibilityLabel="Search crews"
            placeholder="Search crews"
            placeholderTextColor={colors.ink55}
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            style={[typeScale.body, { flex: 1, color: colors.ink, height: size.search }]}
          />
        </View>
      ) : null}
      <TabFade tab={tab} style={{ flex: 1 }}>
        <ScrollView keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: space.s12, paddingBottom: space.s30 }}>
          {tab === 'callers' ? (
            leaders.error ? (
              <NoticeRow text="Top callers didn’t load" onAction={leaders.reload} />
            ) : leaders.loading ? (
              <LoadingRows count={6} />
            ) : leaders.data?.leaders.length ? (
              <LeaderList leaders={leaders.data.leaders} />
            ) : (
              <EmptyLine title="No calls copied yet" line="Callers rank by how often members copy them" art={TOP_CALLER} />
            )
          ) : (
            <>
              {!query ? <JoinWithCodeRow /> : null}
              {crews.length && !shown.error && !shown.loading ? (
                <Text variant="section" style={{ marginTop: space.s20, marginBottom: space.s4 }}>
                  {tab === 'mine' ? 'Your crews' : query ? 'Matches' : 'Public crews'}
                </Text>
              ) : null}
              {shown.error ? (
                <NoticeRow text="Crews didn’t load" onAction={shown.reload} style={{ marginTop: space.s8 }} />
              ) : shown.loading ? (
                <LoadingRows count={5} />
              ) : crews.length ? (
                <>
                  {crews.map((c, i) => (
                    <ListRise key={c.id} index={i}>
                      <CrewRow crew={c} onOpen={() => router.push(`/crew/${c.id}`)} />
                    </ListRise>
                  ))}
                  {/*
                    A short public list ends in the way to make one, with the crew scene (2026-11-19): one crew used to sit
                    above an empty screen.
                  */}
                  {!query && crews.length < 5 ? (
                    <Press
                      onPress={() => (tab === 'mine' ? setChosen('discover') : router.push('/crew/new'))}
                      accessibilityRole="button"
                      accessibilityLabel={tab === 'mine' ? 'Discover more crews' : 'Start your own crew'}
                      style={{
                        marginTop: space.s24,
                        borderRadius: radius.card,
                        backgroundColor: colors.surfaceAlt,
                        padding: space.s16,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space.s12,
                      }}
                    >
                      <View style={{ flex: 1, gap: space.s4 }}>
                        <Text variant="rowTitle">{tab === 'mine' ? 'Find more crews' : 'Start your own crew'}</Text>
                        <Text variant="meta">
                          {tab === 'mine'
                            ? 'Public crews post calls with an entry and a stop; copy any at your own size.'
                            : 'Post calls with an entry and a stop; members copy them at their own size.'}
                        </Text>
                        <Text variant="control" color={colors.accent} style={{ marginTop: space.s6 }}>
                          {tab === 'mine' ? 'Discover crews' : 'Create a crew'}
                        </Text>
                      </View>
                      <Float>
                        <Image source={EMPTY_CREW} style={{ width: 96, height: 96 }} resizeMode="contain" accessibilityIgnoresInvertColors />
                      </Float>
                    </Press>
                  ) : null}
                </>
              ) : tab === 'mine' && !query ? (
                <EmptyLine
                  title="No crews yet"
                  line="Callers post calls; copy them at your size"
                  action="Discover crews"
                  onAction={() => setChosen('discover')}
                  art={EMPTY_CREW}
                />
              ) : (
                <EmptyLine
                  title={query ? 'No crews match' : 'No public crews yet'}
                  action="Create a crew"
                  onAction={() => router.push('/crew/new')}
                  art={EMPTY_CREW}
                />
              )}
            </>
          )}
        </ScrollView>
      </TabFade>
    </Screen>
  );
}

/** One crew, 72 tall: its crest, the name with Public or Invite, the counts, and Join or its call count on the right. */
function CrewRow({ crew, onOpen }: { crew: CrewSummary; onOpen: () => void }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const meta = [
    plural(crew.memberCount, 'member'),
    plural(crew.callCount, 'call'),
    crew.lastMessage ? `active ${since(crew.lastMessage.createdAt)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <ListRow
      testID={`crew-row-${crew.handle}`}
      mark={<CrewAvatar name={crew.name} size={48} />}
      title={crew.name}
      badge={<MiniBadge label={crew.privacy === 'invite' ? 'Invite' : 'Public'} />}
      meta={meta}
      onPress={onOpen}
      accessibilityLabel={`Open ${crew.name}`}
      style={{ minHeight: 72 }}
      trailing={
        crew.myRole ? (
          <Text variant="meta">{crew.myRole === 'member' ? 'Member' : crew.myRole === 'owner' ? 'Owner' : 'Caller'}</Text>
        ) : (
          <Button
            label="Join"
            variant="accent"
            height={size.chipH}
            loading={busy}
            style={{ minWidth: 64, paddingHorizontal: space.s14 }}
            onPress={async () => {
              setBusy(true);
              try {
                await crewApi.join(crew.id);
                toast.success(`Joined ${crew.name}`);
                router.push(`/crew/${crew.id}`);
              } catch (e) {
                toast.error('Could not join', apiReason(e) ?? undefined);
              } finally {
                setBusy(false);
              }
            }}
          />
        )
      }
    />
  );
}

/** "1 call", "3 calls". */
function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}
