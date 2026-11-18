/**
 * Chats — the agent and your crews in one inbox, the way a messenger does it.
 *
 * The XORR agent is pinned first: tapping it opens the conversation (the chat drawer), its status dot says whether it
 * is running, and the chevron opens its own page (strategy, limits, pause, kill switch). Below it, every crew you are in
 * with its latest message. Discover and Create sit at the top; nothing here is a list of buttons.
 */
import React, { useState } from 'react';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { NotSignedIn } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { Icon } from '@/design/Icon';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT, useChatAgents } from '@/chat/agents';
import { agentGradient } from '@/design/gradients';
import { HeaderIcon } from '@/trade/AssetDetail';
import { crewApi, since, youIn, type CrewSummary } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useAgentStatus } from '@/shell/AgentStatus';
import { system } from '@/data/system';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { useNow } from '@/state/useNow';
import { useStore } from '@/state/store';
import { useDesktop } from '@/desktop/useDesktop';
import { WebAgent } from '@/web/agent/WebAgent';
import { AgentsHome } from '@/agents/AgentsHome';
import {
  NoticeRow,
  ListRow,
  EmptyLine,
  AgentOrb,
  LoadingRows,
  MiniBadge,
  Press,
  Screen,
  Text,
  colors,
  divider,
  radius,
  signIn,
  size,
  space,
  typeScale,
} from '@/ui';

const AGENT_AVATAR = require('../../assets/art/agent-avatar.png');
const EMPTY_CREW = require('../../assets/art/empty-crew.png');
const EMPTY_INBOX = require('../../assets/art/scenes/empty-inbox.png');

/**
 * A desktop window gets the agent's own page (`src/web/agent`). The phone gets the Agents tab (PROTOTYPE on mono-proto,
 * `src/agents/AgentsHome.tsx`, after Sanctum's Earn page); the messenger list stays below as `Chats`.
 */
export default function ChatsRoute() {
  return useDesktop() ? <WebAgent /> : <AgentsHome />;
}

/**
 * The messenger list; `embedded` draws only the list, for Inbox's Messages side (2026-11-19), and `threads` is drawn
 * under the pinned XORR Agent row, above the crew rooms (Inbox's direct conversations).
 */
