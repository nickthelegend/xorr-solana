/** Spec alias preserves the requested network and opens the canonical public page. */
import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/ui';
import { statsCluster } from '@/data/pmammStats';
export default function PredictStatsPage() {
  const params = useLocalSearchParams<{ cluster?: string }>();
  return (
    <Screen>
      <Redirect href={{ pathname: '/stats', params: { cluster: statsCluster(params.cluster) } }} />
    </Screen>
  );
}
