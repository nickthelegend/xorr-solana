/**
 * Screen 7 — Goals & risk. screens.md Group A.
 *
 * Back circle + 4pt progress track + step counter. Title 26/700 two lines. Subtitle.
 * Wrapping chip row (gap 9, chips 40 tall, radius 22). A drawdown question with a 3-up
 * segmented (42pt thumbs). Summary line above Continue.
 *
 * The drawdown answer becomes the agents' risk profile once the permission is granted (`delegate.tsx`, 2026-09-19);
 * the goals themselves are kept on the device and read nowhere else yet, so the screen claims nothing about them.
 */
import React from 'react';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { ScrollView, View } from 'react-native';
import { Icon, type IconName } from '@/design/Icon';
import {
  Button,
  Panel,
  PanelIcon,
  Press,
  Progress,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { onboarding } from '@/data/fixtures/onboarding';
import { useStore } from '@/state/store';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

const RISK_OPTIONS = onboarding.riskLevels.map((label, value) => ({ value, label }));

export default function Goals() {
  const router = useRouter();
  const goBack = useGoBack();
  const goals = useStore((s) => s.goals);
  const toggleGoal = useStore((s) => s.toggleGoal);
  const riskQ = useStore((s) => s.riskQ);
  const setRiskQ = useStore((s) => s.setRiskQ);
  const risk = onboarding.riskLevels[riskQ] ?? 'Balanced';

  return (
    <Screen>
      <Progress step={1} total={3} onBack={() => goBack()} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s20, gap: space.s14 }}>
        <Rise index={0} style={{ marginTop: space.s20, gap: space.s6 }}>
          <Text variant="onboardingTitle">What should your agent aim for?</Text>
          <Text variant="body" color={colors.ink55}>
            Pick any. You can change this later.
          </Text>
        </Rise>

        {/* Sanctum's choice list (2026-11-19): one grey card of rows, each with its mark and a check that fills when picked. */}
        <Rise index={1}>
          <Panel padding={space.s8} style={{ paddingHorizontal: space.s14 }}>
            {onboarding.goals.map((g, i) => (
              <ListRise key={g} index={i} from={1}>
                <ChoiceRow icon={GOAL_ICON[g] ?? 'target'} label={g} on={goals.includes(g)} onPress={() => toggleGoal(g)} />
              </ListRise>
            ))}
          </Panel>
        </Rise>

        <Rise index={2}>
          <Text variant="section" style={{ marginTop: space.s8 }}>
            Biggest drop you can stomach?
          </Text>
        </Rise>
        {/*
          No caption under the drawdown pick: these answers are kept on this phone and no proposal, strategy or limit
          reads them. The limits that do bind are set two screens on, and signed.
        */}
        <Rise index={3}>
          <Panel padding={space.s8} style={{ paddingHorizontal: space.s14 }}>
            {RISK_OPTIONS.map((o, i) => (
              <ListRise key={o.value} index={i} from={3}>
                <ChoiceRow icon={RISK_ICON[o.value] ?? 'pulse'} label={o.label} on={riskQ === o.value} onPress={() => setRiskQ(o.value)} radio />
              </ListRise>
            ))}
          </Panel>
        </Rise>
      </ScrollView>

      <Text variant="footnote" color={colors.ink55} align="center" style={{ marginBottom: space.s10 }}>
        {goals.length} selected · {risk}
      </Text>
      <Button label="Continue" disabled={goals.length === 0} onPress={() => router.push('/wallet')} />
    </Screen>
  );
}

const GOAL_ICON: Record<string, IconName> = {
  'Grow long term': 'pie',
  'Trade actively': 'candles',
  'Earn yield': 'deposit',
  'Hedge my job': 'shield',
  'Learn first': 'document',
};
const RISK_ICON: Record<number, IconName> = { 0: 'shield', 1: 'pulse', 2: 'sparkle' };

function ChoiceRow({ icon, label, on, onPress, radio }: { icon: IconName; label: string; on: boolean; onPress: () => void; radio?: boolean }) {
  return (
    <Press
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={radio ? { selected: on } : { checked: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
    >
      <PanelIcon name={icon} size={36} tone={on ? 'accent' : 'ink'} />
      <Text variant="rowTitle" style={{ flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: radio ? 12 : 8,
          backgroundColor: on ? colors.accent : colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <Icon name="check" size={14} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
    </Press>
  );
}
