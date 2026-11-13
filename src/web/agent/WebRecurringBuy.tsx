/**
 * A recurring buy on the desktop (2026-11-13): a dialog over the page it was asked from, the Agent page's "Add a
 * strategy" among them.
 *
 * The phone sheet's form (`useRecurringBuy`): what it can buy here, the amount held to the ticket's rules, the cadence,
 * and the next three runs, so the schedule can be checked before it is agreed to. An amount refused is said beside the
 * button, and the executor's own refusal (the daily cap, no permission yet) under it, never off screen.
 */
import React from 'react';
import { View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import { CADENCES, phrase, useRecurringBuy } from '@/strategies/useRecurringBuy';
import { useStore } from '@/state/store';
import { maskFigure, maskMode } from '@/ui/mask';
import { FailureNote, colors, money, signIn } from '@/ui';
import { Btn, Hoverable, SkeletonRows, TabStrip, WEmpty, WError, WText } from '../kit';
import { WDialog, WField, WInput } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebRecurringBuy() {
  const close = useGoBack('/agent-home');
  const f = useRecurringBuy(close);
  // The sentence on the button is the person's money, and hides while balances are hidden, as the phone's does.
  const hidden = useStore((s) => s.balancesHidden);

  if (f.signedOut)
    return (
      <WDialog title="Recurring buy">
        <WEmpty
          icon="strategies"
          title="Sign in to start a recurring buy"
          body="It buys the same amount on a schedule, inside your daily cap."
          action={{ label: 'Sign in', onPress: signIn }}
        />
      </WDialog>
    );

  return (
    <WDialog
      title="Recurring buy"
      sub="The same amount, on a schedule, inside your daily cap. Pause it any time."
      width={540}
      testID="web-recurring-buy"
      footer={
        <>
          {/* The amount's own refusal first: it is about the field now; the executor's answer is about the last send. */}
          {f.bad.state === 'refused' ? (
            <WText role="small" color={colors.down} accessibilityRole="alert">
              {f.bad.reason}
            </WText>
          ) : f.error !== undefined ? (
            <FailureNote error={f.error} />
          ) : null}
          <Btn
            variant="primary"
            size="lg"
            label={f.symbol ? maskFigure(`Buy ${f.sentence}`, maskMode(hidden, 'own')) : 'Choose what to buy'}
            disabled={f.bad.state !== 'ok' || !f.symbol}
            loading={f.busy}
            onPress={() => void f.create()}
            testID="web-recurring-buy-go"
          />
        </>
      }
    >
      <WField label="Buy">
        {f.tradable.error ? (
          <WError compact error={f.tradable.error} onRetry={f.tradable.reload} />
        ) : f.options.length === 0 ? (
          f.tradable.loading ? (
            <SkeletonRows count={1} height={28} />
          ) : (
            <WText role="small" color={colors.ink55}>
              Nothing this network can settle is offered for a recurring buy yet.
            </WText>
          )
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x2 }} accessibilityRole="radiogroup">
            {f.options.map((o) => {
              const on = o.value === f.symbol;
              return (
                <Hoverable
                  key={o.value}
                  accessibilityRole="radio"
                  accessibilityLabel={o.label}
                  accessibilityState={{ checked: on }}
                  onPress={() => f.setSymbol(o.value)}
                  hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                  style={{
                    height: 28,
                    paddingHorizontal: wspace.x3,
                    borderRadius: wradius.full,
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: on ? colors.ink70 : wcolor.borderStrong,
                    backgroundColor: on ? colors.control : 'transparent',
                  }}
                >
                  <WText role="smallStrong" color={on ? colors.ink : colors.ink65}>
                    {o.label}
                  </WText>
                </Hoverable>
              );
            })}
          </View>
        )}
      </WField>

      <WField label="Each time" hint={f.symbol ? `of ${f.symbol}, ${phrase(f.cadence)}` : undefined}>
        <WInput
          large
          value={f.amount}
          onChangeText={(v) => f.setAmount(v.replace(/[^0-9.]/g, ''))}
          placeholder="0"
          inputMode="decimal"
          keyboardType="decimal-pad"
          accessibilityLabel="Amount in dollars each time"
        />
      </WField>

      <WField label="How often">
        <TabStrip label="How often" tabs={CADENCES} value={f.cadence} onChange={f.setCadence} />
      </WField>

      {/* The whole point of tier 1: you can check the schedule before you agree to it. */}
      <WField label="Next three runs">
        <View
          style={{
            borderRadius: wradius.control,
            borderWidth: 1,
            borderColor: wcolor.border,
            backgroundColor: colors.surfaceAlt,
            padding: wspace.x3,
            gap: wspace.x2,
          }}
        >
          {/* A schedule of nothing is not a schedule: three dated $0 rows would promise buys that never happen. */}
          {f.bad.state !== 'ok' ? (
            <WText role="small" color={colors.ink55}>
              Enter an amount to see the schedule.
            </WText>
          ) : (
            f.runs.map((d) => (
              <View key={d.toISOString()} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <WText role="body">
                  {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </WText>
                <WText role="num" color={colors.ink70} figure="own">
                  {money(f.usd, { decimals: 0 })}
                </WText>
              </View>
            ))
          )}
        </View>
      </WField>
    </WDialog>
  );
}
