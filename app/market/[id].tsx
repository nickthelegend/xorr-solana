/**
 * One Strategy Market listing (2026-11-18): its live return and days live, the forward equity beside the backtest, the
 * luck score in plain words with the walk-forward behind it, the cost assumptions, the latest signals, the record
 * checked against its Solana anchors, and the rules (sealed for anyone but the author). Subscribing opens the sheet.
 *
 * Every figure is the executor's (`GET /market/strategies/:id` and `/verify`); a part it did not send is said missing.
 *
 * Laid out as Sanctum's detail screens (2026-11-19, mono-proto): the forward return as the one big figure, the luck
 * score and the live record as two stat cards, the curve, the proof and the backtest each in one grey panel.
 */
import React, { useMemo, useState } from 'react';
import { Image, Linking, ScrollView, View } from 'react-native';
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
  ChipTabs,
  DOCK_CLEARANCE,
  Dock,
  EmptyLine,
  ErrorState,
  InlineError,
  NoticeRow,
  Placeholder,
  Press,
  Price,
  Screen,
  Panel,
  PanelIcon,
  PanelRow,
  StatPair,
  StatPanel,
  Text,
  TextTabs,
  colors,
  divider,
  pnlTone,
  size,
  space,
  signIn,
  vsStart,
} from '@/ui';
import { HeaderIcon, shareMarket } from '@/trade/AssetDetail';
import { strategyMarket, type StrategyDetail, type Verification } from '@/strategyMarket/api';
import {
  VERDICT_LABEL,
  daysLive,
  explorerTx,
  instrumentSymbol,
  plainPct,
  priceLabel,
  ratio,
  returnPct,
  shortHash,
  signalLine,
} from '@/strategyMarket/format';
import { Fact, InstrumentMark, LuckPanel, RuleChips, SectionTitle, VerdictBadge, VerdictEmblem } from '@/strategyMarket/parts';
import { SubscribeSheet } from '@/strategyMarket/SubscribeSheet';

const VERIFIED = require('../../assets/art/verified.png');
const LUCK = require('../../assets/art/luck-dice.png');

type Curve = 'live' | 'backtest';

type ProofState = NonNullable<Verification['anchorState']> | 'broken' | 'unchecked' | 'checking';
const PROOF_LABEL: Record<ProofState, string> = {
  verified: 'Verified on Solana',
  none: 'Not anchored yet',
  unfindable: 'Anchor not readable on this chain',
  mismatch: 'Anchor mismatch',
  broken: 'Record broken',
  unchecked: 'Proof not checked',
  checking: 'Checking on Solana',
};
const CHART_H = 200;

