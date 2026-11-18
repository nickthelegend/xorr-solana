/**
 * One Strategy Market listing (2026-11-18): its live return and days live, the forward equity beside the backtest, the
 * luck score in plain words with the walk-forward behind it, the cost assumptions, the latest signals, the record
 * checked against its Solana anchors, and the rules (sealed for anyone but the author). Subscribing opens the sheet.
 *
 * Every figure is the executor's (`GET /market/strategies/:id` and `/verify`); a part it did not send is said missing.
 */
import React, { useMemo, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import { activeChain } from '@/chain';
import { day, when } from '@/format';
import { Icon } from '@/design/Icon';
import {
  AreaChart,
  Button,
  ErrorState,
  HeaderBar,
  InlineError,
  NoticeCard,
  Placeholder,
  Press,
  Price,
  Screen,
  Segmented,
  Text,
  colors,
  divider,
  pnlTone,
  space,
  signIn,
} from '@/ui';
import { Rise } from '@/ui/Rise';
import { strategyMarket, type StrategyDetail, type Verification } from '@/strategyMarket/api';
import {
  daysLive,
  explorerTx,
  instrumentSymbol,
  plainPct,
  priceLabel,
  returnPct,
  shortHash,
  signalLine,
} from '@/strategyMarket/format';
import { Fact, InstrumentMark, LuckPanel, MetricFacts, RuleChips, SectionTitle } from '@/strategyMarket/parts';
import { SubscribeSheet } from '@/strategyMarket/SubscribeSheet';

type Curve = 'live' | 'backtest';
const CHART_H = 168;

export default function StrategyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack();
  const detail = useAsync(() => strategyMarket.get(id), [id]);
  useFreshOnReturn(detail);
  const s = detail.data;

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle" numberOfLines={1}>Strategy</Text>} />
      </View>
      {detail.error && !s ? (
        <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s16 }}>
          <ErrorState error={detail.error} onRetry={detail.reload} />
        </View>
      ) : !s ? (
        <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s16, gap: space.s12 }}>
          <Placeholder height={40} width={180} />
          <Placeholder height={52} width={220} />
          <Placeholder height={CHART_H} />
          <Placeholder height={120} />
        </View>
      ) : (
        <Body s={s} reload={detail.reload} />
      )}
    </Screen>
  );
}

