import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebAgentHome } from '@/web/agent/WebAgentHome';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { usePoll } from '@/data/usePoll';
import { useNow } from '@/state/useNow';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { AgentStatus, useAgentStatus } from '@/shell/AgentStatus';
import { agentAllowance, strategySummary } from '@/shell/agentSummary';
import { NotSignedIn } from '@/data/apiError';
import { useGoBack } from '@/nav/useGoBack';
import { Image } from 'expo-image';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import {
  AgentMark,
  BackButton,
  Button,
  IconButton,
  InfoButton,
  InfoSheet,
  InlineError,
  NavRow,
  Panel,
  PanelIcon,
  PanelRow,
  Press,
  Screen,
  Sheet,
  StatPair,
  StatPanel,
  Text,
  colors,
  money,
  signIn,
  space,
} from '@/ui';

const AGENT_ART = require('../assets/art/agent-avatar.png');
/** The agent stopped (2026-11-19 ChatGPT scene), in the same circle while it is paused. */
const PAUSED_ART = require('../assets/art/scenes/agent-paused.png');

const ADVANCED = [
  ['Messages', '/bot', 'chat'],
  ['Agents & research', '/tools-home', 'sparkle'],
  ['New agent', '/agent/new', 'plus'],
  ['Strategies', '/strategies', 'strategies'],
  ['Strategy Market', '/market', 'compass'],
  ['Limits', '/limits', 'sort'],
  ['Risk', '/agent/risk', 'activity'],
  ['Permissions', '/delegation', 'shield'],
  ['All tools', '/tools', 'grid'],
] as const;

/**
 * The agent's own page: what it is doing, its strategy and limits, pause and the kill switch. Opened from Chats.
 *
 * Laid out as Sanctum's detail screens (2026-11-19, mono-proto): the mascot and the agent's state centred on top, the
 * day's limit and spend as two stat cards, then one grey panel for the strategy and one for safety, and the chat as the
 * one primary action.
 */
export default function AgentHomeRoute() {
  return useDesktop() ? <WebAgentHome /> : <AgentHome />;
}

