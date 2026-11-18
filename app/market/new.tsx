/**
 * Make a strategy (2026-11-18), as a conversation: describe it in a sentence, read back the rules the executor composed
 * (as chips, with its one-line summary), backtest them on real candles, then choose sealed or open, set a price and
 * list it. Each step says where it is (waiting, working, done or failed) and nothing is claimed that did not happen.
 *
 * A "likely luck" verdict is said plainly before listing, and listing is still allowed: the score travels with the
 * listing, so a buyer reads it too.
 */
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useSignedOut } from '@/auth/useSignedOut';
import { ApiError, apiReason } from '@/data/apiError';
import { Icon } from '@/design/Icon';
import {
  Panel,
  AreaChart,
  Button,
  HeaderBar,
  NoticeCard,
  Press,
  Screen,
  Segmented,
  SignInPrompt,
  Text,
  colors,
  divider,
  radius,
  size,
  space,
  vsStart,
} from '@/ui';
import {
  strategyMarket,
  type BacktestResult,
  type ComposeResult,
  type StrategyPrice,
  type StrategyView,
} from '@/strategyMarket/api';
import { priceLabel, typedPositive } from '@/strategyMarket/format';
import { AmountField, textInputStyle } from '@/strategyMarket/Field';
import { LuckPanel, MetricFacts, RuleChips } from '@/strategyMarket/parts';

type StepState = 'waiting' | 'working' | 'done' | 'failed';
type Failure = { message: string; setup?: string };

/** Ways to start, filled into the box rather than sent: the person still reads and sends them. */
const STARTERS = [
  'Buy NVDAx on the daily chart when the close breaks its 20-day high, with 25% of the budget; stop at 6%, take profit at 15%.',
  'Short SOL perps at 2x when the 10-day EMA crosses below the 30-day EMA, with 30% of the budget; stop at 8%.',
  'Buy SOL when the daily RSI(14) drops below 30, with 20% of the budget; take profit at 8% or exit after 10 bars.',
] as const;

const STATE_WORD: Record<StepState, string> = { waiting: 'Waiting', working: 'Working', done: 'Done', failed: 'Failed' };

function failureOf(e: unknown, fallback: string): Failure {
  const body = e instanceof ApiError ? (e.body as { error?: string; detail?: string } | undefined) : undefined;
  if (body?.error === 'no_key') return { message: body.detail ?? fallback, setup: 'ANTHROPIC_API_KEY' };
  return { message: apiReason(e) ?? body?.detail ?? (e instanceof Error ? e.message : fallback) };
}