export default function StrategyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack();
  const detail = useAsync(() => strategyMarket.get(id), [id]);
  useFreshOnReturn(detail);
  const s = detail.data;

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
          <HeaderIcon name="back" label="Back" onPress={goBack} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>
            Strategy
          </Text>
          {s ? (
            <HeaderIcon
              name="external"
              label="Share"
              onPress={() => shareMarket(`${s.title} \u00B7 forward ${returnPct(s.forward.returnPct)} on XORR's Strategy Market`)}
            />
          ) : null}
        </View>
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

  const proof = useAsync<Verification>(() => strategyMarket.verify(s.id), [s.id]);
  // The strip says exactly what the server judged the anchors to be (`anchorState`), and a broken chain above all.
  const proofState: ProofState = proof.data
    ? !proof.data.chain.ok
      ? 'broken'
      : (proof.data.anchorState ?? (proof.data.ok ? 'verified' : 'mismatch'))
    : proof.error
      ? 'unchecked'
      : 'checking';
  const [tab, setTab] = useState<'trades' | 'luck' | 'costs' | 'proof'>('trades');
  const [more, setMore] = useState(false);
  const m = s.backtest?.metrics;

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: DOCK_CLEARANCE, gap: space.s16 }}
      >
        {/* §14 block 2: what it trades and who made it, the title, two lines of description. */}
        <View style={{ gap: space.s8, paddingTop: space.s8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
            <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={24} />
            <Text variant="meta" numberOfLines={1} style={{ flex: 1 }}>
              {`${s.instrument.label} \u00B7 ${s.timeframe} \u00B7 ${s.side}${leverage && leverage > 1 ? ` ${leverage}\u00D7` : ''} \u00B7 ${mine ? 'by you' : `by ${s.author.wallet ?? 'unknown'}`}${s.author.agent ? ' (agent)' : ''}`}
            </Text>
          </View>
          <Text variant="title" numberOfLines={2}>
            {s.title}
          </Text>
          {s.about ? (
            <Press accessibilityRole="button" accessibilityLabel={more ? 'Show less' : 'Show more'} onPress={() => setMore(!more)}>
              <Text variant="body" color={colors.ink55} numberOfLines={more ? undefined : 2}>
                {s.about}
              </Text>
            </Press>
          ) : null}
        </View>

        {/* §14 block 3: the forward return as the hero figure (Sanctum's one big number). */}
        <View style={{ gap: space.s2 }}>
          <Text variant="meta">Forward return</Text>
          <Price variant="displayL" figure="market" tone={live ? pnlTone(fwd.returnPct, 1) : 'neutral'}>
            {live ? returnPct(fwd.returnPct, 2) : returnPct(0, 2)}
          </Price>
          <Text variant="meta" figure="market">
            {`${s.firstListedAt ? `Live since ${day(Date.parse(s.firstListedAt))}` : daysLive(fwd.daysLive)}${fwd.open ? ` \u00B7 open ${fwd.open.side}${fwd.open.unrealisedPct !== null ? ` ${returnPct(fwd.open.unrealisedPct)} on margin` : ''}` : ''}`}
          </Text>
        </View>
        {s.runner?.lastError ? <NoticeRow text={'The live price didn\u2019t answer'} onInfo={() => setTab('proof')} /> : null}

        {/* Sanctum's Valuation cards: the luck score and the live record, each one figure. */}
        <StatPair>
          <Press
            style={{ flex: 1 }}
            testID="strategy-luck"
            accessibilityRole="button"
            accessibilityLabel="Open the luck score"
            onPress={() => setTab('luck')}
          >
            <StatPanel
              label="Deflated Sharpe"
              value={s.luck ? ratio(s.luck.deflatedSharpe) : '\u2014'}
              caption={s.luck ? VERDICT_LABEL[s.luck.verdict] : 'Not scored yet'}
            />
          </Press>
          <StatPanel
            label="Closed trades"
            value={String(fwd.closedTrades)}
            caption={fwd.hitRatePct !== null ? `${plainPct(fwd.hitRatePct, 0)} hit` : 'Since listing'}
          />
        </StatPair>

        {/* §14 block 6: the curve in one grey panel, Forward or Backtest as a chip pair. */}
        <Panel padding={space.s12}>
          <ChipTabs
            options={[
              { value: 'live', label: 'Forward' },
              { value: 'backtest', label: 'Backtest' },
            ]}
            value={curve}
            onChange={setCurve}
          />
          <View style={{ marginTop: space.s10 }}>
            {shown.length > 1 ? (
              <AreaChart
                data={shown}
                height={CHART_H}
                color={shownUp ? colors.up : colors.down}
                figure="market"
                endDot
                drawIn
                seriesKey={curve}
                // A finger on the curve reads its move since the start (2026-11-19: every chart is interactive).
                formatValue={vsStart(shown[0])}
                accessibilityLabel={curve === 'live' ? 'Forward equity' : 'Backtest equity'}
              />
            ) : (
              <EmptyLine
                title={curve === 'live' ? 'No closed trade yet' : 'No backtest of these rules'}
                line={curve === 'live' ? 'The curve starts at the first exit after listing' : undefined}
              />
            )}
          </View>
        </Panel>

        {/* §14 block 4: the proof, as Sanctum's profile card. Tapping it opens the Proof tab. */}
        <Press testID="strategy-proof" accessibilityRole="button" accessibilityLabel="Open the proof" onPress={() => setTab('proof')}>
          <Panel
            title={PROOF_LABEL[proofState]}
            sub={proofState === 'unfindable' && proof.data?.anchors[0]?.detail ? proof.data.anchors[0].detail : 'Its record, checked against Solana'}
            mark={
              proofState === 'verified' ? (
                <Image source={VERIFIED} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 32, height: 32 }} resizeMode="contain" />
              ) : (
                <PanelIcon name={proofState === 'mismatch' || proofState === 'broken' ? 'warning' : 'shield'} tone={proofState === 'mismatch' || proofState === 'broken' ? 'down' : 'muted'} />
              )
            }
          >
            {proof.data ? (
              <>
                <PanelRow label="Signals" value={String(proof.data.chain.length)} status={proof.data.chain.ok ? 'ok' : 'bad'} />
                <PanelRow label="Head" value={shortHash(proof.data.chain.head, 4, 4)} />
                <PanelRow label="Anchors on chain" value={String(proof.data.anchors.length)} />
              </>
            ) : null}
          </Panel>
        </Press>

        {/* §14 block 5: the luck verdict and its one sentence; the working is in the Luck tab. */}
        {s.luck ? (
          <Press accessibilityRole="button" accessibilityLabel="Open the luck score" onPress={() => setTab('luck')}>
            <Panel
              title="Luck score"
              mark={<Image source={LUCK} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 32, height: 32 }} resizeMode="contain" />}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, marginBottom: space.s6 }}>
                    <VerdictBadge verdict={s.luck.verdict} />
                    <Text variant="meta" figure="market">{`${s.luck.variantsTried} variant${s.luck.variantsTried === 1 ? '' : 's'} tried`}</Text>
                  </View>
                  <Text variant="body" color={colors.ink55} numberOfLines={2}>
                    {s.luck.why}
                  </Text>
                </View>
                <VerdictEmblem verdict={s.luck.verdict} />
              </View>
            </Panel>
          </Press>
        ) : null}

        {/* §14 block 7: the backtest's figures as label/value rows. */}
        {m ? (
          <Panel title="Backtest" sub={s.backtest ? `${s.backtest.range.bars} real ${s.backtest.timeframe} bars` : undefined}>
            <PanelRow label="Total return" value={returnPct(m.totalReturnPct)} tone={pnlTone(m.totalReturnPct, 1) === 'up' ? 'up' : pnlTone(m.totalReturnPct, 1) === 'down' ? 'down' : 'ink'} />
            <PanelRow label="Sharpe" value={ratio(m.sharpe)} />
            <PanelRow label="Max drawdown" value={plainPct(m.maxDrawdownPct)} />
            <PanelRow label="Win rate" value={plainPct(m.winRatePct, 0)} />
            <PanelRow label="Time in market" value={plainPct(m.exposurePct, 0)} />
          </Panel>
        ) : null}

        <TextTabs
          testID="strategy-tabs"
          options={[
            { value: 'trades', label: 'Trades' },
            { value: 'luck', label: 'Luck' },
            { value: 'costs', label: 'Costs' },
            { value: 'proof', label: 'Proof' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'luck' ? (
          s.luck ? (
            <LuckPanel luck={s.luck} walkForward={s.backtest?.walkForward} />
          ) : (
            <EmptyLine title="Not scored for luck yet" />
          )
        ) : tab === 'costs' ? (
          s.backtest ? (
            <View style={{ gap: space.s8 }}>
              <View>
                <Fact label="Fee, each side" value={plainPct(s.backtest.costs.feePct, 3)} />
                <Fact label="Slippage, each side" value={plainPct(s.backtest.costs.slippagePct, 2)} last={!s.backtest.costs.fundingSource} />
                {s.backtest.costs.fundingSource ? <Fact label="Funding" value={'Venue\u2019s hourly rate'} last /> : null}
              </View>
              {s.backtest.costs.assumptions.map((a) => (
                <Text key={a} variant="meta">
                  {a}
                </Text>
              ))}
              {s.backtest.costs.liquidation ? <Text variant="meta">{s.backtest.costs.liquidation}</Text> : null}
              <Text variant="label">
                {`${s.backtest.range.bars} real ${s.backtest.timeframe} bars, ${day(s.backtest.range.from)} to ${day(s.backtest.range.to)} \u00B7 ${s.backtest.source}${s.backtest.closeOnly ? ' \u00B7 closes only' : ''}`}
              </Text>
            </View>
          ) : (
            <EmptyLine title="No backtest of these rules" />
          )
        ) : tab === 'proof' ? (
          <VerifyPanel v={proof} />
        ) : (
          <View style={{ gap: space.s12 }}>
            {s.rules ? (
              <>
                <SectionTitle>{mine && s.sealed ? 'Rules (only you see these)' : 'Rules'}</SectionTitle>
                <RuleChips rules={s.rules} />
                {s.summary ? <Text variant="meta">{s.summary}</Text> : null}
              </>
            ) : (
              <View>
                <Fact label="Rules" value="Sealed" />
                <Fact label="Rules commitment" value={shortHash(s.commitment, 8, 6)} last />
              </View>
            )}
            <View>
              {latest.length === 0 ? (
                <EmptyLine title="Nothing on the record yet" />
              ) : (
                latest.map((sig, i) => (
                  <View
                    key={sig.seq}
                    style={[
                      { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: size.listRow },
                      i === latest.length - 1 ? null : divider,
                    ]}
                  >
                    <Text variant="label" style={{ width: 28 }}>
                      {`#${sig.seq}`}
                    </Text>
                    <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                      <Text variant="rowTitle" numberOfLines={1} figure="market">
                        {signalLine(sig.kind, sig.body)}
                      </Text>
                      <Text variant="meta" numberOfLines={1}>
                        {`${when(Date.parse(sig.at))} \u00B7 ${shortHash(sig.hash)}`}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* §14 block 9: the docked Subscribe, Robinhood's single CTA. */}
      <Dock testID="strategy-dock">
        {mine ? (
          <Button style={{ flex: 1 }} label="My strategies and earnings" variant="secondary" onPress={() => router.push('/market/me')} />
        ) : s.status !== 'listed' ? (
          <Button style={{ flex: 1 }} label={'Unlisted \u00B7 not taking subscribers'} variant="secondary" disabled onPress={() => undefined} />
        ) : (
          <Button
            style={{ flex: 1 }}
            label={signedOut ? 'Sign in to subscribe' : `Subscribe \u00B7 ${priceLabel(s.price)}`}
            onPress={() => (signedOut ? signIn() : setSubscribing(true))}
          />
        )}
      </Dock>

      {subscribing ? (
        <SubscribeSheet strategy={s} leverage={leverage} onClose={() => setSubscribing(false)} onSubscribed={() => reload()} />
      ) : null}
    </>
  );
}

/** "Verified on Solana": the chain recomputed from genesis and each anchor read back from the cluster. */
function VerifyPanel({ v }: { v: ReturnType<typeof useAsync<Verification>> }) {
  const rpc = activeChain.rpcUrls.default.http[0] ?? '';
  const data = v.data;
  return (
    <View style={{ gap: space.s10 }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel="Check the record again"
        hitHeight={44}
        onPress={v.reload}
        style={{ alignSelf: 'flex-end' }}
      >
        <Text variant="pill" color={colors.accent}>
          Check again
        </Text>
      </Press>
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
