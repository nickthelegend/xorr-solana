/**
 * One prediction market. The desktop draws its page with a docked Yes/No ticket (`src/web/predict`); the phone opens the
 * same market on its asset page, where the ticket is a sheet.
 */
import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/ui';
import { useDesktop } from '@/desktop/useDesktop';
import { WebPredictMarket } from '@/web/predict/WebPredictMarket';

export default function PredictMarketPage() {
  const desktop = useDesktop();
  const p = useLocalSearchParams<{ market: string; venue?: string; cluster?: string }>();
  if (desktop) return <WebPredictMarket />;
  return (
    <Screen>
      <Redirect
        href={{
          pathname: '/venue-market',
          params: {
            kind: 'predict',
            market: p.market,
            venue: p.venue ?? 'pmamm',
            ...(p.cluster ? { cluster: p.cluster } : {}),
          },
        }}
      />
    </Screen>
  );
}