function Body({ s, reload }: { s: StrategyDetail; reload: () => void }) {
  const router = useRouter();
  const signedOut = useSignedOut();
  const [curve, setCurve] = useState<Curve>(s.forward.equity.length > 1 ? 'live' : 'backtest');
  const [subscribing, setSubscribing] = useState(false);
  const symbol = instrumentSymbol(s.instrument.label, s.instrument.kind);
  const logos = useLogos([symbol]);
  const fwd = s.forward;
  const live = fwd.daysLive > 0;
  const listedSignal = s.signals.find((x) => x.kind === 'listed');
  const leverage = s.rules?.leverage ?? (typeof listedSignal?.body.leverage === 'number' ? listedSignal.body.leverage : undefined);
  const latest = useMemo(() => [...s.signals].reverse().slice(0, 8), [s.signals]);
  const mine = s.author.isYou;

  const forwardValues = fwd.equity.map(([, v]) => v);
  const backtestValues = s.backtest?.equity.map(([, v]) => v) ?? [];
  const shown = curve === 'live' ? forwardValues : backtestValues;
  const shownUp = shown.length > 1 ? shown[shown.length - 1]! >= shown[0]! : true;

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30, gap: space.s26 }}
      >
        <Rise index={0} style={{ gap: space.s10, paddingTop: space.s14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
            <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={28} />
            <Text variant="secondary" color={colors.ink55} numberOfLines={1} style={{ flex: 1 }}>
              {s.instrument.label} · {s.timeframe} · {s.side}
              {leverage && leverage > 1 ? ` ${leverage}x` : ''} · {mine ? 'by you' : `by ${s.author.wallet ?? 'unknown'}`}
              {s.author.agent ? ' (agent)' : ''}
            </Text>
          </View>
          <Text variant="titleLg">{s.title}</Text>
          {s.about ? (
            <Text variant="body" color={colors.ink55}>
              {s.about}
            </Text>
          ) : null}
          <View style={{ marginTop: space.s10, gap: space.s4 }}>
            <Text variant="secondary" color={colors.ink55}>
              Forward return
            </Text>
            <Price variant="heroBalance" figure="market" tone={live ? pnlTone(fwd.returnPct, 1) : 'neutral'}>
              {live ? returnPct(fwd.returnPct, 2) : returnPct(0, 2)}
            </Price>
            <Text variant="secondary" color={colors.ink55} figure="market">
              {daysLive(fwd.daysLive)}
              {s.firstListedAt ? ` · since ${day(Date.parse(s.firstListedAt))}` : ''} · {fwd.closedTrades} closed trade
              {fwd.closedTrades === 1 ? '' : 's'}
              {fwd.hitRatePct !== null ? ` · ${plainPct(fwd.hitRatePct, 0)} hit` : ''}
            </Text>
          </View>
          {fwd.open ? (
            <Text variant="secondarySm" color={colors.ink70} figure="market">
              Open {fwd.open.side}
              {fwd.open.unrealisedPct !== null ? `, ${returnPct(fwd.open.unrealisedPct)} on margin at the last live price` : ''}
            </Text>
          ) : null}
          {s.runner?.lastError ? (
            <NoticeCard tone="wait" title="The live price did not answer" body={s.runner.lastError} />
          ) : null}
        </Rise>

        <Rise index={1} style={{ gap: space.s12 }}>
          <Segmented<Curve>
            options={[
              { value: 'live', label: 'Forward (live)' },
              { value: 'backtest', label: 'Backtest' },
            ]}
            value={curve}
            onChange={setCurve}
          />
          {shown.length > 1 ? (
            <AreaChart
              data={shown}
              height={CHART_H}
              color={shownUp ? colors.up : colors.down}
              figure="market"
              endDot
              drawIn
              seriesKey={curve}
              accessibilityLabel={curve === 'live' ? 'Forward equity' : 'Backtest equity'}
            />
          ) : (
            <View style={{ height: CHART_H, justifyContent: 'center', ...divider }}>
              <Text variant="body" color={colors.ink55}>
                {curve === 'live'
                  ? 'No closed trade on the live record yet. The curve starts with the first bar that closes after listing, and moves on each exit.'
                  : 'This strategy has no backtest of its current rules.'}
              </Text>
            </View>
          )}
          {curve === 'backtest' && s.backtest ? (
            <>
              <MetricFacts m={s.backtest.metrics} />
              <Text variant="footnote" color={colors.ink45}>
                {s.backtest.range.bars} real {s.backtest.timeframe} bars, {day(s.backtest.range.from)} to {day(s.backtest.range.to)}.
                {' '}Source: {s.backtest.source}.{s.backtest.closeOnly ? ' Closes only, so stops are checked at closes.' : ''}
              </Text>
            </>
          ) : null}
          {curve === 'live' ? (
            <View>
              <Fact label="Signals on the record" value={String(fwd.signals)} />
              <Fact label="Max drawdown, live" value={plainPct(fwd.maxDrawdownPct)} last />
            </View>
          ) : null}
        </Rise>

        {s.luck ? (
          <Rise index={2} style={{ gap: space.s12 }}>
            <SectionTitle>Is it luck?</SectionTitle>
            <LuckPanel luck={s.luck} walkForward={s.backtest?.walkForward} />
          </Rise>
        ) : null}

        <Rise index={2} style={{ gap: space.s12 }}>
          {s.rules ? (
            <>
              <SectionTitle>{mine && s.sealed ? 'Rules (only you see these)' : 'Rules'}</SectionTitle>
              <RuleChips rules={s.rules} />
              {s.summary ? (
                <Text variant="secondary" color={colors.ink55}>
                  {s.summary}
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <SectionTitle>Rules are sealed</SectionTitle>
              <Text variant="body" color={colors.ink55}>
                You see every trade it signals, never the rules behind them. They were committed to a hash when it was listed,
                so the author can later prove they never changed.
              </Text>
              <Fact label="Rules commitment" value={shortHash(s.commitment, 8, 6)} last />
            </>
          )}
        </Rise>

        <Rise index={3} style={{ gap: space.s4 }}>
          <SectionTitle>Latest signals</SectionTitle>
          {latest.length === 0 ? (
            <Text variant="body" color={colors.ink55}>
              Nothing on the record yet.
            </Text>
          ) : (
            latest.map((sig, i) => (
              <View
                key={sig.seq}
                style={[
                  { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
                  i === latest.length - 1 ? null : divider,
                ]}
              >
                <Text variant="secondarySm" color={colors.ink45} style={{ width: 28 }}>
                  #{sig.seq}
                </Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="rowPrimary" numberOfLines={1} figure="market">
                    {signalLine(sig.kind, sig.body)}
                  </Text>
                  <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                    {when(Date.parse(sig.at))} · {shortHash(sig.hash)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </Rise>

        <Rise index={3}>
          <VerifyPanel id={s.id} />
        </Rise>

        {s.backtest ? (
          <Rise index={4} style={{ gap: space.s8 }}>
            <SectionTitle>Costs it assumes</SectionTitle>
            <View>
              <Fact label="Fee, each side" value={plainPct(s.backtest.costs.feePct, 3)} />
              <Fact label="Slippage, each side" value={plainPct(s.backtest.costs.slippagePct, 2)} last={!s.backtest.costs.fundingSource} />
              {s.backtest.costs.fundingSource ? <Fact label="Funding" value="Venue’s hourly rate" last /> : null}
            </View>
            {s.backtest.costs.assumptions.map((a) => (
              <Text key={a} variant="secondarySm" color={colors.ink55}>
                {a}
              </Text>
            ))}
            {s.backtest.costs.liquidation ? (
              <Text variant="secondarySm" color={colors.ink55}>
                {s.backtest.costs.liquidation}
              </Text>
            ) : null}
          </Rise>
        ) : null}
      </ScrollView>

      <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s10, gap: space.s6, borderTopWidth: 1, borderTopColor: colors.hairline }}>
        {mine ? (
          <Button label="My strategies and earnings" variant="secondary" onPress={() => router.push('/market/me')} />
        ) : s.status !== 'listed' ? (
          <Text variant="secondary" color={colors.ink55} align="center" style={{ paddingVertical: space.s12 }}>
            Unlisted. It no longer takes subscribers.
          </Text>
        ) : (
          <>
            <Button
              label={signedOut ? 'Sign in to subscribe' : `Subscribe · ${priceLabel(s.price)}`}
              onPress={() => (signedOut ? signIn() : setSubscribing(true))}
            />
          </>
        )}
      </View>

      {subscribing ? (
        <SubscribeSheet
          strategy={s}
          leverage={leverage}
          onClose={() => setSubscribing(false)}
          onSubscribed={() => reload()}
        />
      ) : null}
    </>
  );
}

/** "Verified on Solana": the chain recomputed from genesis and each anchor read back from the cluster. */
function VerifyPanel({ id }: { id: string }) {
  const v = useAsync<Verification>(() => strategyMarket.verify(id), [id]);
  const rpc = activeChain.rpcUrls.default.http[0] ?? '';
  const data = v.data;
  return (
    <View style={{ gap: space.s10 }}>
      <SectionTitle
        right={
          <Press accessibilityRole="button" accessibilityLabel="Check the record again" hitHeight={44} onPress={v.reload}>
            <Text variant="control" color={colors.accent}>
              Check again
            </Text>
          </Press>
        }
      >
        Verified on Solana
      </SectionTitle>
      {v.error && !data ? (
        <InlineError error={v.error} onRetry={v.reload} label="The verifier" />
      ) : !data || v.loading ? (
        <Placeholder height={64} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: space.s10, alignItems: 'flex-start' }}>
            <View style={{ paddingTop: space.s2 }}>
              <Icon name={data.ok ? 'check' : 'warning'} size={16} color={data.ok ? colors.accent : colors.warn} strokeWidth={2.4} />
            </View>
            <Text variant="body" color={colors.ink} style={{ flex: 1 }}>
              {data.verdict}
            </Text>
          </View>
          <View>
            <Fact label="Chain from genesis" value={data.chain.ok ? `${data.chain.length} signal${data.chain.length === 1 ? '' : 's'} hash${data.chain.length === 1 ? 'es' : ''} correctly` : `Broken at ${data.chain.brokenAt ?? '?'}`} />
            <Fact label="Head" value={shortHash(data.chain.head, 8, 6)} last={data.anchors.length === 0} />
            {data.anchors.map((a, i) => (
              <Press
                key={a.signature}
                accessibilityRole="link"
                accessibilityLabel={`Open the anchor for signal ${a.seq} on Solana Explorer`}
                onPress={() => void Linking.openURL(explorerTx(a.signature, a.cluster, rpc))}
                style={[{ paddingVertical: space.s12, gap: space.s4 }, i === data.anchors.length - 1 ? null : divider]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                  <Icon name={a.ok ? 'check' : 'warning'} size={14} color={a.ok ? colors.accent : colors.warn} strokeWidth={2.4} />
                  <Text variant="rowPrimary" style={{ flex: 1 }} numberOfLines={1}>
                    Anchor at signal {a.seq}
                    {a.slot !== null ? ` · slot ${a.slot}` : ''}
                  </Text>
                  <Text variant="control" color={colors.accent}>
                    Explorer
                  </Text>
                  <Icon name="external" size={13} color={colors.accent} />
                </View>
                <Text variant="secondarySm" color={colors.ink55}>
                  {a.detail}
                </Text>
                <Text variant="footnote" color={colors.ink45}>
                  {shortHash(a.signature, 10, 8)} · {a.cluster.replace('solana-', '')} · {when(Date.parse(a.recordedAt))}
                </Text>
              </Press>
            ))}
          </View>
          <Text variant="footnote" color={colors.ink45}>
            Each signal hashes the one before it from a genesis fixed to this strategy, and the head is written to Solana as
            a memo. An edit or a deletion breaks the chain; a rewrite stops matching the memo.
          </Text>
        </>
      )}
    </View>
  );
}
