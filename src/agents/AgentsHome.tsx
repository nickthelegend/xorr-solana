/**
 * The Agents tab, built to the Sanctum app's Earn and Library pages (2026-11-18, PROTOTYPE on mono-proto): XORR is
 * agentic trading, so this tab is the agent and what it copies.
 *
 *   - one brand card for the XORR agent, the mascot spilling out of its corner like Sanctum's, with what the agent is
 *     doing right now and two pills: Chat and Limits;
 *   - the strategies it copies for you (your subscriptions), as roomy rows with their forward return;
 *   - Sanctum's Library cards: strategies to copy, each with its live record;
 *   - your crews, as roomy rows.
 *
 * Every line is read live: the agent's state from chain, its last runs, your subscriptions, the listings and your crews.
 */
import React from 'react';
import { TourTarget } from '@/tour/TourTarget';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { NotSignedIn } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { system } from '@/data/system';
import { useChatDrawer } from '@/chat/chatDrawer';
import { crewApi, since } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { Icon, type IconName } from '@/design/Icon';
import { useAgentStatus } from '@/shell/AgentStatus';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { useNow } from '@/state/useNow';
import { strategyMarket } from '@/strategyMarket/api';
import { KIND_LABEL, returnPct } from '@/strategyMarket/format';
import { StrategyCard } from '@/home/SimpleHome';
import { Placeholder, Press, Screen, Text, alpha, colors, radius, size, space, signIn } from '@/ui';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';

const AGENT_ART = require('../../assets/art/agent-avatar.png');

