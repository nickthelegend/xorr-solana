import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { strategyMarket } from '@/strategyMarket/api';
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
import { RollingNumber } from '@/ui/RollingNumber';
import {
  AgentMark,
  BackButton,
  Button,
  InfoButton,
  InfoSheet,
  InlineError,
  Panel,
  PanelRow,
  Press,
  Screen,
  Text,
  colors,
  money,
  radius,
  signIn,
  space,
} from '@/ui';

const AGENT_ART = require('../assets/art/agent-avatar.png');
/** The agent stopped (2026-11-19 ChatGPT scene), in the same circle while it is paused. */
const PAUSED_ART = require('../assets/art/scenes/agent-paused.png');


/**
 * The XORR agent's own page and its settings: what it is doing, pause and the kill switch, the day's limit, and every
 * setting as a grouped row. Opened from the Agents tab's Limits.
 *
 * Laid out in Clashy's profile arrangement (2026-11-20, v10): the mascot on the left with the agent's name and what it is
 * doing, the pause and kill-switch row, three tiles (the day's limit, spent, left), then rows on black under three
 * headings (Limits, Strategies, Agents) — the "Advanced" sheet's links are folded into them — and the chat as the one
 * primary action.
 */
export default function AgentHomeRoute() {
  return useDesktop() ? <WebAgentHome /> : <AgentHome />;
}

