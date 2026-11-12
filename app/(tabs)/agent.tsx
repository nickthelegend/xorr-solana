import React, { useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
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
import {
  Button,
  CloseButton,
  ErrorState,
  LoadingRows,
  Row,
  Screen,
  SheetCard,
  Text,
  colors,
  money,
  space,
  useReducedMotion,
} from '@/ui';

const ADVANCED = [
  ['Messages', '/bot'],
  ['Agents & research', '/tools-home'],
  ['New agent', '/agent/new'],
  ['Strategies', '/strategies'],
  ['Limits', '/limits'],
  ['Risk', '/agent/risk'],
  ['Permissions', '/delegation'],
  ['All tools', '/tools'],
] as const;

export default function Agent() {
  const router = useRouter();
  const status = useAgentStatus();
  const reduced = useReducedMotion();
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
  return (
    <Screen tabBar testID="agent-screen">
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: space.s12,
        }}
      >
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Agent
        </Text>
        <Button label="Advanced" variant="ghost" onPress={() => setAdvanced(true)} />
      </View>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{ gap: space.s12, paddingTop: space.s16, paddingBottom: space.s26 }}
      >
        <SheetCard>
          <Text variant="cardTitle">Now</Text>
          <Text
            variant="body"
            color={colors.ink55}
            style={{ marginVertical: space.s12 }}
            accessibilityLiveRegion="polite"
          >
            {line}
          </Text>
          {runs.error ? (
            <ErrorState error={runs.error} onRetry={() => void runs.refresh()} />
          ) : null}
          {look.error ? (
            <ErrorState error={look.error} onRetry={() => void look.refresh()} />
          ) : null}
          <AgentStatus controls state={status} />
        </SheetCard>
        <SheetCard>
          <Text variant="cardTitle">Strategy</Text>
          {strategies.error ? (
            <ErrorState error={strategies.error} onRetry={strategies.reload} />
          ) : strategies.loading ? (
            <LoadingRows count={1} />
          ) : (
            <View style={{ gap: space.s8, marginTop: space.s8 }}>
              <Text variant="body" numberOfLines={2} figure="own">
                {summary.label ?? 'No strategy set'}
              </Text>
              <Text variant="secondary" color={colors.ink55}>
                {summary.total
                  ? `${summary.active} active · ${summary.paused} paused · ${summary.total} total`
                  : 'Choose a strategy in Advanced.'}
              </Text>
              {summary.total ? (
                <Text variant="footnote" color={colors.ink55}>
                  Manage all strategies in Advanced.
                </Text>
              ) : null}
            </View>
          )}
        </SheetCard>
        <SheetCard>
          <Text variant="cardTitle">Limits</Text>
          {limits.error ? (
            <ErrorState error={limits.error} onRetry={() => void limits.refresh()} />
          ) : allowance && limits.data ? (
            <View style={{ gap: space.s8, marginTop: space.s8 }}>
              {allowance.permission ? (
                <Text variant="body">Permission: {allowance.permission}</Text>
              ) : null}
              <Text variant="body" color={colors.ink55} figure="own">
                {money(limits.data.dailyCapUsd)} per day · {money(allowance.left)} left
              </Text>
            </View>
          ) : (
            <LoadingRows count={1} />
          )}
        </SheetCard>
      </ScrollView>
      <Modal
        visible={advanced}
        animationType={reduced ? 'none' : 'slide'}
        onRequestClose={() => setAdvanced(false)}
        presentationStyle="pageSheet"
      >
        <Screen sheet testID="agent-advanced-screen">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: space.s12,
            }}
          >
            <Text variant="screenTitle" style={{ flex: 1 }}>
              Advanced
            </Text>
            <CloseButton accessibilityLabel="Close Advanced" onPress={() => setAdvanced(false)} />
          </View>
          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{ paddingTop: space.s12 }}
          >
            {ADVANCED.map(([label, href]) => (
              <Row
                key={href}
                title={label}
                onPress={() => {
                  setAdvanced(false);
                  router.push(href as never);
                }}
              />
            ))}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}
