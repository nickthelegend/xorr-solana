import { Link } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { useAsync } from '@/data/useAsync';
import { Button, ErrorState, Row, Text, space } from '@/ui';
import { xorrApi } from './xorr';
export function XorrStats({ cluster }: { cluster: 'devnet' | 'mainnet-beta' }) {
  const [show, setShow] = useState(false);
  const state = useAsync(
    () => (show ? xorrApi.stats(cluster) : Promise.resolve(null)),
    [show, cluster],
  );
  const data = state.loading ? null : state.data;
  return (
    <View style={{ gap: space.s8 }}>
      <Link
        href={{ pathname: '/stats', params: { cluster } }}
        style={{ minHeight: 44, paddingVertical: space.s12 }}
      >
        <Text>Open public market activity</Text>
      </Link>
      <Button
        label={show ? 'Hide chain stats' : 'View chain stats'}
        variant="ghost"
        onPress={() => setShow(!show)}
      />
      {show ? (
        <>
          <Text variant="secondarySm">
            {cluster === 'devnet' ? 'Devnet test activity · mUSDC' : 'Mainnet activity · USDC'}
          </Text>
          {state.error ? (
            <ErrorState error={state.error} onRetry={state.reload} />
          ) : state.loading ? (
            <Text variant="secondary">Reading chain history…</Text>
          ) : data ? (
            <>
              <Text variant="secondarySm">
                {data.source} · {new Date(data.observedAt).toUTCString()}
              </Text>
              {data.complete ? (
                <>
                  <Row title="Unique trader wallets" value={String(data.uniqueTraderWallets)} />
                  <Row title="Trades" value={String(data.swaps)} />
                  <Row title="Volume" value={data.volumeUsdc ?? 'Unavailable'} />
                  <Row title="Creator fees" value={data.creatorFeesUsdc ?? 'Unavailable'} />
                </>
              ) : (
                <Text variant="secondary">
                  History is incomplete. Totals are unavailable. {data.setupRequired}
                </Text>
              )}
              <Button label="Refresh chain stats" variant="ghost" onPress={state.reload} />
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
