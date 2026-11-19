/**
 * Subscribe to a listing (2026-11-18): the price, a budget, the limits every signal is checked against, and whether a
 * signal asks first or runs on its own inside the wallet's existing permission. Confirmed by holding, because it
 * commits a fee and lets signals spend.
 *
 * Perps are signed in the subscriber's own wallet, so a perp listing always asks first; the switch says so instead of
 * offering what the executor would not do.
 */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { apiReason } from '@/data/apiError';
import {
  Button,
  HoldButton,
  Pill,
  Segmented,
  Sheet,
  Text,
  colors,
  space,
} from '@/ui';
import { money } from '@/format';
import { strategyMarket, type Limits, type StrategyView, type Subscription } from './api';
import { priceLabel, typedPositive } from './format';
import { AmountField } from './Field';
import { Fact } from './parts';
import { PopIn } from '@/ui/PopIn';

/** Subscribed: the copy-trade scene (2026-11-19 ChatGPT art), settling in once as the answer to the tap. */
const SUBSCRIBED_ART = require('../../assets/art/scenes/copy-trade.png');
const SUBSCRIBED_ART_SIZE = 112;

type Mode = 'ask' | 'auto';
const LEVERAGE_CAPS = [1, 2, 3, 5, 10] as const;

export function SubscribeSheet({
  strategy,
  leverage,
  onClose,
  onSubscribed,
}: {
  strategy: StrategyView;
  /** The listing's leverage: in its rules for the author, in its public `listed` signal for everyone else. */
  leverage?: number;
  onClose: () => void;
  onSubscribed: (s: Subscription) => void;
}) {
  const perp = strategy.instrument.kind === 'perp';
  const [budget, setBudget] = useState('');
  const [perTrade, setPerTrade] = useState('');
  const [lossStop, setLossStop] = useState('');
  const [maxLev, setMaxLev] = useState<number | undefined>(undefined);
  const [mode, setMode] = useState<Mode>('ask');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<Subscription>();

  const budgetUsdc = typedPositive(budget);
  const limits: Limits = {
    ...(typedPositive(perTrade) ? { maxUsdcPerTrade: typedPositive(perTrade) } : {}),
    ...(typedPositive(lossStop) ? { dailyLossStopUsdc: typedPositive(lossStop) } : {}),
    ...(perp && maxLev ? { maxLeverage: maxLev } : {}),
  };
  const autoExecute = !perp && mode === 'auto';

  async function commit() {
    if (!budgetUsdc) return;
    setError(undefined);
    try {
      const res = await strategyMarket.subscribe(strategy.id, { budgetUsdc, limits, autoExecute });
      setDone(res.subscription);
      onSubscribed(res.subscription);
    } catch (e) {
      setError(apiReason(e) ?? (e instanceof Error ? e.message : 'The executor did not take this subscription.'));
    }
  }

  if (done) {
    return (
      <Sheet title="Subscribed" subtitle={strategy.title} onClose={onClose} footer={<Button label="Done" onPress={onClose} />}>
        <View style={{ gap: space.s12 }}>
          <PopIn style={{ alignSelf: 'center' }}>
            <Image
              source={SUBSCRIBED_ART}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ width: SUBSCRIBED_ART_SIZE, height: SUBSCRIBED_ART_SIZE }}
              resizeMode="contain"
            />
          </PopIn>
          <Text variant="body">
            {done.autoExecute
              ? 'Spot signals run inside your permission and limits. Anything they refuse comes to you to approve.'
              : 'Every signal comes to you in chat. Nothing is placed until you approve it.'}
          </Text>
          <View>
            <Fact label="Budget" value={money(done.budgetUsdc)} />
            <Fact label="Price" value={priceLabel(done.price)} last />
          </View>
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet
      title="Subscribe"
      subtitle={strategy.title}
      onClose={onClose}
      footer={
        <View style={{ gap: space.s10 }}>
          {error ? (
            <Text variant="secondarySm" color={colors.warn} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <HoldButton
            label={budgetUsdc ? `Hold to follow with ${money(budgetUsdc)}` : 'Set a budget first'}
            onCommit={commit}
            disabled={!budgetUsdc}
            tone="accent"
            ramp
            accessibilityHint="Subscribes to this strategy with the budget and limits above"
          />
        </View>
      }
    >
      <View style={{ gap: space.s18 }}>
        <View>
          <Fact label="Price" value={priceLabel(strategy.price)} />
          <Fact
            label="Trades"
            value={`${strategy.instrument.label} · ${strategy.side}${leverage && leverage > 1 ? ` ${leverage}x` : ''}`}
            last
          />
        </View>
        <AmountField
          label="Budget"
          value={budget}
          onChange={setBudget}
          placeholder="500"
          caption="Each signal is sized from this: the strategy's share of the budget, capped per trade."
        />
        <AmountField label="Max per trade" value={perTrade} onChange={setPerTrade} placeholder="No cap" />
        <AmountField
          label="Daily loss stop"
          value={lossStop}
          onChange={setLossStop}
          placeholder="None"
          caption="After losing this much in a day, further signals that day are refused."
        />
        {perp ? (
          <View style={{ gap: space.s8 }}>
            <Text variant="secondary" color={colors.ink55}>
              Max leverage
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
              <Pill label="Any" selected={maxLev === undefined} onPress={() => setMaxLev(undefined)} />
              {LEVERAGE_CAPS.map((l) => (
                <Pill key={l} label={`${l}x`} selected={maxLev === l} onPress={() => setMaxLev(l)} />
              ))}
            </View>
            {maxLev && leverage && leverage > maxLev ? (
              <Text variant="footnote" color={colors.warn}>
                It trades at {leverage}x, over this cap, so the executor will refuse the subscription.
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            When a signal arrives
          </Text>
          <Segmented<Mode>
            options={[
              { value: 'ask', label: 'Ask me first' },
              { value: 'auto', label: 'Run in my limits' },
            ]}
            value={perp ? 'ask' : mode}
            onChange={(m) => (perp ? undefined : setMode(m))}
          />
          <Text variant="footnote" color={colors.ink45}>
            {perp
              ? 'Perps are signed in your own wallet, so every perp signal asks first.'
              : mode === 'auto'
                ? 'Runs only inside the permission and daily cap you already granted. Anything they refuse is proposed instead.'
                : 'Each signal is a proposal you approve or skip. It expires if you do not answer.'}
          </Text>
        </View>
      </View>
    </Sheet>
  );
}