export default function NewStrategy() {
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [draft, setDraft] = useState('');
  const [asked, setAsked] = useState<string>();
  const [composeState, setComposeState] = useState<StepState>('waiting');
  const [composed, setComposed] = useState<ComposeResult>();
  const [composeError, setComposeError] = useState<Failure>();
  const [testState, setTestState] = useState<StepState>('waiting');
  const [tested, setTested] = useState<BacktestResult>();
  const [testError, setTestError] = useState<Failure>();
  const [listState, setListState] = useState<StepState>('waiting');
  const [listed, setListed] = useState<StrategyView>();
  const [listError, setListError] = useState<Failure>();
  const [sealed, setSealed] = useState<'sealed' | 'open'>('sealed');
  const [priceKind, setPriceKind] = useState<StrategyPrice['kind']>('monthly');
  const [priceText, setPriceText] = useState('');
  const thread = useRef<ScrollView>(null);

  if (signedOut) {
    return (
      <Screen>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">New strategy</Text>} />
        <SignInPrompt text="Sign in to make and list a strategy." />
      </Screen>
    );
  }

  async function compose() {
    const prompt = draft.trim();
    if (prompt.length < 8 || composeState === 'working') return;
    setAsked(prompt);
    setDraft('');
    setComposeState('working');
    setComposeError(undefined);
    setComposed(undefined);
    setTested(undefined);
    setTestState('waiting');
    setTestError(undefined);
    setListState('waiting');
    setListError(undefined);
    setListed(undefined);
    try {
      setComposed(await strategyMarket.compose(prompt));
      setComposeState('done');
    } catch (e) {
      setComposeError(failureOf(e, 'The executor could not compose that.'));
      setComposeState('failed');
    }
  }

  async function backtest() {
    if (!composed) return;
    setTestState('working');
    setTestError(undefined);
    try {
      setTested(await strategyMarket.backtest(composed.strategy.id));
      setTestState('done');
    } catch (e) {
      setTestError(failureOf(e, 'The backtest did not finish.'));
      setTestState('failed');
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

  async function list() {
    if (!composed || !price) return;
    setListState('working');
    setListError(undefined);
    try {
      const res = await strategyMarket.publish(composed.strategy.id, { price, sealed: sealed === 'sealed' });
      setListed(res.strategy);
      setListState('done');
    } catch (e) {
      setListError(failureOf(e, 'It was not listed.'));
      setListState('failed');
    }
  }

  const luck = tested?.luck;
  const steps: { label: string; state: StepState }[] = [
    { label: 'Describe', state: composeState },
    { label: 'Backtest', state: testState },
    { label: 'List', state: listState },
  ];

  return (
    <Screen gutter="none">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.gutter, gap: space.s14 }}>
          <HeaderBar onBack={goBack} title={<Text variant="screenTitle">New strategy</Text>} />
          <View style={{ flexDirection: 'row', gap: space.s6 }}>
            {steps.map((s) => (
              <View key={s.label} style={{ flex: 1, gap: space.s6 }}>
                <View
                  style={{
                    height: 4,
                    borderRadius: radius.full,
                    backgroundColor:
                      s.state === 'done' ? colors.accent : s.state === 'working' ? colors.accentDeep : s.state === 'failed' ? colors.warn : colors.control,
                  }}
                />
                <Text variant="secondarySm" color={s.state === 'waiting' ? colors.ink45 : colors.ink}>
                  {s.label} · {STATE_WORD[s.state]}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <ScrollView
          ref={thread}
          // A conversation: each new answer is brought into view as it arrives.
          onContentSizeChange={() => thread.current?.scrollToEnd({ animated: true })}
          style={{ flex: 1, overflow: 'hidden' }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s18, paddingBottom: space.s26, gap: space.s18 }}
        >
          <Text variant="body" color={colors.ink55}>
            Describe a strategy in a sentence or two: what it trades, when it gets in, how big, and how it gets out. It becomes
            rules you can read, backtested on real candles. Nothing is traded.
          </Text>

          {!asked ? (
            // The examples as one grey card of rows (2026-11-19): tap one to put it in the box.
            <Panel title="Try one" sub="Tap to put it in the box" padding={space.s14}>
              {STARTERS.map((t, i) => (
                <Press
                  key={t}
                  accessibilityRole="button"
                  accessibilityLabel={`Use this example: ${t}`}
                  onPress={() => setDraft(t)}
                  style={[{ paddingVertical: space.s12, flexDirection: 'row', gap: space.s10, alignItems: 'center' }, i === STARTERS.length - 1 ? null : divider]}
                >
                  <Text variant="secondary" color={colors.ink} style={{ flex: 1 }}>
                    {t}
                  </Text>
                  <Icon name="plus" size={14} color={colors.accent} />
                </Press>
              ))}
            </Panel>
          ) : null}

          {asked ? (
            <View
              style={{
                alignSelf: 'flex-end',
                maxWidth: '86%',
                backgroundColor: colors.chip,
                borderRadius: radius.note,
                paddingHorizontal: space.s14,
                paddingVertical: space.s10,
              }}
            >
              <Text variant="body">{asked}</Text>
            </View>
          ) : null}

          {composeState === 'working' ? (
            <Text variant="secondary" color={colors.ink55}>
              Turning that into rules…
            </Text>
          ) : null}
          {composeError ? (
            composeError.setup ? (
              <NoticeCard
                tone="setup"
                title="Composing is not set up on this server"
                body="Turning a sentence into rules needs the executor's language model, and it has no key."
                detail={`Setup required: ${composeError.setup}`}
              />
            ) : (
              <Text variant="body" color={colors.warn}>
                {composeError.message}
              </Text>
            )
          ) : null}

          {composed ? (
            <View style={{ gap: space.s14 }}>
              <Text variant="cardTitleLg">{composed.title}</Text>
              <RuleChips rules={composed.rules} />
              <Text variant="secondary" color={colors.ink55}>
                {composed.summary}
              </Text>
              <Text variant="footnote" color={colors.ink45}>
                Composed by {composed.model}. A draft only you can see. Not happy with it? Describe it again below.
              </Text>
              {testState !== 'done' ? (
                <Button
                  label={testState === 'failed' ? 'Try the backtest again' : 'Backtest on real candles'}
                  onPress={backtest}
                  loading={testState === 'working'}
                />
              ) : null}
              {testState === 'working' ? (
                <Text variant="secondarySm" color={colors.ink55}>
                  Replaying real closed bars with fees, slippage and funding, then the 70/30 walk-forward.
                </Text>
              ) : null}
              {testError ? (
                <Text variant="body" color={colors.warn}>
                  {testError.message}
                </Text>
              ) : null}
            </View>
          ) : null}

          {tested && luck ? (
            <View style={{ gap: space.s14 }}>
              <Text variant="cardTitleLg">Backtest</Text>
              {tested.backtest.equity.length > 1 ? (
                <AreaChart
                  data={tested.backtest.equity.map(([, v]) => v)}
                  height={150}
                  formatValue={vsStart(tested.backtest.equity[0]?.[1])}
                  color={tested.backtest.metrics.totalReturnPct >= 0 ? colors.up : colors.down}
                  figure="market"
                  endDot
                  drawIn
                  accessibilityLabel="Backtest equity"
                />
              ) : null}
              <MetricFacts m={tested.backtest.metrics} />
              <Text variant="footnote" color={colors.ink45}>
                {tested.backtest.range.bars} real bars. Source: {tested.backtest.source}. Past performance says nothing about tomorrow.
              </Text>
              <Text variant="cardTitleLg">Is it luck?</Text>
              <LuckPanel luck={luck} walkForward={tested.backtest.walkForward} />
            </View>
          ) : null}

          {tested && luck && !listed ? (
            <View style={{ gap: space.s14 }}>
              <Text variant="cardTitleLg">List it</Text>
              {luck.verdict === 'likely luck' ? (
                <NoticeCard
                  tone="setup"
                  title="This looks like luck"
                  body="The backtest is what trying this many versions produces by chance. You can still list it, and buyers will see this same verdict beside it."
                />
              ) : null}
              <Segmented<'sealed' | 'open'>
                options={[
                  { value: 'sealed', label: 'Sealed rules' },
                  { value: 'open', label: 'Open rules' },
                ]}
                value={sealed}
                onChange={setSealed}
              />
              <Text variant="footnote" color={colors.ink45}>
                {sealed === 'sealed'
                  ? 'Buyers see every trade it signals, never the rules. A salted hash of them goes on the record, so you can prove later they never changed.'
                  : 'Anyone can read the rules and fork them.'}
              </Text>
              <Segmented<StrategyPrice['kind']>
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
                label={priceKind === 'monthly' ? 'Price a month' : 'Share of profit'}
                unit={priceKind === 'monthly' ? 'USDC' : '% (up to 50)'}
                value={priceText}
                onChange={setPriceText}
                placeholder={priceKind === 'monthly' ? '10' : '20'}
                caption={priceKind === 'monthly' ? 'Type 0 to list it free.' : 'Charged on a subscriber’s profit above their high-water mark.'}
              />
              {listError ? (
                <Text variant="body" color={colors.warn}>
                  {listError.message}
                </Text>
              ) : null}
              <Button
                label={price ? `List it · ${priceLabel(price)}` : 'Set a price to list it'}
                disabled={!price}
                loading={listState === 'working'}
                onPress={list}
              />
            </View>
          ) : null}

          {listed ? (
            <View style={{ gap: space.s12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                <Icon name="check" size={16} color={colors.accent} strokeWidth={2.4} />
                <Text variant="cardTitleLg">Listed</Text>
              </View>
              <Text variant="body" color={colors.ink55}>
                Its live record starts with the first bar that closes from now, hash-chained and anchored on Solana.
                {listed.sealed ? ' Its rules are sealed.' : ' Its rules are open.'}
              </Text>
              <Button label="Open the listing" onPress={() => router.replace(`/market/${listed.id}`)} />
              <Button label="My strategies and earnings" variant="ghost" onPress={() => router.replace('/market/me')} />
            </View>
          ) : null}
        </ScrollView>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s10, paddingHorizontal: space.gutter, paddingVertical: space.s10, borderTopWidth: 1, borderTopColor: colors.hairline }}>
          <TextInput
            accessibilityLabel="Describe your strategy"
            value={draft}
            onChangeText={setDraft}
            placeholder={composed ? 'Describe it again' : 'Describe your strategy'}
            placeholderTextColor={colors.ink38}
            multiline
            maxLength={2000}
            style={[textInputStyle, { flex: 1, maxHeight: 120, paddingTop: space.s12, paddingBottom: space.s12 }]}
          />
          <Press
            accessibilityRole="button"
            accessibilityLabel="Compose these rules"
            accessibilityState={{ disabled: draft.trim().length < 8 || composeState === 'working' }}
            disabled={draft.trim().length < 8 || composeState === 'working'}
            onPress={compose}
            style={{
              width: size.hit + 4,
              height: size.hit + 4,
              borderRadius: radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: draft.trim().length >= 8 ? colors.accent : colors.control,
            }}
          >
            <Icon name="send" size={18} color={draft.trim().length >= 8 ? colors.accentInk : colors.ink38} />
          </Press>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
