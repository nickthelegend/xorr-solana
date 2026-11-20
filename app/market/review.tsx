/**
 * Copy a strategy, step 3 of 4 (2026-11-20): everything chosen, and the money — the creator's price, XORR's marketplace
 * fee taken from it, what the creator keeps, and what you pay. Held to confirm, because it commits a fee and lets
 * signals spend inside the limits. The receipt is the executor's own subscription row.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { apiReason } from '@/data/apiError';
import { useLogos } from '@/data/useLogos';
import { HoldButton, Placeholder, Screen, Text, colors, money, space, wholeMoney } from '@/ui';
import { strategyMarket } from '@/strategyMarket/api';
import { instrumentSymbol, priceLabel, priceSplit } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { Heading, KV, StepHeader } from '@/strategyMarket/flow';
import { planFromParams, planLimits } from '@/strategyMarket/copyPlan';

export default function CopyReview() {
  const params = useLocalSearchParams();
  const plan = planFromParams(params);
  const amount = plan.amount ?? 0;
  const goBack = useGoBack();
  const router = useRouter();
  const listing = useAsync(() => strategyMarket.get(plan.id), [plan.id]);
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const s = listing.data;
  const agent = plan.agentId ? (agents.data ?? []).find((a) => a.id === plan.agentId) : undefined;
  const logos = useLogos(s ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : []);
  const perp = s?.instrument.kind === 'perp';
  const split = priceSplit(s?.price, s?.marketFeePct);
  const [error, setError] = useState<string>();

  async function commit() {
    if (!s) return;
    setError(undefined);
    try {
      const res = await strategyMarket.subscribe(s.id, {
        budgetUsdc: amount,
        limits: planLimits({ perTrade: plan.perTrade ?? null, stopPct: plan.stopPct ?? null, maxLev: plan.maxLev ?? null }, perp),
        autoExecute: !perp && !!plan.auto,
        ...(plan.agentId ? { agentId: plan.agentId } : {}),
      });
      router.replace({ pathname: '/market/copied', params: { id: s.id, sub: res.subscription.id } });
    } catch (e) {
      setError(apiReason(e) ?? (e instanceof Error ? e.message : 'The executor did not take this copy.'));
    }
  }

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <StepHeader step={3} total={4} title="Review" onBack={goBack} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s16 }}
      >
        {!s ? (
          <Placeholder height={240} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingBottom: space.s8 }}>
              <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={40} />
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {s.title}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {`${s.instrument.label} · ${s.timeframe} · ${s.sealed ? 'sealed' : 'open rules'}`}
                </Text>
              </View>
            </View>
            <KV label="Copied by" value={plan.agentId ? (agent?.name ?? 'Your agent') : 'You'} />
            <KV label="Amount" value={wholeMoney(amount)} strong />
            <KV label="Max per trade" value={plan.perTrade ? wholeMoney(plan.perTrade) : 'No cap'} />
            <KV label="Stop if down" value={plan.stopPct ? `${plan.stopPct}% · ${money((amount * plan.stopPct) / 100)}` : 'Never'} />
            {perp ? <KV label="Max leverage" value={plan.maxLev ? `${plan.maxLev}×` : 'Any'} /> : null}
            <KV label="Signals" value={!perp && plan.auto ? 'Run in my limits' : 'Ask me first'} last />

            <Heading title="Price" />
            <KV label="Creator’s price" value={priceLabel(s.price)} />
            {split?.kind === 'monthly' ? (
              <>
                <KV label={`XORR fee · ${split.marketFeePct}%`} value={`${money(split.marketFee)} of it`} />
                <KV label="Creator keeps" value={money(split.creatorGets)} />
                <KV label="You pay" value={split.pays === 0 ? 'Nothing' : `${money(split.pays)} a month`} strong last />
              </>
            ) : split?.kind === 'performance' ? (
              <>
                <KV label={`XORR fee · ${split.marketFeePct}%`} value={`${split.marketFeePctOfProfit}% of profit`} />
                <KV label="Creator keeps" value={`${split.creatorGetsPct}% of profit`} />
                <KV label="You pay" value={`${split.paysPct}% of new profit`} strong last />
              </>
            ) : (
              <KV label="XORR fee" value="Not stated by the server" last />
            )}
            <Text variant="meta" style={{ paddingTop: space.s10 }}>
              {split?.kind === 'monthly' && split.pays > 0 ? 'The first month is owed now. You sign each payment.' : 'You sign each payment in your wallet.'}
            </Text>
          </>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s16, gap: space.s10 }}>
        {error ? (
          <Text variant="meta" color={colors.warn} accessibilityLiveRegion="polite" numberOfLines={3}>
            {error}
          </Text>
        ) : null}
        <HoldButton
          label={`Hold to copy with ${wholeMoney(amount)}`}
          onCommit={commit}
          disabled={!s || !(amount >= 1)}
          tone="accent"
          ramp
          accessibilityHint="Copies this strategy with the amount and limits above"
          testID="review-hold"
        />
      </View>
    </Screen>
  );
}