export function AgentsHome() {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const status = useAgentStatus();
  const now = useNow();
  const runs = usePoll(() => system.runs(5), 20_000);
  const mine = useCachedAsync('crews:mine', () => crewApi.list('mine'), []);
  const subs = useCachedAsync('strategies:subscriptions', () => strategyMarket.subscriptions('active'), []);
  const listed = useCachedAsync('home:strategies', () => strategyMarket.list({ sort: 'forward_return' }), []);
  useFreshOnReturn(mine);
  useFreshOnReturn(subs);
  const signedOut = mine.error instanceof NotSignedIn;
  const running = status.label === 'Running';
  const line = runs.error ? null : tradingLine(tradingNow(runs.data, { failed: false, now }), null);
  const ink = colors.brandCardInk;
  const copying = subs.data?.subscriptions ?? [];
  const cards = (listed.data?.strategies ?? []).slice(0, 4);
  const crews = mine.data?.crews ?? [];

  return (
    <Screen tabBar testID="agent-screen">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 140 }}>
        {/* The title row, as Sanctum's pages open: the name of the place and one round button. */}
        <Rise index={0} style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="title" style={{ flex: 1 }}>
            Agents
          </Text>
          {/* Inbox (2026-11-19): your conversations and what happened, Instagram's paper-plane spot. */}
          <RoundButton icon="chat" label="Inbox" onPress={() => router.push('/inbox')} />
          <View style={{ width: space.s8 }} />
          <RoundButton icon="plus" label="New agent" onPress={() => router.push('/agent-home')} />
        </Rise>

        {/* The XORR agent's brand card: what it is doing, and the two things you do with it. */}
        <Rise index={1} style={{ marginTop: space.s10 }}>
          <TourTarget id="agent-card">
            <View style={{ borderRadius: 28, backgroundColor: colors.brandCard, padding: space.s20, paddingLeft: 128, minHeight: 176, gap: space.s6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.up : alpha(ink, 0.45) }} />
                <Text variant="label" color={alpha(ink, 0.75)}>
                  {status.label === 'Running' ? 'Trading' : status.label}
                </Text>
              </View>
              <Text variant="section" color={ink}>
                XORR Agent
              </Text>
              <Text variant="meta" color={alpha(ink, 0.75)} numberOfLines={2}>
                {signedOut ? 'Ask it anything about the markets' : (line ?? (running ? 'Watching the markets for you' : 'Not trading right now'))}
              </Text>
              <View style={{ flexDirection: 'row', gap: space.s8, marginTop: space.s8 }}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Chat with your XORR agent"
                  onPress={() => showChat(null)}
                  style={{ height: 36, paddingHorizontal: space.s16, borderRadius: radius.full, backgroundColor: ink, justifyContent: 'center' }}
                >
                  <Text variant="pill" color={colors.brandCard}>
                    Chat
                  </Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Agent limits and kill switch"
                  onPress={() => router.push('/agent-home')}
                  style={{ height: 36, paddingHorizontal: space.s16, borderRadius: radius.full, backgroundColor: alpha(ink, 0.14), justifyContent: 'center' }}
                >
                  <Text variant="pill" color={ink}>
                    Limits
                  </Text>
                </Press>
              </View>
            </View>
          </TourTarget>
          <Image
            source={AGENT_ART}
            pointerEvents="none"
            style={{ position: 'absolute', left: -14, bottom: -18, width: 134, height: 134 }}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        </Rise>

        {/* What the agent copies for you. */}
        <Rise index={2}>
          <Section title="Copying" action={copying.length ? undefined : { label: 'Find one', onPress: () => router.push('/market') }} />
        </Rise>
        {subs.loading && !subs.data ? (
          <Placeholder height={64} />
        ) : subs.error && !(subs.error instanceof NotSignedIn) ? (
          <Text variant="meta">{'Your strategies didn’t load'}</Text>
        ) : copying.length ? (
          copying.map((s, i) => {
            const r = s.strategy?.forward.returnPct ?? null;
            return (
              <ListRise key={s.id} index={i} from={2}>
                <Row
                  mark={<IconCircle icon="sparkle" />}
                  title={s.strategyTitle ?? s.strategy?.title ?? 'Strategy'}
                  sub={`${s.instrument ? KIND_LABEL[s.instrument.kind] : 'Strategy'} · $${s.budgetUsdc.toLocaleString('en-US')} budget`}
                  value={r == null ? '—' : returnPct(r)}
                  valueColor={r == null ? colors.ink55 : r > 0 ? colors.up : r < 0 ? colors.down : colors.ink55}
                  rolling={r != null}
                  onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.strategyId } })}
                />
              </ListRise>
            );
          })
        ) : (
          <Text variant="meta" style={{ paddingVertical: space.s8 }}>
            Nothing copied yet
          </Text>
        )}

        {/* Sanctum's Library cards; the guided walkthrough lights the section. */}
        <TourTarget id="agent-strategies">
          <Rise index={3}>
            <Section title="Copy a strategy" action={{ label: 'See all', onPress: () => router.push('/market') }} />
          </Rise>
          {listed.loading && !listed.data ? (
            <Placeholder height={200} />
          ) : cards.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.s12, paddingHorizontal: space.gutter }}
              style={{ marginHorizontal: -space.gutter }}
            >
              {cards.map((s, i) => (
                <ListRise key={s.id} index={i} from={3}>
                  <StrategyCard s={s} index={i} rank={i + 1} onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })} />
                </ListRise>
              ))}
            </ScrollView>
          ) : (
            <Text variant="meta">{listed.error ? 'Strategies didn’t load' : 'No strategies listed yet'}</Text>
          )}
        </TourTarget>

        {/* Your crews. */}
        <Rise index={4}>
          <Section title="Crews" action={{ label: 'Find a crew', onPress: () => router.push('/crew') }} />
        </Rise>
        {signedOut ? (
          <Press accessibilityRole="button" accessibilityLabel="Sign in" onPress={signIn}>
            <Text variant="meta">Sign in to join a crew</Text>
          </Press>
        ) : mine.loading && !mine.data ? (
          <Placeholder height={64} />
        ) : mine.error ? (
          <Text variant="meta">{'Your crews didn’t load'}</Text>
        ) : crews.length ? (
          crews.map((c, i) => (
            <ListRise key={c.id} index={i} from={4}>
              <Row
                mark={<CrewAvatar name={c.name} size={40} />}
                title={c.name}
                sub={c.lastMessage?.text ? c.lastMessage.text : `${c.memberCount} ${c.memberCount === 1 ? 'member' : 'members'} · ${c.callCount} calls`}
                value={c.lastMessage ? since(c.lastMessage.createdAt) : ''}
                valueColor={colors.ink55}
                onPress={() => router.push(`/crew/${c.id}`)}
              />
            </ListRise>
          ))
        ) : (
          <Text variant="meta" style={{ paddingVertical: space.s8 }}>
            No crews yet
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

function Section({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.s30, marginBottom: space.s8 }}>
      <Text variant="section" style={{ flex: 1 }}>
        {title}
      </Text>
      {action ? (
        <Press accessibilityRole="link" accessibilityLabel={action.label} hitHeight={size.hit} onPress={action.onPress}>
          <Text variant="meta" color={colors.ink}>
            {action.label}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

function IconCircle({ icon }: { icon: IconName }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={18} color={colors.brandLavender} />
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={size.hit}
      hitWidth={size.hit}
      onPress={onPress}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={18} color={colors.ink} />
    </Press>
  );
}

/** Sanctum's roomy row: the mark, the title over its sub-line, the value on the right. No divider. */
function Row({
  mark,
  title,
  sub,
  value,
  valueColor,
  rolling = false,
  onPress,
}: {
  mark: React.ReactNode;
  title: string;
  sub: string;
  value: string;
  valueColor: string;
  /** A figure (a forward return) whose digits roll in, rather than a line of text. */
  rolling?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 }}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {value && rolling ? (
        <RollingNumber value={value} variant="rowValue" color={valueColor} figure="market" />
      ) : value ? (
        <Text variant="rowValue" color={valueColor} figure="market">
          {value}
        </Text>
      ) : null}
    </Press>
  );
}