export function Chats({ embedded = false, threads }: { embedded?: boolean; threads?: React.ReactNode } = {}) {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const status = useAgentStatus();
  const now = useNow();
  const runs = usePoll(() => system.runs(5), 20_000);
  const [q, setQ] = useState('');
  const mine = useCachedAsync('crews:mine', () => crewApi.list('mine'), []);
  useFreshOnReturn(mine);
  const signedOut = mine.error instanceof NotSignedIn;
  const line = runs.error ? null : tradingLine(tradingNow(runs.data, { failed: false, now }), null);
  const crews = (mine.data?.crews ?? []).filter((c) =>
    `${c.name} ${c.handle}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const running = status.label === 'Running';
  const agents = useChatAgents();
  const list = (
    <ScrollView
      style={{ flex: 1, minHeight: 0 }}
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingTop: space.s8, paddingBottom: 60 + space.s12 + space.s26, gap: space.s16 }}
    >
      {/* The agents strip: XORR's agent first, then the roster, then a new one. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -space.gutter }}
        contentContainerStyle={{ gap: space.s16, paddingHorizontal: space.gutter }}
      >
        <AgentChip label="XORR" onPress={() => showChat(null)}>
          <Image source={AGENT_AVATAR} accessibilityLabel="XORR Agent" style={{ width: 56, height: 56 }} resizeMode="contain" />
        </AgentChip>
        {agents
          .filter((x) => x.name !== DEFAULT_AGENT.name)
          .map((x) => (
            <AgentChip key={x.id} label={x.name.split(' ')[0]!} onPress={() => showChat(x.name)}>
              <AgentOrb gradient={agentGradient(x.id)} size={56} face identity={x.name} />
            </AgentChip>
          ))}
        <AgentChip label="New agent" onPress={() => router.push('/agent-home')}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: radius.full,
              backgroundColor: colors.control,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="plus" size={22} color={colors.ink} />
          </View>
        </AgentChip>
      </ScrollView>

      <View>
        {/* The XORR Agent, pinned first: what it is doing, not a static name. */}
        <ListRow
          testID="chat-agent-row"
          style={{ minHeight: 72 }}
          mark={<Image source={AGENT_AVATAR} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 48, height: 48 }} resizeMode="contain" />}
          title="XORR Agent"
          meta={signedOut ? 'Ask it anything about the markets' : (line ?? (running ? 'Agent running' : 'No agent is trading right now'))}
          valueMeta={
            <Press accessibilityRole="button" accessibilityLabel="Agent settings, limits and kill switch" hitHeight={size.hit} onPress={() => router.push('/agent-home')}>
              <Text variant="label" color={running ? colors.accent : colors.ink55}>
                {status.label}
              </Text>
            </Press>
          }
          onPress={() => showChat(null)}
          accessibilityLabel={`Chat with your XORR agent. Agent ${status.label}`}
        />
        {threads}
        {(mine.data?.crews.length ?? 0) > 4 ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s8,
              height: size.search,
              paddingHorizontal: space.s14,
              borderRadius: radius.card,
              backgroundColor: colors.inputBg,
              marginVertical: space.s8,
            }}
          >
            <Icon name="search" size={15} color={colors.ink55} />
            <TextInput
              accessibilityLabel="Search your crews"
              placeholder="Search your crews"
              placeholderTextColor={colors.ink55}
              value={q}
              onChangeText={setQ}
              style={[typeScale.body, { flex: 1, color: colors.ink }]}
            />
          </View>
        ) : null}
        {signedOut ? (
          <EmptyLine title="Trade with a crew" line="Sign in to join one" action="Sign in" onAction={signIn} art={EMPTY_CREW} />
        ) : mine.error ? (
          <NoticeRow text="Your crews didn\u2019t load" onAction={mine.reload} style={{ marginTop: space.s8 }} />
        ) : mine.loading ? (
          <LoadingRows count={3} />
        ) : crews.length ? (
          crews.map((c) => <CrewRow key={c.id} crew={c} onPress={() => router.push(`/crew/${c.id}`)} />)
        ) : q ? (
          <EmptyLine title="No crews match" />
        ) : (
          <EmptyLine
            title="Trade with a crew"
            line="Callers post calls; copy at your size"
            action="Find a crew"
            onAction={() => router.push('/crew')}
            art={embedded ? EMPTY_INBOX : EMPTY_CREW}
          />
        )}
      </View>
    </ScrollView>
  );
  if (embedded) return list;
  return (
    <Screen tabBar testID="agent-screen">
      {/* §11, a messenger's list: the title with search and +, the agents strip, then one row per conversation. */}
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <Text variant="title" style={{ flex: 1 }}>
          Chats
        </Text>
        <HeaderIcon name="search" label="Discover crews" onPress={() => router.push('/crew')} />
        <HeaderIcon name="plus" label="Create a crew" onPress={() => (signedOut ? signIn() : router.push('/crew/new'))} />
      </View>
      {list}
    </Screen>
  );
}

/** One face in the agents strip: a 56 orb with its name under it. */
function AgentChip({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ alignItems: 'center', gap: space.s6, width: 72 }}>
      {children}
      <Text variant="label" color={colors.ink} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

function CrewRow({ crew, onPress }: { crew: CrewSummary; onPress: () => void }) {
  const last = crew.lastMessage;
  const me = useStore((s) => s.wallet?.address);
  const mineShort = me ? `${me.slice(0, 4)}…${me.slice(-4)}` : null;
  const who = (author: string) =>
    mineShort && author.toLowerCase() === mineShort.toLowerCase() ? 'You' : author;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${crew.name}. ${crew.memberCount} members`}
      onPress={onPress}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
        divider,
      ]}
    >
      <CrewAvatar name={crew.name} size={46} />
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowPrimaryLg" numberOfLines={1} style={{ flexShrink: 1 }}>
            {crew.name}
          </Text>
          {crew.myRole === 'owner' ? (
            <MiniBadge label="Owner" />
          ) : crew.myRole === 'caller' ? (
            <MiniBadge label="Caller" />
          ) : null}
        </View>
        <Text variant="secondary" color={colors.ink55} numberOfLines={1}>
          {last
            ? last.kind === 'call'
              ? `${who(last.author)} made a call`
              : last.kind === 'system'
                ? youIn(last.text ?? '', me)
                : `${who(last.author)}: ${last.text ?? ''}`
            : `${crew.memberCount} member${crew.memberCount === 1 ? '' : 's'}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.s4 }}>
        {last ? (
          <Text variant="secondarySm" color={colors.ink45}>
            {since(last.createdAt)}
          </Text>
        ) : null}
        {crew.callCount ? (
          <Text variant="secondarySm" color={colors.ink45}>
            {crew.callCount} call{crew.callCount === 1 ? '' : 's'}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}


