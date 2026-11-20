/**
 * Sell a strategy (2026-11-20, v10): five steps, one at a time — Describe, Backtest on real candles, Sealed or open,
 * Price, Listed. Back goes to the step before. `?id=` starts from one of your drafts at the backtest step.
 *
 * Nothing is claimed that did not happen: composing needs the executor's language model and says "Setup required" by
 * name without it; the backtest is the executor's replay of real closed bars; the price step shows what subscribers pay,
 * XORR's marketplace fee taken from it, and what you keep, from the share the server states.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useSignedOut } from '@/auth/useSignedOut';
import { ApiError, apiReason } from '@/data/apiError';
import { Icon } from '@/design/Icon';
import {
  AreaChart,
  Button,
  ChipTabs,
  NoticeCard,
  Placeholder,
  Press,
  Screen,
  SignInPrompt,
  Text,
  colors,
  divider,
  money,
  radius,
  size,
  space,
  vsStart,
} from '@/ui';
import { PopIn } from '@/ui/PopIn';
import { strategyMarket, type BacktestResult, type Rules, type StrategyPrice, type StrategyView } from '@/strategyMarket/api';
import { VERDICT_LABEL, plainPct, priceLabel, priceSplit, ratio, returnPct, shortHash, typedPositive } from '@/strategyMarket/format';
import { AmountField, textInputStyle } from '@/strategyMarket/Field';
import { RuleChips } from '@/strategyMarket/parts';
import { ChoiceRow, Heading, KV, StepHeader, Tile, Tiles } from '@/strategyMarket/flow';

type Step = 1 | 2 | 3 | 4 | 5;
type Failure = { message: string; setup?: string };
type Draft = { strategy: StrategyView; rules: Rules; title: string; summary: string; model?: string };

const TITLES: Record<Step, string> = { 1: 'Describe', 2: 'Backtest', 3: 'Sealed or open', 4: 'Price', 5: 'Listed' };

const STARTERS = [
  'Buy NVDAx on the daily chart when the close breaks its 20-day high, with 25% of the budget; stop at 6%, take profit at 15%.',
  'Short SOL perps at 2x when the 10-day EMA crosses below the 30-day EMA, with 30% of the budget; stop at 8%.',
  'Buy SOL when the daily RSI(14) drops below 30, with 20% of the budget; take profit at 8% or exit after 10 bars.',
] as const;

const LISTED_ART = require('../../assets/art/scenes/strategy-market.png');

function failureOf(e: unknown, fallback: string): Failure {
  const body = e instanceof ApiError ? (e.body as { error?: string; detail?: string } | undefined) : undefined;
  if (body?.error === 'no_key') return { message: body.detail ?? fallback, setup: 'ANTHROPIC_API_KEY' };
  return { message: apiReason(e) ?? body?.detail ?? (e instanceof Error ? e.message : fallback) };
}

export default function SellStrategy() {
  const { id: draftId } = useLocalSearchParams<{ id?: string }>();
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [step, setStep] = useState<Step>(1);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [draft, setDraft] = useState<Draft>();
  const [tested, setTested] = useState<BacktestResult>();
  const [sealed, setSealed] = useState(true);
  const [priceKind, setPriceKind] = useState<StrategyPrice['kind']>('monthly');
  const [priceText, setPriceText] = useState('');
  const [listed, setListed] = useState<StrategyView>();
  const loadedDraft = useRef(false);

  // Starting from a draft you made: its rules come back to you (the author), so it opens at the backtest step.
  useEffect(() => {
    if (!draftId || loadedDraft.current) return;
    loadedDraft.current = true;
    setBusy(true);
    strategyMarket
      .get(draftId)
      .then((s) => {
        if (!s.rules || !s.author.isYou) throw new Error('Only your own drafts can be listed from here.');
        if (s.status === 'listed') throw new Error('It is already listed.');
        setDraft({ strategy: s, rules: s.rules, title: s.title, summary: s.summary ?? '' });
        setStep(2);
      })
      .catch((e: unknown) => setFailure(failureOf(e, 'That draft did not load.')))
      .finally(() => setBusy(false));
  }, [draftId]);

  if (signedOut) {
    return (
      <Screen>
        <StepHeader step={1} total={5} title="Sell a strategy" onBack={goBack} />
        <SignInPrompt text="Sign in to make and sell a strategy." />
      </Screen>
    );
  }

  const back = () => (step > 1 && step < 5 ? setStep((step - 1) as Step) : goBack());
  const marketFeePct = tested?.strategy.marketFeePct ?? draft?.strategy.marketFeePct;

  async function compose() {
    const prompt = text.trim();
    if (prompt.length < 8 || busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const c = await strategyMarket.compose(prompt);
      setDraft({ strategy: c.strategy, rules: c.rules, title: c.title, summary: c.summary, model: c.model });
      setTested(undefined);
      setText('');
      setStep(2);
    } catch (e) {
      setFailure(failureOf(e, 'The executor could not compose that.'));
    } finally {
      setBusy(false);
    }
  }

  async function backtest() {
    if (!draft) return;
    setBusy(true);
    setFailure(undefined);
    try {
      setTested(await strategyMarket.backtest(draft.strategy.id));
    } catch (e) {
      setFailure(failureOf(e, 'The backtest did not finish.'));
    } finally {
      setBusy(false);
    }
  }

  const priceValue = typedPositive(priceText);
  const price: StrategyPrice | undefined =
    priceKind === 'monthly'
      ? priceText.trim() === '0'
        ? { kind: 'monthly', usdc: 0 }
        : priceValue !== undefined && priceValue <= 10_000
          ? { kind: 'monthly', usdc: priceValue }
          : undefined
      : priceValue !== undefined && priceValue <= 50
        ? { kind: 'performance', pctOfProfit: priceValue }
        : undefined;
  const split = priceSplit(price, marketFeePct);

  async function list() {
    if (!draft || !price) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const res = await strategyMarket.publish(draft.strategy.id, { price, sealed });
      setListed(res.strategy);
      setStep(5);
    } catch (e) {
      setFailure(failureOf(e, 'It was not listed.'));
    } finally {
      setBusy(false);
    }
  }

  const go = (s: Step) => {
    setFailure(undefined);
    setStep(s);
  };

  const failureLine = failure ? (
    failure.setup ? (
      <NoticeCard tone="setup" title="Composing is not set up" body="The executor has no language model key." detail={`Setup required: ${failure.setup}`} />
    ) : (
      <Text variant="meta" color={colors.warn} numberOfLines={4}>
        {failure.message}
      </Text>
    )
  ) : null;

  const luck = tested?.luck;
  const m = tested?.backtest.metrics;

  return (
    <Screen gutter="none">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.gutter }}>
          <StepHeader step={step} total={5} title={TITLES[step]} onBack={back} />
        </View>
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s14, paddingBottom: space.s20, gap: space.s14 }}
        >
          {step === 1 ? (
            <>
              <Heading title="Start from one" />
              <View>
                {STARTERS.map((t, i) => (
                  <Press
                    key={t}
                    accessibilityRole="button"
                    accessibilityLabel={`Use this example: ${t}`}
                    onPress={() => setText(t)}
                    style={[{ paddingVertical: space.s12, flexDirection: 'row', gap: space.s10, alignItems: 'center' }, i === STARTERS.length - 1 ? null : divider]}
                  >
                    <Text variant="body" style={{ flex: 1 }}>
                      {t}
                    </Text>
                    <Icon name="plus" size={16} color={colors.ink55} />
                  </Press>
                ))}
              </View>
              {busy ? <Text variant="meta">Turning it into rules…</Text> : null}
              {failureLine}
            </>
          ) : null}

          {step === 2 ? (
            !draft ? (
              busy ? <Placeholder height={200} /> : failureLine
            ) : (
              <>
                <Text variant="title" numberOfLines={2}>
                  {draft.title}
                </Text>
                <RuleChips rules={draft.rules} />
                {draft.model ? <Text variant="meta">{`Composed by ${draft.model} · a draft only you see`}</Text> : null}
                {tested && m && luck ? (
                  <>
                    <Heading title="On real candles" />
                    {tested.backtest.equity.length > 1 ? (
                      <AreaChart
                        data={tested.backtest.equity.map(([, v]) => v)}
                        height={150}
                        formatValue={vsStart(tested.backtest.equity[0]?.[1])}
                        color={m.totalReturnPct >= 0 ? colors.up : colors.down}
                        figure="market"
                        endDot
                        drawIn
                        accessibilityLabel="Backtest equity"
                      />
                    ) : null}
                    <Tiles>
                      <Tile label="Return" value={returnPct(m.totalReturnPct)} tone={m.totalReturnPct} />
                      <Tile label="Drawdown" value={plainPct(m.maxDrawdownPct)} />
                      <Tile label="Win rate" value={plainPct(m.winRatePct, 0)} />
                      <Tile label="Trades" value={String(m.trades)} />
                    </Tiles>
                    <View>
                      <KV label="Luck verdict" value={VERDICT_LABEL[luck.verdict]} strong />
                      <KV label="Skill score" value={ratio(luck.deflatedSharpe)} />
                      <KV label="Versions tried" value={String(luck.variantsTried)} />
                      <KV label="Unseen last 30%" value={returnPct(tested.backtest.walkForward.outOfSample.totalReturnPct)} tone={tested.backtest.walkForward.outOfSample.totalReturnPct} last />
                    </View>
                    <Text variant="meta" numberOfLines={3}>
                      {`${tested.backtest.range.bars} real ${tested.backtest.timeframe} bars · ${tested.backtest.source}`}
                    </Text>
                  </>
                ) : null}
                {busy && draft ? <Text variant="meta">Replaying real closed bars with fees, slippage and funding…</Text> : null}
                {failureLine}
              </>
            )
          ) : null}

          {step === 3 && draft ? (
            <>
              <View>
                <ChoiceRow title="Sealed" sub="Buyers see every trade, never the rules" selected={sealed} onPress={() => setSealed(true)} testID="sell-sealed" />
                <ChoiceRow title="Open" sub="Anyone can read and fork the rules" selected={!sealed} onPress={() => setSealed(false)} last testID="sell-open" />
              </View>
              <Text variant="meta">{sealed ? 'A salted hash of the rules goes on the record when it lists' : 'The rules show on the listing'}</Text>
              {luck?.verdict === 'likely luck' ? (
                <Text variant="meta" color={colors.warn}>
                  Its backtest reads as likely luck, and buyers see that verdict
                </Text>
              ) : null}
            </>
          ) : null}

          {step === 4 && draft ? (
            <>
              <ChipTabs
                options={[
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'performance', label: 'Share of profit' },
                ]}
                value={priceKind}
                onChange={(k) => {
                  setPriceKind(k);
                  setPriceText('');
                }}
              />
              <AmountField
                label={priceKind === 'monthly' ? 'Price a month' : 'Share of new profit'}
                unit={priceKind === 'monthly' ? 'USDC · 0 is free' : '% · up to 50'}
                value={priceText}
                onChange={setPriceText}
                placeholder={priceKind === 'monthly' ? '10' : '20'}
              />
              {split?.kind === 'monthly' ? (
                <View>
                  <KV label="Subscribers pay" value={`${money(split.pays)} a month`} />
                  <KV label={`XORR fee · ${split.marketFeePct}%`} value={money(split.marketFee)} />
                  <KV label="You keep" value={`${money(split.creatorGets)} a month`} strong last />
                </View>
              ) : split?.kind === 'performance' ? (
                <View>
                  <KV label="Subscribers pay" value={`${split.paysPct}% of profit`} />
                  <KV label={`XORR fee · ${split.marketFeePct}%`} value={`${split.marketFeePctOfProfit}% of profit`} />
                  <KV label="You keep" value={`${split.creatorGetsPct}% of profit`} strong last />
                </View>
              ) : price && marketFeePct === undefined ? (
                <Text variant="meta">The server did not state the marketplace fee</Text>
              ) : null}
              {failureLine}
            </>
          ) : null}

          {step === 5 && listed ? (
            <>
              <View style={{ alignItems: 'center', gap: space.s6 }}>
                <PopIn>
                  <Image source={LISTED_ART} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 132, height: 132 }} resizeMode="contain" />
                </PopIn>
                <Text variant="title" align="center" numberOfLines={2}>
                  {listed.title}
                </Text>
              </View>
              <View>
                <KV label="Status" value="Listed" strong />
                <KV label="Rules" value={listed.sealed ? 'Sealed' : 'Open'} />
                <KV label="Price" value={priceLabel(listed.price)} />
                {split?.kind === 'monthly' ? <KV label="You keep" value={`${money(split.creatorGets)} a month`} /> : null}
                {split?.kind === 'performance' ? <KV label="You keep" value={`${split.creatorGetsPct}% of profit`} /> : null}
                <KV label="Rules commitment" value={shortHash(listed.commitment, 8, 6)} />
                <KV label="Live record" value="Starts at the next closed bar" last />
              </View>
            </>
          ) : null}
        </ScrollView>

        {step === 1 ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s10, paddingHorizontal: space.gutter, paddingVertical: space.s10, borderTopWidth: 1, borderTopColor: colors.hairline }}>
            <TextInput
              accessibilityLabel="Describe your strategy"
              value={text}
              onChangeText={setText}
              placeholder="What it trades, when, how big, how it exits"
              placeholderTextColor={colors.ink38}
              multiline
              maxLength={2000}
              style={[textInputStyle, { flex: 1, maxHeight: 120, paddingTop: space.s12, paddingBottom: space.s12 }]}
            />
            <Press
              accessibilityRole="button"
              accessibilityLabel="Compose these rules"
              accessibilityState={{ disabled: text.trim().length < 8 || busy }}
              disabled={text.trim().length < 8 || busy}
              onPress={compose}
              testID="sell-compose"
              style={{
                width: size.hit + 4,
                height: size.hit + 4,
                borderRadius: radius.full,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: text.trim().length >= 8 ? colors.accent : colors.control,
              }}
            >
              <Icon name="send" size={18} color={text.trim().length >= 8 ? colors.accentInk : colors.ink38} />
            </Press>
          </View>
        ) : (
          <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s16, gap: space.s10 }}>
            {step === 2 ? (
              tested ? (
                <Button label="Continue" onPress={() => go(3)} testID="sell-next" />
              ) : (
                <Button label={failure ? 'Backtest again' : 'Backtest on real candles'} onPress={backtest} loading={busy} disabled={!draft} testID="sell-backtest" />
              )
            ) : step === 3 ? (
              <Button label="Continue" onPress={() => go(4)} testID="sell-next" />
            ) : step === 4 ? (
              <Button label={price ? `List it · ${priceLabel(price)}` : 'Set a price'} disabled={!price} loading={busy} onPress={list} testID="sell-list" />
            ) : listed ? (
              <>
                <Button label="Open the listing" onPress={() => router.replace({ pathname: '/market/[id]', params: { id: listed.id } })} />
                <Button label="My strategies" variant="secondary" onPress={() => router.replace('/market/me')} />
              </>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}
