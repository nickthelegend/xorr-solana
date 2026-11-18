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
import {
  AgentMark,
  BackButton,
  Button,
  Eyebrow,
  IconButton,
  InfoButton,
  InfoSheet,
  InlineError,
  NavRow,
  Press,
  Screen,
  Sheet,
  SheetCard,
  Text,
  colors,
  money,
  signIn,
  space,
} from '@/ui';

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

/** The agent's own page: what it is doing, its strategy and limits, pause and the kill switch. Opened from Chats. */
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
  return (
    <Screen testID="agent-home-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={back} />
        <AgentMark size={36} live={status.label === 'Running'} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          XORR Agent
        </Text>
        <InfoButton
          onPress={() => setInfo(true)}
          accessibilityLabel="How pause and the kill switch work"
        />
        <IconButton name="gear" accessibilityLabel="Advanced" onPress={() => setAdvanced(true)} />
      </View>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{ gap: space.s12, paddingTop: space.s16, paddingBottom: space.s26 }}
      >
        <SheetCard padding={space.s18} style={{ gap: space.s14 }}>
          <Eyebrow small>Now</Eyebrow>
          <Text variant="bodyLg" accessibilityLiveRegion="polite" numberOfLines={4}>
            {line}
          </Text>
          {runs.error ? (
            <InlineError error={runs.error} onRetry={() => void runs.refresh()} />
          ) : null}
          {look.error ? (
            <InlineError error={look.error} onRetry={() => void look.refresh()} />
          ) : null}
          <AgentStatus controls state={status} />
        </SheetCard>
        <View style={{ flexDirection: 'row', gap: space.s12 }}>
          <Tile
            label="Strategy"
            onPress={() => router.push('/strategies')}
            value={
              strategies.error
                ? 'Unavailable'
                : strategies.loading
                  ? '…'
                  : (summary.label ?? 'None set')
            }
            detail={
              summary.total ? `${summary.active} active · ${summary.paused} paused` : 'Choose one'
            }
          />
          <Tile
            label="Daily limit"
            onPress={() => router.push('/limits')}
            value={
              limits.error ? 'Unavailable' : limits.data ? money(limits.data.dailyCapUsd) : '…'
            }
            detail={allowance ? `${money(allowance.left)} left today` : ' '}
          />
        </View>
        {strategies.error ? (
          <InlineError error={strategies.error} onRetry={strategies.reload} />
        ) : null}
        {limits.error ? (
          <InlineError error={limits.error} onRetry={() => void limits.refresh()} />
        ) : null}
        <NavRow
          icon="compass"
          title="Strategy Market"
          detail="Hire proven strategies, or sell yours"
          onPress={() => router.push('/market')}
        />
        {allowance?.permission ? (
          <NavRow
            icon="shield"
            title="Permission"
            detail={allowance.permission}
            onPress={() => router.push('/delegation')}
          />
        ) : null}
      </ScrollView>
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

function Tile({
  label,
  value,
  detail,
  onPress,
}: {
  label: string;
  value: string;
  detail: string;
  onPress: () => void;
}) {
  return (
    <Press
      style={{ flex: 1 }}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${value}. ${detail}`}
      onPress={onPress}
    >
      <SheetCard padding={space.s16} style={{ gap: space.s6, minHeight: 104 }}>
        <Text variant="secondary" color={colors.ink55}>
          {label}
        </Text>
        <Text variant="cardTitleLg" numberOfLines={2} figure="own">
          {value}
        </Text>
        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1} figure="own">
          {detail}
        </Text>
      </SheetCard>
    </Press>
  );
}
