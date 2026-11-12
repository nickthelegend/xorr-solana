/** Discover crews and the callers people copy most. Public crews only; joining is one tap. */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrews } from '@/web/crews/WebCrews';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { crewApi, type CrewSummary } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { JoinWithCodeRow } from '@/crew/JoinWithCode';
import {
  BackButton,
  Button,
  EmptyState,
  IconButton,
  InlineError,
  LoadingRows,
  Press,
  Screen,
  Segmented,
  SheetCard,
  Text,
  border,
  colors,
  divider,
  radius,
  space,
  typeScale,
} from '@/ui';

/** A desktop window gets the three-pane crews page (`src/web/crews`); a phone keeps this screen. */
export default function DiscoverCrewsRoute() {
  return useDesktop() ? <WebCrews /> : <DiscoverCrews />;
}

export function DiscoverCrews({ initialTab = 'crews' }: { initialTab?: 'crews' | 'callers' }) {
  const router = useRouter();
  const back = useGoBack();
  const [tab, setTab] = useState<'crews' | 'callers'>(initialTab);
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const list = useCachedAsync(`crews:discover:${query}`, () => crewApi.list('discover', query), []);
  const leaders = useCachedAsync('crews:leaders', () => crewApi.leaderboard(), []);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={back} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Crews
        </Text>
        <IconButton
          name="plus"
          accessibilityLabel="Create a crew"
          onPress={() => router.push('/crew/new')}
        />
      </View>
      <View style={{ marginTop: space.s14, gap: space.s12 }}>
        <Segmented
          options={[
            { value: 'crews', label: 'Crews' },
            { value: 'callers', label: 'Top callers' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'crews' ? (
          <View
            style={[
              border.input,
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.s8,
                height: 44,
                paddingHorizontal: space.s12,
                borderRadius: radius.tile,
                backgroundColor: colors.inputBg,
              },
            ]}
          >
            <Icon name="search" size={16} color={colors.ink45} />
            <TextInput
              accessibilityLabel="Search crews"
              placeholder="Search crews"
              placeholderTextColor={colors.ink45}
              value={q}
              onChangeText={setQ}
              autoCapitalize="none"
              style={[typeScale.body, { flex: 1, color: colors.ink }]}
            />
          </View>
        ) : null}
      </View>
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: space.s12, paddingBottom: space.s30, gap: space.s10 }}
      >
        {tab === 'crews' && !query ? <JoinWithCodeRow /> : null}
        {tab === 'crews' ? (
          list.error ? (
            <InlineError error={list.error} onRetry={list.reload} />
          ) : list.loading ? (
            <LoadingRows count={5} height={96} />
          ) : list.data?.crews.length ? (
            list.data.crews.map((c) => (
              <CrewCard key={c.id} crew={c} onOpen={() => router.push(`/crew/${c.id}`)} />
            ))
          ) : (
            <EmptyState
              text={query ? 'No crews match.' : 'No public crews yet. Start the first one.'}
              actionLabel="Create a crew"
              onAction={() => router.push('/crew/new')}
            />
          )
        ) : leaders.error ? (
          <InlineError error={leaders.error} onRetry={leaders.reload} />
        ) : leaders.loading ? (
          <LoadingRows count={6} />
        ) : leaders.data?.leaders.length ? (
          <View>
            {leaders.data.leaders.map((l) => (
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
        ) : (
          <EmptyState text="No calls copied yet." />
        )}
      </ScrollView>
    </Screen>
  );
}

function CrewCard({ crew, onOpen }: { crew: CrewSummary; onOpen: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const router = useRouter();
  return (
    <Press accessibilityRole="button" accessibilityLabel={`Open ${crew.name}`} onPress={onOpen}>
      <SheetCard padding={space.s14} style={{ gap: space.s10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
          <CrewAvatar name={crew.name} size={48} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="cardTitleLg" numberOfLines={1}>
              {crew.name}
            </Text>
            <Text variant="secondarySm" color={colors.ink45}>
              @{crew.handle} · {plural(crew.memberCount, 'member')} · {plural(crew.callCount, 'call')}
            </Text>
          </View>
          {crew.myRole ? (
            <Text variant="control" color={colors.ink55}>
              Joined
            </Text>
          ) : (
            <Button
              label="Join"
              variant="accent"
              height={36}
              loading={busy}
              style={{ minWidth: 76 }}
              onPress={async () => {
                setBusy(true);
                setProblem('');
                try {
                  await crewApi.join(crew.id);
                  toast.success(`Joined ${crew.name}`);
                  router.push(`/crew/${crew.id}`);
                } catch (e) {
                  setProblem(apiReason(e) ?? 'Could not join');
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
        </View>
        {crew.about ? (
          <Text variant="body" color={colors.ink65} numberOfLines={2}>
            {crew.about}
          </Text>
        ) : null}
        {problem ? (
          <Text variant="secondary" color={colors.down}>
            {problem}
          </Text>
        ) : null}
      </SheetCard>
    </Press>
  );
}

/** "1 call", "3 calls". */
function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}
