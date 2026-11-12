import React from 'react';
import { View } from 'react-native';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Button, ErrorState, Text, space } from '@/ui';
import type { Action, Asset } from './model';
/** One tap selects the matched payout; the existing wallet review and signature still apply. */
export function Hedge({
  asset,
  onBuy,
}: {
  asset: Asset;
  onBuy: (asset: Asset, action: Action) => void;
}) {
  const state = useAsync(async () => {
    const params = new URLSearchParams({ venue: asset.venue, market: asset.market });
    if (asset.position) params.set('position', asset.position);
    if (asset.traderPdaIndex != null) params.set('traderPdaIndex', String(asset.traderPdaIndex));
    if (asset.subaccountIndex != null) params.set('subaccountIndex', String(asset.subaccountIndex));
    return api.get<{
      status: string;
      coverage?: string;
      proposal: {
        market: string;
        name: string;
        side: 'yes' | 'no';
        cluster: 'mainnet-beta';
      } | null;
    }>(`/predict/hedge?${params}`);
  }, [asset.venue, asset.market, asset.position, asset.traderPdaIndex, asset.subaccountIndex]);
  useFreshOnReturn(state);
  const proposal = state.loading ? null : state.data?.proposal;
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="secondary">Hedge with XORR</Text>
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : proposal ? (
        <>
          <Text variant="secondarySm">{proposal.name}</Text>
          <Text variant="secondarySm">{state.data?.coverage}</Text>
          <Button
            label={`Buy ${proposal.side.toUpperCase()} hedge`}
            variant="secondary"
            onPress={() =>
              onBuy(
                {
                  kind: 'predict',
                  venue: 'pmamm',
                  market: proposal.market,
                  name: proposal.name,
                  cluster: proposal.cluster,
                },
                proposal.side,
              )
            }
          />
        </>
      ) : (
        <Text variant="secondarySm">
          {state.loading ? 'Finding a matching payout…' : state.data?.status}
        </Text>
      )}
    </View>
  );
}
