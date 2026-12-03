/**
 * Predict. The desktop has a page of its own for it (`src/web/predict`); the phone keeps predictions as a segment of
 * Trade, so this address opens that segment there.
 */
import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/ui';
import { useDesktop } from '@/desktop/useDesktop';
import { WebPredict } from '@/web/predict/WebPredict';

export default function PredictPage() {
  const desktop = useDesktop();
  const { source } = useLocalSearchParams<{ source?: string }>();
  if (desktop) return <WebPredict />;
  return (
    <Screen>
      <Redirect href={{ pathname: '/trade', params: { kind: 'predict', ...(source ? { source } : {}) } }} />
    </Screen>
  );
}
