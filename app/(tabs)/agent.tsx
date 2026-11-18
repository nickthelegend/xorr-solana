/**
 * Chats — the agent and your crews in one inbox, the way a messenger does it.
 *
 * The XORR agent is pinned first: tapping it opens the conversation (the chat drawer), its status dot says whether it
 * is running, and the chevron opens its own page (strategy, limits, pause, kill switch). Below it, every crew you are in
 * with its latest message. Discover and Create sit at the top; nothing here is a list of buttons.
 */
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { NotSignedIn } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { Icon } from '@/design/Icon';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { crewApi, since, youIn, type CrewSummary } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useAgentStatus } from '@/shell/AgentStatus';
import { system } from '@/data/system';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { useNow } from '@/state/useNow';
import { useStore } from '@/state/store';
import { useDesktop } from '@/desktop/useDesktop';
import { WebAgent } from '@/web/agent/WebAgent';
import {
  AgentMark,
  Button,
  IconButton,
  InlineError,
  LoadingRows,
  MiniBadge,
  Press,
  Screen,
  SheetCard,
  Text,
  border,
  colors,
  divider,
  radius,
  signIn,
  size,
  space,
  typeScale,
  Clay,
} from '@/ui';

/** A desktop window gets the agent's own page (`src/web/agent`); a phone keeps Chats. */
export default function ChatsRoute() {
  return useDesktop() ? <WebAgent /> : <Chats />;
}

function Chats() {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const askAgent = useChatDrawer((s) => s.ask);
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
  return (
    <Screen tabBar testID="agent-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Chats
        </Text>
        <IconButton
          name="search"
          accessibilityLabel="Discover crews"
          onPress={() => router.push('/crew')}
        />
        {/* A new crew as a labelled button, the one action of this screen, rather than a bare plus. */}
        <Press
          accessibilityRole="button"
          accessibilityLabel="Create a crew"
          onPress={() => (signedOut ? signIn() : router.push('/crew/new'))}
          style={{
            height: 34,
            paddingHorizontal: space.s14,
            borderRadius: radius.square,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="control" color={colors.accentInk}>
            New
          </Text>
        </Press>
      </View>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: space.s14, paddingBottom: space.s26, gap: space.s16 }}
      >
        <SheetCard padding={space.s14} style={{ gap: space.s12 }}>
          <Press
            testID="chat-agent-row"
            accessibilityRole="button"
            accessibilityLabel={`Chat with your XORR agent. Agent ${status.label}`}
            onPress={() => showChat(null)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
          >
            <AgentMark size={52} live={running} />
            <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <Text variant="cardTitleLg">XORR Agent</Text>
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor:
                      status.label === 'Status unavailable'
                        ? colors.warn
                        : running
                          ? colors.up
                          : colors.ink38,
                  }}
                />
              </View>
              <Text variant="secondary" color={colors.ink55} numberOfLines={2}>
                {signedOut
                  ? 'Ask it anything about the markets'
                  : (line ?? `Agent ${status.label.toLowerCase()}`)}
              </Text>
            </View>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Agent settings, limits and kill switch"
              hitHeight={size.hit}
              onPress={() => router.push('/agent-home')}
            >
              <Icon name="chevron" size={16} color={colors.ink45} />
            </Press>
          </Press>
          {/* Each one opens the conversation with the question written in, for the person to send: never sent for them. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.s14 }}
            contentContainerStyle={{ gap: space.s8, paddingHorizontal: space.s14 }}
          >
            {['What moved today?', 'How is SOL trading?', 'What are you watching?'].map((t) => (
              <Press
                key={t}
                accessibilityRole="button"
                accessibilityLabel={`Ask: ${t}`}
                hitHeight={size.hit}
                onPress={() => (signedOut ? showChat(null) : askAgent(DEFAULT_AGENT.name, t))}
                style={{
                  paddingHorizontal: space.s10,
                  height: 30,
                  justifyContent: 'center',
                  borderRadius: radius.full,
                  backgroundColor: colors.surfaceAlt,
                }}
              >
                <Text variant="secondarySm" color={colors.ink70} numberOfLines={1}>
                  {t}
                </Text>
              </Press>
            ))}
          </ScrollView>
        </SheetCard>

        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.s4 }}>
            <Text variant="eyebrow" color={colors.ink45} style={{ flex: 1 }}>
              Crews
            </Text>
            {mine.data?.crews.length ? (
              <Text variant="secondarySm" color={colors.ink45}>
                {mine.data.crews.length}
              </Text>
            ) : null}
          </View>
          {(mine.data?.crews.length ?? 0) > 4 ? (
            <View
              style={[
                border.input,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s8,
                  height: 40,
                  paddingHorizontal: space.s12,
                  borderRadius: radius.tile,
                  backgroundColor: colors.inputBg,
                  marginBottom: space.s6,
                },
              ]}
            >
              <Icon name="search" size={15} color={colors.ink45} />
              <TextInput
                accessibilityLabel="Search your crews"
                placeholder="Search your crews"
                placeholderTextColor={colors.ink45}
                value={q}
                onChangeText={setQ}
                style={[typeScale.body, { flex: 1, color: colors.ink }]}
              />
            </View>
          ) : null}
          {signedOut ? (
            <CrewPitch
              onPrimary={signIn}
              primary="Sign in to join a crew"
              onBrowse={() => router.push('/crew')}
            />
          ) : mine.error ? (
            <InlineError error={mine.error} onRetry={mine.reload} />
          ) : mine.loading ? (
            <LoadingRows count={3} />
          ) : crews.length ? (
            crews.map((c) => (
              <CrewRow key={c.id} crew={c} onPress={() => router.push(`/crew/${c.id}`)} />
            ))
          ) : q ? (
            <Text variant="secondary" color={colors.ink45} style={{ paddingVertical: space.s12 }}>
              No crews match.
            </Text>
          ) : (
            <CrewPitch
              primary="Create a crew"
              onPrimary={() => router.push('/crew/new')}
              onBrowse={() => router.push('/crew')}
            />
          )}
        </View>
      </ScrollView>
    </Screen>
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

function CrewPitch({
  primary,
  onPrimary,
  onBrowse,
}: {
  primary: string;
  onPrimary: () => void;
  onBrowse: () => void;
}) {
  return (
    <SheetCard padding={space.s18} style={{ gap: space.s12, marginTop: space.s6 }}>
      {/* An emblem rather than a stack of crest faces: those were three crews that do not exist. */}
      <Clay name="bubbles" size={72} style={{ marginLeft: -space.s6 }} />
      <Text variant="cardTitleLg">Trade with a crew</Text>
      <Text variant="body" color={colors.ink55}>
        Callers post longs, shorts and buys. Copy one with a tap, from your own wallet, at your own
        size.
      </Text>
      <Button label={primary} variant="accent" onPress={onPrimary} />
      <Button label="Browse crews" variant="ghost" onPress={onBrowse} />
    </SheetCard>
  );
}
