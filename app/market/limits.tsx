/**
 * Copy a strategy, step 2 of 4 (2026-11-20): the limits every signal is checked against before anything is placed —
 * the most one trade may use, the loss at which copying stops, whether a signal asks first, and for a perp the most
 * leverage you accept. The executor enforces each of these (`server/src/strategy-market/delivery.ts`).
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { Button, Placeholder, Screen, Text, colors, money, space, wholeMoney } from '@/ui';
import { strategyMarket } from '@/strategyMarket/api';
import { ChoiceRow, Heading, PillChoices, StepHeader } from '@/strategyMarket/flow';
import { LEVERAGE_CAPS, STOP_CHOICES, perTradeChoices, planFromParams, planToParams } from '@/strategyMarket/copyPlan';

export default function CopyLimits() {
  const params = useLocalSearchParams();
  const plan = planFromParams(params);
  const amount = plan.amount ?? 0;
  const goBack = useGoBack();
  const router = useRouter();
  const listing = useAsync(() => strategyMarket.get(plan.id), [plan.id]);
  const s = listing.data;
  const perp = s?.instrument.kind === 'perp';
  const listedSignal = s?.signals.find((x) => x.kind === 'listed');
  const leverage = s?.rules?.leverage ?? (typeof listedSignal?.body.leverage === 'number' ? listedSignal.body.leverage : undefined);

  const [perTrade, setPerTrade] = useState<number | null>(plan.perTrade ?? null);
  const [stop, setStop] = useState<number | null>(plan.stopPct ?? 20);
  const [auto, setAuto] = useState(plan.auto ?? false);
  const [maxLev, setMaxLev] = useState<number | null>(plan.maxLev ?? null);
  const overCap = perp && maxLev !== null && leverage !== undefined && leverage > maxLev;

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <StepHeader step={2} total={4} title="Limits" onBack={goBack} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s8, paddingBottom: space.s16, gap: space.s10 }}
      >
        <Heading title="Max per trade" right={<Text variant="meta">{`of ${wholeMoney(amount)}`}</Text>} />
        <PillChoices
          label="Max per trade"
          options={perTradeChoices(amount).map((v) => ({ value: v, label: v === null ? 'No cap' : wholeMoney(v) }))}
          value={perTrade}
          onChange={setPerTrade}
        />

        <Heading title="Stop if down" right={<Text variant="meta">{stop ? `at −${money((amount * stop) / 100)}` : 'never stops'}</Text>} />
        <PillChoices
          label="Stop if down"
          options={STOP_CHOICES.map((v) => ({ value: v, label: v === null ? 'Never' : `${v}%` }))}
          value={stop}
          onChange={setStop}
        />

        {perp ? (
          <>
            <Heading title="Max leverage" right={leverage ? <Text variant="meta">{`it trades ${leverage}×`}</Text> : undefined} />
            <PillChoices
              label="Max leverage"
              options={LEVERAGE_CAPS.map((v) => ({ value: v, label: v === null ? 'Any' : `${v}×` }))}
              value={maxLev}
              onChange={setMaxLev}
            />
            {overCap ? (
              <Text variant="meta" color={colors.warn}>
                {`Under its ${leverage}×: the executor would refuse this copy`}
              </Text>
            ) : null}
          </>
        ) : null}

        <Heading title="When a signal comes" />
        {!s ? (
          <Placeholder height={64} />
        ) : (
          <View>
            <ChoiceRow title="Ask me first" sub="Approve or skip each one" selected={perp || !auto} onPress={() => setAuto(false)} last={perp} />
            {perp ? (
              <Text variant="meta" style={{ paddingTop: space.s4 }}>
                Perps are signed in your own wallet
              </Text>
            ) : (
              <ChoiceRow title="Run in my limits" sub="Inside the permission you granted" selected={auto} onPress={() => setAuto(true)} last />
            )}
          </View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s16 }}>
        <Button
          label="Review"
          disabled={!s || overCap || !(amount >= 1)}
          onPress={() =>
            router.push({
              pathname: '/market/review',
              params: planToParams({ id: plan.id, agentId: plan.agentId ?? null, amount, perTrade, stopPct: stop, auto: !perp && auto, maxLev: perp ? maxLev : null }),
            })
          }
          testID="limits-continue"
        />
      </View>
    </Screen>
  );
}
