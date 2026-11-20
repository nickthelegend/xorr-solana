/**
 * Copy a strategy, step 4 of 4 (2026-11-20): the receipt. Every line is the executor's subscription row as
 * `/me/subscriptions` returns it after the hold — not what the screens before it asked for.
 */
import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { Button, InlineError, Placeholder, Screen, Text, money, space, wholeMoney } from '@/ui';
import { PopIn } from '@/ui/PopIn';
import { strategyMarket } from '@/strategyMarket/api';
import { priceLabel, priceSplit, shortHash } from '@/strategyMarket/format';
import { KV, StepHeader } from '@/strategyMarket/flow';

const ART = require('../../assets/art/scenes/copy-trade.png');

export default function CopyReceipt() {
  const { id, sub } = useLocalSearchParams<{ id: string; sub: string }>();
  const router = useRouter();
  const subs = useAsync(() => strategyMarket.subscriptions('all'), [sub]);
  const s = subs.data?.subscriptions.find((x) => x.id === sub);
  const split = priceSplit(s?.price, s?.marketFeePct ?? s?.strategy?.marketFeePct);
  const done = () => router.replace({ pathname: '/market/[id]', params: { id } });

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <StepHeader step={4} total={4} title="Copying" onBack={done} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s8, paddingBottom: space.s16 }}
      >
        <View style={{ alignItems: 'center', gap: space.s4, paddingBottom: space.s12 }}>
          <PopIn>
            <Image source={ART} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 120, height: 120 }} resizeMode="contain" />
          </PopIn>
          <Text variant="title" align="center" numberOfLines={2}>
            {s?.strategyTitle ?? ' '}
          </Text>
        </View>
        {subs.error && !subs.data ? (
          <InlineError error={subs.error} onRetry={subs.reload} label="Your copies" />
        ) : !s ? (
          <Placeholder height={300} />
        ) : (
          <>
            <KV label="Status" value={s.status === 'active' ? 'Active' : 'Ended'} strong />
            <KV label="Copied by" value={s.agentId ? 'Your agent' : 'You'} />
            <KV label="Amount" value={wholeMoney(s.budgetUsdc)} />
            <KV label="Max per trade" value={s.limits.maxUsdcPerTrade ? wholeMoney(s.limits.maxUsdcPerTrade) : 'No cap'} />
            <KV label="Stop if down" value={s.limits.stopLossPct ? `${s.limits.stopLossPct}%` : 'Never'} />
            {s.limits.maxLeverage ? <KV label="Max leverage" value={`${s.limits.maxLeverage}×`} /> : null}
            <KV label="Signals" value={s.autoExecute ? 'Run in my limits' : 'Ask me first'} />
            <KV label="Price" value={priceLabel(s.price)} />
            {split?.kind === 'monthly' ? <KV label={`XORR fee · ${split.marketFeePct}%`} value={money(split.marketFee)} /> : null}
            {split?.kind === 'performance' ? <KV label={`XORR fee · ${split.marketFeePct}%`} value={`${split.marketFeePctOfProfit}% of profit`} /> : null}
            <KV label="Owed now" value={money(s.fees.owedUsdc)} />
            <KV label="Started" value={new Date(s.startedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} />
            <KV label="Receipt" value={shortHash(s.id, 8, 4)} last />
          </>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s16, gap: space.s10 }}>
        <Button label="My copies" onPress={() => router.replace('/market/copies')} testID="copied-copies" />
        <Button label="Done" variant="secondary" onPress={done} />
      </View>
    </Screen>
  );
}
