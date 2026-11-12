/**
 * Inbox — everything that wanted your attention, newest first: calls from your crews and what your agent did that
 * would have pushed a notification. The bell on Home opens it; the gear opens which pushes this phone gets.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { stamp } from '@/format';
import { useGoBack } from '@/nav/useGoBack';
import { useSignedOut } from '@/auth/useSignedOut';
import { activityDot } from '@/state/derived';
import { repos } from '@/data';
import { useCachedAsync } from '@/data/cache';
import { interruptionFor, routeFor } from '@/notifications/routes';
import { plainAction, plainDetail } from '@/format/activity';
import { callTitle, crewApi, since, type FeedCall } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useCrewUnread } from '@/crew/CallWatcher';
import {
  AgentMark,
  BackButton,
  EmptyState,
  IconButton,
  InlineError,
  LoadingRows,
  MiniBadge,
  Press,
  Screen,
  Segmented,
  SignInPrompt,
  Text,
  colors,
  divider,
  noteDotColor,
  radius,
  space,
} from '@/ui';
import { useRefreshControl } from '@/ui/useRefreshControl';

type Item =
  | { type: 'call'; at: number; call: FeedCall }
  | {
      type: 'agent';
      at: number;
      id: string;
      title: string;
      detail: string;
      when: string;
      dot: string;
      route: string;
    };

export default function Inbox() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const [tab, setTab] = useState<'all' | 'calls' | 'agent'>('all');
  const calls = useCachedAsync('crews:feed', () => crewApi.feed(), []);
  const agent = useCachedAsync('inbox:agent', () => repos.activity.list(), []);
  const refresh = useRefreshControl(() => {
    calls.reload();
    agent.reload();
  });
  const markSeen = useCrewUnread((s) => s.markSeen);
  const newest = calls.data?.calls[0]?.id;
  useEffect(() => {
    if (newest) markSeen(newest);
  }, [newest, markSeen]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    if (tab !== 'agent')
      for (const call of calls.data?.calls ?? [])
        out.push({ type: 'call', at: Date.parse(call.createdAt), call });
    if (tab !== 'calls')
      for (const event of agent.data ?? []) {
        const kind = interruptionFor(event);
        if (!kind) continue;
        out.push({
          type: 'agent',
          at: event.at ? Date.parse(String(event.at)) : 0,
          id: String(event.id),
          title: plainAction(event.action),
          detail: plainDetail(event.detail),
          when: event.at ? stamp(event.at) : String(event.t ?? ''),
          dot: noteDotColor[activityDot(event.kind)],
          route: routeFor(kind),
        });
      }
    return out.sort((a, b) => b.at - a.at);
  }, [tab, calls.data, agent.data]);

  const loading = (calls.loading && !calls.data) || (agent.loading && !agent.data);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Inbox
        </Text>
        <IconButton
          name="gear"
          accessibilityLabel="Notification settings"
          onPress={() => router.push('/notifications')}
        />
      </View>
      <View style={{ marginTop: space.s14 }}>
        <Segmented
          options={[
            { value: 'all', label: 'All' },
            { value: 'calls', label: 'Crew calls' },
            { value: 'agent', label: 'Agent' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {signedOut ? (
        <SignInPrompt />
      ) : (
        <ScrollView
          refreshControl={refresh.control}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: space.s10, paddingBottom: space.s30 }}
        >
          {refresh.notice}
          {calls.error && tab !== 'agent' ? (
            <InlineError label="Crew calls" error={calls.error} onRetry={calls.reload} />
          ) : null}
          {agent.error && tab !== 'calls' ? (
            <InlineError label="Agent" error={agent.error} onRetry={agent.reload} />
          ) : null}
          {loading ? (
            <LoadingRows count={6} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={tab === 'calls' ? 'chat' : 'bell'}
              text={
                tab === 'calls'
                  ? 'No calls from your crews yet. When someone calls a trade, it lands here.'
                  : 'Nothing needs you. Calls from your crews and anything your agent asks will land here.'
              }
              actionLabel={tab === 'agent' ? 'Open your agent' : 'Find a crew'}
              onAction={() => router.push(tab === 'agent' ? '/agent-home' : '/crew')}
            />
          ) : (
            items.map((it) =>
              it.type === 'call' && it.call.call ? (
                <Press
                  key={`c${it.call.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${callTitle(it.call.call)} in ${it.call.crew.name}`}
                  onPress={() => router.push(`/crew/${it.call.crew.id}`)}
                  style={[
                    { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
                    divider,
                  ]}
                >
                  <CrewAvatar name={it.call.crew.name} size={40} />
                  <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                      <View
                        style={{
                          paddingHorizontal: space.s6,
                          paddingVertical: space.s2,
                          borderRadius: radius.glyph,
                          backgroundColor: ['long', 'buy', 'yes'].includes(it.call.call.side)
                            ? colors.upBg
                            : colors.downBg,
                        }}
                      >
                        <Text
                          variant="tagSm"
                          color={
                            ['long', 'buy', 'yes'].includes(it.call.call.side)
                              ? colors.up
                              : colors.down
                          }
                        >
                          {it.call.call.side}
                        </Text>
                      </View>
                      <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
                        {callTitle(it.call.call).replace(/^\S+\s/, '')}
                      </Text>
                    </View>
                    <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                      {it.call.crew.name} · {it.call.author.walletShort}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: space.s4 }}>
                    <Text variant="secondarySm" color={colors.ink45}>
                      {since(it.call.createdAt)}
                    </Text>
                    {it.call.copiedByMe ? <MiniBadge label="Copied" /> : null}
                  </View>
                </Press>
              ) : it.type === 'agent' ? (
                <Press
                  key={`a${it.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={it.title}
                  onPress={() => router.push(it.route as never)}
                  style={[
                    { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
                    divider,
                  ]}
                >
                  <View>
                    <AgentMark size={40} />
                    <View
                      style={{
                        position: 'absolute',
                        right: -1,
                        bottom: -1,
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        borderWidth: 2,
                        borderColor: colors.bg,
                        backgroundColor: it.dot,
                      }}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                    <Text variant="rowPrimary" numberOfLines={1}>
                      {it.title}
                    </Text>
                    <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                      {it.detail}
                    </Text>
                  </View>
                  <Text variant="secondarySm" color={colors.ink45}>
                    {it.when}
                  </Text>
                </Press>
              ) : null,
            )
          )}
        </ScrollView>
      )}
    </Screen>
  );
}
