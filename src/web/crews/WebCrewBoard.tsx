/**
 * Crews to join and the callers people copy most, on the desktop (2026-11-13). The leaderboard on the left — callers
 * ranked by how many times members copied their calls in public crews, each opening their profile — and every public
 * crew on the right, searchable, joinable in one click. Counts only: the server keeps no outcome for a call, and the
 * profile shows each call's live move instead.
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { apiReason } from '@/data/apiError';
import { Icon } from '@/design/Icon';
import { crewApi, type CrewSummary, type Leader } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { colors, typeScale } from '@/ui';
import { toast } from '@/ui/Toast';
import {
  Badge,
  Btn,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  Table,
  WEmpty,
  WError,
  WText,
  type Column,
} from '../kit';
import { wradius, wspace } from '../theme';

export function WebCrewBoard() {
  const router = useRouter();
  return (
    <Page maxWidth={1320}>
      <PageHead
        title="Crews and callers"
        sub="Who the crews copy most, and every public crew you can join."
        back={{ label: 'Your crews', onPress: () => router.push('/crew') }}
        right={<Btn variant="primary" icon="plus" label="Create a crew" onPress={() => router.push('/crew/new')} />}
      />
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Leaders />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <PublicCrews />
        </View>
      </View>
    </Page>
  );
}

function Leaders() {
  const router = useRouter();
  const board = useCachedAsync('crews:leaders', () => crewApi.leaderboard(), []);
  const columns: Column<Leader>[] = [
    {
      key: 'rank',
      label: '#',
      width: 30,
      render: (l) => (
        <WText role="bodyStrong" color={l.rank === 1 ? colors.rankFirst : colors.ink45}>
          {l.rank}
        </WText>
      ),
    },
    {
      key: 'who',
      label: 'Caller',
      flex: 2,
      render: (l) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2 }}>
          <CrewAvatar name={l.walletShort} size={24} />
          <WText role="bodyStrong" figure="market">
            {l.walletShort}
          </WText>
        </View>
      ),
    },
    {
      key: 'calls',
      label: 'Calls',
      width: 70,
      align: 'right',
      sort: (a, b) => a.calls - b.calls,
      render: (l) => <WText role="num">{l.calls}</WText>,
    },
    {
      key: 'crews',
      label: 'Crews',
      width: 70,
      align: 'right',
      sort: (a, b) => a.crews - b.crews,
      render: (l) => <WText role="num">{l.crews}</WText>,
    },
    {
      key: 'copies',
      label: 'Copies',
      width: 80,
      align: 'right',
      sort: (a, b) => a.copies - b.copies,
      render: (l) => (
        <WText role="num" color={colors.ink}>
          {l.copies.toLocaleString('en-US')}
        </WText>
      ),
    },
  ];
  return (
    <Panel flush title="Top callers">
      {board.error ? (
        <WError error={board.error} onRetry={board.reload} label="Leaderboard" />
      ) : board.loading ? (
        <SkeletonRows count={8} />
      ) : (
        <Table
          scroll={false}
          columns={columns}
          rows={board.data?.leaders ?? []}
          rowKey={(l) => l.userId}
          rowLabel={(l) => `Rank ${l.rank}, ${l.walletShort}. Open their profile`}
          onRowPress={(l) => router.push(`/u/${l.wallet}` as Href)}
          empty={
            <WEmpty
              icon="target"
              title="No calls in public crews yet"
              body="The first caller whose call is copied tops the board."
            />
          }
        />
      )}
      <WText role="micro" color={colors.ink38} style={{ padding: wspace.x4 }}>
        Ranked by copies of their calls in public crews. Open a caller for each call’s move since it was posted.
      </WText>
    </Panel>
  );
}

function PublicCrews() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const list = useCachedAsync(`crews:discover:${query}`, () => crewApi.list('discover', query), [query]);
  const [joining, setJoining] = useState<string>();
  async function join(c: CrewSummary) {
    setJoining(c.id);
    try {
      await crewApi.join(c.id);
      toast.success(`Joined ${c.name}`);
      router.push(`/crew/${c.id}` as Href);
    } catch (e) {
      toast.error('Could not join', apiReason(e) ?? undefined);
    } finally {
      setJoining(undefined);
    }
  }
  return (
    <Panel
      flush
      title="Public crews"
      right={
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 30,
            width: 220,
            paddingHorizontal: wspace.x2 + 2,
            borderRadius: wradius.control,
            backgroundColor: colors.inputBg,
            borderWidth: 1,
            borderColor: colors.inputBorder,
          }}
        >
          <Icon name="search" size={13} color={colors.ink40} />
          <TextInput
            accessibilityLabel="Search crews"
            placeholder="Search by name or handle"
            placeholderTextColor={colors.ink38}
            value={q}
            onChangeText={setQ}
            style={[typeScale.body, { flex: 1, color: colors.ink, fontSize: 13, height: 28 }]}
          />
        </View>
      }
    >
      {list.error ? (
        <WError error={list.error} onRetry={list.reload} label="Crews" />
      ) : list.loading && !list.data ? (
        <SkeletonRows count={6} height={52} />
      ) : (list.data?.crews ?? []).length === 0 ? (
        <WEmpty
          icon="users"
          title={query ? `No public crew matches “${query}”` : 'No public crews yet'}
          body="Start one: you own it, you post calls, members copy them from their own wallets."
          action={{ label: 'Create a crew', onPress: () => router.push('/crew/new') }}
        />
      ) : (
        (list.data?.crews ?? []).map((c) => (
          <View
            key={c.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x3,
              minHeight: 60,
              paddingHorizontal: wspace.x4,
              paddingVertical: wspace.x2,
              borderBottomWidth: 1,
              borderBottomColor: colors.hairline,
            }}
          >
            <CrewAvatar name={c.name} size={34} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
                <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {c.name}
                </WText>
                <WText role="small" color={colors.ink40}>{`@${c.handle}`}</WText>
              </View>
              <WText role="small" color={colors.ink45} numberOfLines={1}>
                {c.about ||
                  `${c.memberCount} member${c.memberCount === 1 ? '' : 's'} · ${c.callCount} call${c.callCount === 1 ? '' : 's'}`}
              </WText>
            </View>
            {c.about ? (
              <WText role="micro" color={colors.ink45}>{`${c.memberCount} · ${c.callCount} calls`}</WText>
            ) : null}
            {c.myRole ? (
              <>
                <Badge label="Joined" tone="live" />
                <Btn size="sm" label="Open" onPress={() => router.push(`/crew/${c.id}` as Href)} />
              </>
            ) : (
              <Btn
                size="sm"
                variant="primary"
                label="Join"
                loading={joining === c.id}
                onPress={() => void join(c)}
              />
            )}
          </View>
        ))
      )}
    </Panel>
  );
}