function AgentHome() {
  const back = useGoBack();
  const router = useRouter();
  const status = useAgentStatus();
  const now = useNow();
  const [advanced, setAdvanced] = useState(false);
  const runs = usePoll(() => system.runs(20), 15_000);
  const look = usePoll(() => system.agentLastLook(), 15_000);
  const strategies = useAsync(() => repos.strategies.list(), []);
  const limits = usePoll(() => system.limits(), 15_000);
  useFreshOnReturn(strategies);
  const summary = strategySummary(strategies.data ?? []);
  const allowance = limits.data ? agentAllowance(limits.data, now) : undefined;
  const line = tradingLine(
    tradingNow(runs.data, { failed: !!runs.error, now }),
    !look.error && look.data?.looked ? look.data : null,
  );
  const [info, setInfo] = useState(false);
  const ask = useChatDrawer((st) => st.ask);
  // Signed out, every read here refuses alike: one invitation, not one per card.
  if ([runs.error, strategies.error, limits.error].some((e) => e instanceof NotSignedIn))
    return (
      <Screen testID="agent-home-screen">
        <Text variant="screenTitle">Agent</Text>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s16 }}>
          <AgentMark size={104} />
          <Text variant="titleLg" align="center">
            An agent that trades inside your limits
          </Text>
          <Text variant="body" color={colors.ink55} align="center">
            You set the strategy and the daily cap. Pause it, or revoke it on chain, any time.
          </Text>
          <Button
            label="Sign in"
            variant="accent"
            onPress={signIn}
            style={{ alignSelf: 'stretch' }}
          />
        </View>
      </Screen>
    );
  const spent = limits.data?.spentTodayUsd;
  return (
    <Screen testID="agent-home-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={back} />
        <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          <InfoButton
            onPress={() => setInfo(true)}
            accessibilityLabel="How pause and the kill switch work"
          />
          <IconButton name="gear" accessibilityLabel="Advanced" onPress={() => setAdvanced(true)} />
        </View>
      </View>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s12, paddingTop: space.s8, paddingBottom: space.s26 }}
      >
        {/* Sanctum's profile head: the mascot, the agent's name and what it is doing now; its state is the chip below. */}
        <Rise index={0} style={{ alignItems: 'center', gap: space.s6, paddingBottom: space.s8 }}>
          <View
            style={{
              width: 88,
              height: 88,
              borderRadius: 44,
              backgroundColor: colors.brandCard,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Paused, the circle shows the agent stopped; the change of state settles in (PopIn keyed by it). */}
            <PopIn key={status.label === 'Paused' ? 'paused' : 'agent'}>
              {status.label === 'Paused' ? (
                <Image source={PAUSED_ART} style={{ width: 88, height: 88 }} contentFit="contain" accessibilityIgnoresInvertColors />
              ) : (
                <Image source={AGENT_ART} style={{ width: 88, height: 88 }} contentFit="cover" accessibilityIgnoresInvertColors />
              )}
            </PopIn>
          </View>
          <Text variant="title" style={{ marginTop: space.s6 }}>
            XORR Agent
          </Text>
          <Text
            variant="body"
            color={colors.ink55}
            align="center"
            accessibilityLiveRegion="polite"
            numberOfLines={3}
            style={{ maxWidth: 320 }}
          >
            {line}
          </Text>
        </Rise>
        {runs.error ? <InlineError error={runs.error} onRetry={() => void runs.refresh()} /> : null}
        {look.error ? <InlineError error={look.error} onRetry={() => void look.refresh()} /> : null}
        <Rise index={1}>
          <AgentStatus controls state={status} />
        </Rise>
        <Rise index={2}>
          <StatPair>
            <Press
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel={`Daily limit. ${limits.data ? money(limits.data.dailyCapUsd) : 'loading'}`}
              onPress={() => router.push('/limits')}
            >
              <StatPanel
                label="Daily limit"
                value={limits.error ? 'Unavailable' : limits.data ? money(limits.data.dailyCapUsd) : '…'}
                caption={allowance ? `${money(allowance.left)} left today` : ' '}
                rolling={!!limits.data && !limits.error}
              />
            </Press>
            <Press
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel={`Spent today. ${spent != null ? money(spent) : 'loading'}`}
              onPress={() => router.push('/limits')}
            >
              <StatPanel
                label="Spent today"
                value={limits.error ? 'Unavailable' : spent != null ? money(spent) : '…'}
                caption="Counted on chain"
                rolling={spent != null && !limits.error}
              />
            </Press>
          </StatPair>
        </Rise>
        {limits.error ? <InlineError error={limits.error} onRetry={() => void limits.refresh()} /> : null}
        <Rise index={3}>
          <Panel
            title="Strategy"
            sub={summary.total ? `${summary.active} active · ${summary.paused} paused` : 'Nothing chosen yet'}
            mark={<PanelIcon name="strategies" />}
            action={{ label: 'Manage', onPress: () => router.push('/strategies') }}
          >
            <PanelRow
              label="Running now"
              value={strategies.error ? 'Unavailable' : strategies.loading ? '…' : (summary.label ?? 'None set')}
            />
            <PanelRow label="Strategy Market" value="Hire or sell" onPress={() => router.push('/market')} />
          </Panel>
        </Rise>
        {strategies.error ? <InlineError error={strategies.error} onRetry={strategies.reload} /> : null}
        <Rise index={4}>
          <Panel title="Safety" sub="You can stop it at any time" mark={<PanelIcon name="shield" />}>
            <PanelRow
              label="Trading permission"
              value={limits.data ? (allowance?.permission ?? 'Granted') : '…'}
              status={limits.data ? (allowance?.permission ? 'bad' : 'ok') : undefined}
              onPress={() => router.push('/delegation')}
            />
            <PanelRow label="Limits" value="Caps and allowlist" onPress={() => router.push('/limits')} />
            <PanelRow label="Kill switch" value="Revoke on chain" onPress={() => router.push('/safety')} />
          </Panel>
        </Rise>
      </ScrollView>
      <Button label="Chat with the agent" variant="primary" onPress={() => ask(DEFAULT_AGENT.name, '')} />
      {info ? (
        <InfoSheet
          title="Pause and kill switch"
          lines={[
            'Pause stops the agent loop. Nothing is signed while it is paused.',
            'The kill switch revokes the agent’s trading permission on chain, with your wallet. Open positions are left as they are.',
          ]}
          onClose={() => setInfo(false)}
        />
      ) : null}
      <Sheet
        visible={advanced}
        title="Advanced"
        onClose={() => setAdvanced(false)}
        contentStyle={{ gap: 0 }}
      >
        {ADVANCED.map(([label, href, icon]) => (
          <NavRow
            key={href}
            icon={icon}
            title={label}
            onPress={() => {
              setAdvanced(false);
              router.push(href as never);
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}
