import React, { useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { usePoll } from '@/data/usePoll';
import { tradingLine, tradingNow } from '@/state/tradingNow';
import { AgentStatus, useAgentStatus } from '@/shell/AgentStatus';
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
} from '@/ui';

export default function Agent() {
  const router = useRouter();
  const status = useAgentStatus();
  const [advanced, setAdvanced] = useState(false);
  const runs = usePoll(() => system.runs(20), 15_000);
  const look = usePoll(() => system.agentLastLook(), 15_000);
  const strategies = useAsync(() => repos.strategies.list(), []);
  const limits = useAsync(() => system.limits(), []);
  const line = tradingLine(
    tradingNow(runs.data, { failed: !!runs.error }),
    !look.error && look.data?.looked ? look.data : null,
  );
  return (
    <Screen tabBar>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="screenTitle">Agent</Text>
        <Button label="Advanced" variant="ghost" onPress={() => setAdvanced(true)} />
      </View>
      <ScrollView
        contentContainerStyle={{ gap: space.s16, paddingTop: space.s16, paddingBottom: space.s26 }}
      >
        <SheetCard>
          <Text variant="cardTitle">Now</Text>
          <Text variant="body" color={colors.ink55} style={{ marginTop: space.s8 }}>
            {line}
          </Text>
        </SheetCard>
        <SheetCard>
          <Text variant="cardTitle">Strategy</Text>
          {strategies.error ? (
            <ErrorState error={strategies.error} onRetry={strategies.reload} />
          ) : strategies.loading ? (
            <LoadingRows count={1} />
          ) : !strategies.data?.length ? (
            <Text variant="body" color={colors.ink55}>
              No strategy set. Choose one in Advanced.
            </Text>
          ) : (
            strategies.data.map((s) => (
              <Row
                key={s.id}
                title={s.label}
                secondary={s.state}
                onPress={() => router.push(`/strategy/${s.id}`)}
              />
            ))
          )}
        </SheetCard>
        <SheetCard>
          <Text variant="cardTitle">Limits</Text>
          {limits.error ? (
            <ErrorState error={limits.error} onRetry={limits.reload} />
          ) : limits.data ? (
            <Text variant="body" color={colors.ink55}>
              {money(limits.data.dailyCapUsd)} per day · {money(limits.data.remainingUsd)} left
            </Text>
          ) : (
            <LoadingRows count={1} />
          )}
        </SheetCard>
        <AgentStatus controls state={status} />
      </ScrollView>
      <Modal
        visible={advanced}
        animationType="slide"
        onRequestClose={() => setAdvanced(false)}
        presentationStyle="pageSheet"
      >
        <Screen sheet>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text variant="screenTitle">Advanced</Text>
            <CloseButton onPress={() => setAdvanced(false)} />
          </View>
          <ScrollView>
            {(
              [
                ['Messages', '/bot'],
                ['Agents & research', '/tools-home'],
                ['New agent', '/agent/new'],
                ['Strategies', '/strategies'],
                ['Limits', '/limits'],
                ['Risk', '/agent/risk'],
                ['Permissions', '/delegation'],
                ['All tools', '/tools'],
              ] as const
            ).map(([label, href]) => (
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
