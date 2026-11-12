/** Read-only venue detail for the shell; no fake execution controls or simulated price charts. */
import React from 'react';
import { ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useGoBack } from '@/nav/useGoBack';
import { ErrorState, HeaderBar, LoadingRows, Row, Screen, Text, colors, price, space } from '@/ui';
export default function VenueMarket() {
  const back = useGoBack();
  const { kind, venue, market } = useLocalSearchParams<{
    kind?: string;
    venue?: string;
    market?: string;
  }>();
  const valid =
    !!market &&
    ((kind === 'perps' && ['phoenix', 'jupperps'].includes(venue ?? '')) ||
      (kind === 'predict' && venue === 'pmamm'));
  const state = useAsync(async () => {
    if (!valid) throw new Error('Choose a market from Trade.');
    if (kind === 'perps')
      return api.get<{ markPrice: number | null }>(
        `/perps/${venue}/mark?market=${encodeURIComponent(market!)}`,
      );
    return api.get<{
      yesCents: number;
      noCents: number;
      name: string;
      effectiveLiquidityUsdc: number;
    }>(`/predict/pmamm/markets/${encodeURIComponent(market!)}`);
  }, [kind, venue, market]);
  return (
    <Screen>
      <HeaderBar onBack={back} title={<Text variant="screenTitle">{market ?? 'Market'}</Text>} />
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingTop: space.s20 }}>
        <Text variant="cardTitle">
          {venue === 'pmamm' ? 'pm-AMM' : venue === 'phoenix' ? 'Phoenix' : 'Jupiter'}
        </Text>
        {state.error ? (
          <ErrorState error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <LoadingRows count={2} />
        ) : state.data && 'markPrice' in state.data ? (
          <Row
            title="Mark price"
            value={state.data.markPrice === null ? 'No price' : price(state.data.markPrice)}
            figure="market"
          />
        ) : state.data && 'yesCents' in state.data ? (
          <>
            <Text variant="cardTitle">{state.data.name}</Text>
            <Row
              title="YES"
              value={`${state.data.yesCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`}
              figure="market"
            />
            <Row
              title="NO"
              value={`${state.data.noCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`}
              figure="market"
            />
          </>
        ) : null}
        <Text variant="body" color={colors.ink55}>
          Read-only market. Wallet order entry for this venue is not connected yet.
        </Text>
      </ScrollView>
    </Screen>
  );
}
