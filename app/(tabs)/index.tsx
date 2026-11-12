/** Home carries only the balance, today's change, positions, agent status and up to three suggestions. */
import React from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useHasHydrated, useStore } from '@/state/store';
import { selectionTick } from '@/ui/haptics';
import { AgentStatus, useAgentStatus } from '@/shell/AgentStatus';
import { PositionsStrip } from '@/shell/PositionsStrip';
import {
  ErrorState,
  Eyebrow,
  Placeholder,
  Press,
  Price,
  Row,
  Screen,
  money,
  space,
} from '@/ui';
import { todayChange } from '@/nav/home';

export default function Home() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (tab) return <Redirect href={{ pathname: '/tools-home', params: { tab } }} />;
  return <SimpleHome />;
}
function SimpleHome() {
  const router = useRouter();
  const hydrated = useHasHydrated();
  const wallet = useStore((s) => s.wallet);
  const walletChecked = useStore((s) => s.walletChecked);
  const hidden = useStore((s) => s.balancesHidden);
  const toggle = useStore((s) => s.toggleBalancesHidden);
  const balance = useAsync(() => repos.portfolio.balance(), [wallet?.address]);
  const history = useAsync(() => system.portfolioHistory('1D'), [wallet?.address]);
  const agent = useAgentStatus();
  useFreshOnReturn(balance);
  useFreshOnReturn(history);
  const change =
    !history.loading && !history.error ? todayChange(history.data?.points, new Date()) : null;
  const suggestions = [
    ...(balance.data?.cash === 0 ? [{ label: 'Add funds to trade', href: '/deposit' }] : []),
    ...(agent.data?.standing === 'none'
      ? [{ label: 'Set your agent limits', href: '/delegate' }]
      : []),
    ...(agent.data?.stopped?.stopped
      ? [{ label: 'Review your paused agent', href: '/agent' }]
      : []),
  ].slice(0, 3);
  if (hydrated && walletChecked && !wallet) return <Redirect href="/welcome" />;
  return (
    <Screen tabBar>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s26, paddingBottom: space.s26 }}
      >
        <View style={{ gap: space.s8 }}>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Total balance. Open portfolio"
            style={{ minHeight: space.s44, justifyContent: 'center' }}
            onPress={() => router.push('/portfolio')}
          >
            <Eyebrow>Total balance</Eyebrow>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            style={{ minHeight: space.s44, justifyContent: 'center' }}
            onPress={() => {
              selectionTick();
              toggle();
              AccessibilityInfo.announceForAccessibility(
                hidden ? 'Balance shown' : 'Balance hidden',
              );
            }}
          >
            {balance.loading ? (
              <Placeholder height={space.s44} />
            ) : (
              <Price variant="heroBalance" numberOfLines={1} adjustsFontSizeToFit>
                {!balance.loading && !balance.error && balance.data
                  ? money(balance.data.total)
                  : '—'}
              </Price>
            )}
          </Press>
          <Price
            variant="secondary"
            tone={change === null || change === 0 ? 'neutral' : change > 0 ? 'up' : 'down'}
          >
            {change === null
              ? 'Today’s change unavailable'
              : `${change > 0 ? '+' : ''}${money(change)} balance change today`}
          </Price>
          {balance.error ? <ErrorState error={balance.error} onRetry={balance.reload} /> : null}
        </View>
        <PositionsStrip />
        <AgentStatus state={agent} />
        {suggestions.length ? (
          <View>
            {suggestions.map((s) => (
              <Row key={s.href} title={s.label} onPress={() => router.push(s.href as never)} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
