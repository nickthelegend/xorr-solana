/**
 * Copy a strategy, step 1 of 4 (2026-11-20): who copies it — you, approving each signal, or one of your hired agents —
 * and how much it trades with. Then Limits, Review and the receipt. Nothing is subscribed until Review is held.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { agentGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { useLogos } from '@/data/useLogos';
import { AgentOrb, Button, InlineError, Keypad, Placeholder, Screen, SplitFigure, Text, colors, space } from '@/ui';
import { strategyMarket } from '@/strategyMarket/api';
import { instrumentSymbol, priceShort } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { ChoiceRow, Heading, StepHeader } from '@/strategyMarket/flow';
import { planFromParams, planToParams, typeAmount } from '@/strategyMarket/copyPlan';

export default function CopyStrategy() {
  const params = useLocalSearchParams();
  const start = planFromParams(params);
  const goBack = useGoBack();
  const router = useRouter();
  const listing = useAsync(() => strategyMarket.get(start.id), [start.id]);
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const hired = (agents.data ?? []).filter((a) => a.hired);
  const [agentId, setAgentId] = useState<string | null>(start.agentId ?? null);
  const [typed, setTyped] = useState(start.amount ? String(start.amount) : '');
  const amount = Number(typed || '0');
  const s = listing.data;
  const logos = useLogos(s ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : []);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <StepHeader step={1} total={4} title="Copy" onBack={goBack} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s12 }}
      >
        {s ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingBottom: space.s4 }}>
            <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={28} />
            <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
              {s.title}
            </Text>
            <Text variant="meta">{priceShort(s.price)}</Text>
          </View>
        ) : listing.error ? (
          <InlineError error={listing.error} onRetry={listing.reload} label="The strategy" />
        ) : (
          <Placeholder height={28} />
        )}

        <Heading title="Who copies it" />
        <ChoiceRow
          testID="copy-who-you"
          mark={
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="users" size={22} color={colors.ink} />
            </View>
          }
          title="You"
          sub="Each signal asks you first"
          selected={agentId === null}
          onPress={() => setAgentId(null)}
          last={hired.length === 0 && !agents.loading}
        />
        {agents.loading && !agents.data ? <Placeholder height={64} /> : null}
        {hired.map((a, i) => (
          <ChoiceRow
            key={a.id}
            testID={`copy-who-${a.id}`}
            mark={<AgentOrb gradient={agentGradient(a.name)} identity={a.name} size={52} face />}
            title={a.name}
            sub="Copies inside its own limits"
            selected={agentId === a.id}
            onPress={() => setAgentId(a.id)}
            last={i === hired.length - 1}
          />
        ))}
        {agents.error && !agents.data ? <Text variant="meta">{'Your agents didn’t load'}</Text> : null}

        <View style={{ alignItems: 'center', paddingTop: space.s20, gap: space.s4 }}>
          <Text variant="meta">It trades with</Text>
          <SplitFigure variant="amount">{`$${typed || '0'}`}</SplitFigure>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s16, gap: space.s8 }}>
        <Keypad rowHeight={50} onPress={(k) => setTyped((t) => typeAmount(t, k))} testID="copy-keypad" />
        <Button
          label={amount >= 1 ? 'Continue' : 'Type an amount'}
          disabled={!(amount >= 1) || !s}
          onPress={() => router.push({ pathname: '/market/limits', params: planToParams({ id: start.id, agentId, amount }) })}
          testID="copy-continue"
        />
      </View>
    </Screen>
  );
}