function AgentHome() {
  const back = useGoBack();
  const router = useRouter();
  const status = useAgentStatus();
  const now = useNow();
  const runs = usePoll(() => system.runs(20), 15_000);
  const look = usePoll(() => system.agentLastLook(), 15_000);
  const strategies = useAsync(() => repos.strategies.list(), []);
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const subs = useAsync(() => strategyMarket.subscriptions('active'), []);
  const limits = usePoll(() => system.limits(), 15_000);
  useFreshOnReturn(strategies);
  const summary = strategySummary(strategies.data ?? []);
  const allowance = limits.data ? agentAllowance(limits.data, now) : undefined;
  // The state in a few words on screen; the agent's last look (why it is or isn't trading) is in the (i) sheet.
  const line = tradingLine(tradingNow(runs.data, { failed: !!runs.error, now }), null);
  const lastLook = !look.error && look.data?.looked ? look.data.headline : null;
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
            Pause or revoke it any time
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
  const roster = agents.data ?? [];
  const hiredCount = roster.filter((a) => a.hired || a.custom).length;
  const copying = subs.data?.subscriptions.length;
  const value = (v: string | undefined, err: unknown) => (err ? 'Unavailable' : (v ?? '\u2026'));
  return (
    <Screen testID="agent-home-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={back} />
        <View style={{ marginLeft: 'auto' }}>
          <InfoButton
            onPress={() => setInfo(true)}
            accessibilityLabel="What the agent is doing, and how pause and the kill switch work"
          />
        </View>
      </View>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s12, paddingTop: space.s8, paddingBottom: space.s26 }}
      >
        {/* Clashy's profile head (2026-11-20): the mascot on the left, the agent's name and what it is doing beside it. */}
        <Rise index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s14, paddingBottom: space.s4 }}>
          <View
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              backgroundColor: colors.surfaceAlt,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Paused, the circle shows the agent stopped; the change of state settles in (PopIn keyed by it). */}
            <PopIn key={status.label === 'Paused' ? 'paused' : 'agent'}>
              {status.label === 'Paused' ? (
                <Image source={PAUSED_ART} style={{ width: 84, height: 84 }} contentFit="contain" accessibilityIgnoresInvertColors />
              ) : (
                <Image source={AGENT_ART} style={{ width: 84, height: 84 }} contentFit="cover" accessibilityIgnoresInvertColors />
              )}
            </PopIn>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
            <Text variant="title" numberOfLines={1}>
              XORR Agent
            </Text>
            <Text variant="meta" accessibilityLiveRegion="polite" numberOfLines={2}>
              {line}
            </Text>
          </View>
        </Rise>
        {runs.error ? <InlineError error={runs.error} onRetry={() => void runs.refresh()} /> : null}
        {look.error ? <InlineError error={look.error} onRetry={() => void look.refresh()} /> : null}
        <Rise index={1}>
          <AgentStatus controls state={status} />
        </Rise>
        {/* Three tiles: the day's limit, what is spent, what is left. */}
        <Rise index={2} style={{ flexDirection: 'row', gap: space.s8 }}>
          <Tile label="Daily limit" value={value(limits.data ? money(limits.data.dailyCapUsd) : undefined, limits.error)} onPress={() => router.push('/limits')} />
          <Tile label="Spent today" value={value(spent != null ? money(spent) : undefined, limits.error)} onPress={() => router.push('/limits')} />
          <Tile label="Left today" value={value(allowance ? money(allowance.left) : undefined, limits.error)} onPress={() => router.push('/limits')} />
        </Rise>
        {limits.error ? <InlineError error={limits.error} onRetry={() => void limits.refresh()} /> : null}

        {/* The settings, as grouped rows: limits, strategies, agents. */}
        <Rise index={3}>
          <Panel plain title="Limits">
            <PanelRow label="Daily spend limit" value={value(limits.data ? money(limits.data.dailyCapUsd) : undefined, limits.error)} onPress={() => router.push('/limits')} />
            <PanelRow label="Risk profile" onPress={() => router.push('/agent/risk')} />
            <PanelRow
              label="Trading permission"
              value={limits.data ? (allowance?.permission ?? 'Granted') : '\u2026'}
              status={limits.data ? (allowance?.permission ? 'bad' : 'ok') : undefined}
              onPress={() => router.push('/delegation')}
            />
            <PanelRow label="Kill switch" onPress={() => router.push('/safety')} />
          </Panel>
        </Rise>
        <Rise index={4}>
          <Panel plain title="Strategies">
            <PanelRow
              label="Running now"
              value={strategies.error ? 'Unavailable' : strategies.loading ? '\u2026' : (summary.label ?? 'None set')}
              onPress={() => router.push('/strategies')}
            />
            <PanelRow label="Copying" value={subs.error ? '' : copying === undefined ? '\u2026' : String(copying)} onPress={() => router.push('/market/copies' as never)} />
            <PanelRow label="Strategy Market" onPress={() => router.push('/market')} />
            <PanelRow label="Basket" onPress={() => router.push('/agent/basket')} />
          </Panel>
        </Rise>
        {strategies.error ? <InlineError error={strategies.error} onRetry={strategies.reload} /> : null}
        <Rise index={5}>
          <Panel plain title="Agents">
            <PanelRow label="Your agents" value={agents.error ? '' : agents.data ? `${hiredCount} hired` : '\u2026'} onPress={() => router.push('/bot/roster')} />
            <PanelRow label="New agent" onPress={() => router.push('/agent/new')} />
            <PanelRow label="Messages" onPress={() => router.push('/bot')} />
            <PanelRow label="All tools" onPress={() => router.push('/tools')} />
          </Panel>
        </Rise>
      </ScrollView>
      <Button label="Chat with the agent" variant="primary" onPress={() => ask(DEFAULT_AGENT.name, '')} />
      {info ? (
        <InfoSheet
          title="Your agent"
          lines={[
            lastLook,
            'Pause stops the agent loop. Nothing is signed while it is paused.',
            'The kill switch revokes the agent’s trading permission on chain, with your wallet. Open positions are left as they are.',
          ]}
          onClose={() => setInfo(false)}
        />
      ) : null}
    </Screen>
  );
}

/** One of the three tiles: the figure over its label, on the one card grey; each opens the limits. */
function Tile({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${value}`}
      onPress={onPress}
      style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.tile, paddingVertical: space.s12, paddingHorizontal: space.s12, gap: space.s4 }}
    >
      <RollingNumber value={value} variant="rowValue" figure="own" />
      <Text variant="label" color={colors.ink55} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}
