/**
 * One Strategy Market listing (2026-11-20, v10): who made it and what it trades, its live return beside its backtest
 * return, four stat tiles, the equity curve, and five tabs — Overview, Backtest, Live record, Verify, Copiers. The dock
 * has the two things to do with it: Try it (replay it on your own period and amount) and Copy (a four-screen flow).
 *
 * Every figure is the executor's (`GET /market/strategies/:id`, `/verify`, `/subscribers`); a part it did not send is
 * said missing. Sealed rules stay sealed: the server never sends them to anyone but the author.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import { day } from '@/format';
import { Icon } from '@/design/Icon';
import {
  AreaChart,
  Button,
  ChipTabs,
  DOCK_CLEARANCE,
  Dock,
  EmptyLine,
  ErrorState,
  HeaderBar,
  InfoSheet,
  NoticeRow,
  Placeholder,
  Screen,
  Text,
  colors,
  pnlTone,
  radius,
  signIn,
  space,
  vsStart,
} from '@/ui';
import { HeaderIcon, shareMarket } from '@/trade/AssetDetail';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';
import { TabFade } from '@/ui/TabFade';
import { strategyMarket, type StrategyDetail, type Verification } from '@/strategyMarket/api';
import { VERDICT_LABEL, instrumentSymbol, plainPct, priceShort, ratio, returnPct } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { EvenTabs, Tile, Tiles } from '@/strategyMarket/flow';
import { BacktestTab, CopiersTab, OverviewTab, RecordTab, VerifyTab, type DetailTab } from '@/strategyMarket/DetailTabs';

type Curve = 'live' | 'backtest';
const CHART_H = 180;

type ProofState = NonNullable<Verification['anchorState']> | 'broken' | 'unchecked' | 'checking';
const PROOF_LABEL: Record<ProofState, string> = {
  verified: 'Verified on Solana',
  none: 'Not anchored yet',
  unfindable: 'Anchor not readable here',
  mismatch: 'Anchor mismatch',
  broken: 'Record broken',
  unchecked: 'Not checked',
  checking: 'Checking Solana',
};

const TABS: readonly { value: DetailTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'backtest', label: 'Backtest' },
  { value: 'record', label: 'Record' },
  { value: 'verify', label: 'Verify' },
  { value: 'copiers', label: 'Copiers' },
];

export default function StrategyDetailScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: DetailTab }>();
  const goBack = useGoBack();
  const detail = useAsync(() => strategyMarket.get(id), [id]);
  useFreshOnReturn(detail);
  const s = detail.data;
  const [about, setAbout] = useState(false);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar
          onBack={goBack}
          right={
            s ? (
              <View style={{ flexDirection: 'row', gap: space.s8 }}>
                {s.about ? <HeaderIcon name="document" label="About this strategy" onPress={() => setAbout(true)} /> : null}
                <HeaderIcon
                  name="external"
                  label="Share"
                  onPress={() => shareMarket(`${s.title} · live ${returnPct(s.forward.returnPct)} on XORR's Strategy Market`)}
                />
              </View>
            ) : null
          }
        />
      </View>
      {detail.error && !s ? (
        <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s16 }}>
          <ErrorState error={detail.error} onRetry={detail.reload} />
        </View>
      ) : !s ? (
        <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s16, gap: space.s12 }}>
          <Placeholder height={56} width={260} />
          <Placeholder height={64} />
          <Placeholder height={72} />
          <Placeholder height={CHART_H} />
        </View>
      ) : (
        <Body s={s} initialTab={tab} />
      )}
      {about && s?.about ? <InfoSheet title={s.title} lines={[s.about]} onClose={() => setAbout(false)} /> : null}
    </Screen>
  );
}

function Body({ s, initialTab }: { s: StrategyDetail; initialTab?: DetailTab }) {
  const router = useRouter();
  const signedOut = useSignedOut();
  const [curve, setCurve] = useState<Curve>(s.forward.equity.length > 1 ? 'live' : 'backtest');
  const [tab, setTab] = useState<DetailTab>(TABS.some((t) => t.value === initialTab) ? initialTab! : 'overview');
  const logos = useLogos([instrumentSymbol(s.instrument.label, s.instrument.kind)]);
  const fwd = s.forward;
  const live = fwd.daysLive > 0;
  const listedSignal = s.signals.find((x) => x.kind === 'listed');
  const leverage = s.rules?.leverage ?? (typeof listedSignal?.body.leverage === 'number' ? listedSignal.body.leverage : undefined);
  const mine = s.author.isYou;
  const bt = s.backtest?.metrics;

  const proof = useAsync<Verification>(() => strategyMarket.verify(s.id), [s.id]);
  const proofState: ProofState = proof.data
    ? !proof.data.chain.ok
      ? 'broken'
      : (proof.data.anchorState ?? (proof.data.ok ? 'verified' : 'mismatch'))
    : proof.error
      ? 'unchecked'
      : 'checking';

  const forwardValues = fwd.equity.map(([, v]) => v);
  const backtestValues = s.backtest?.equity.map(([, v]) => v) ?? [];
  const shown = curve === 'live' ? forwardValues : backtestValues;
  const shownUp = shown.length > 1 ? shown[shown.length - 1]! >= shown[0]! : true;
  const btYears = s.backtest ? (s.backtest.range.to - s.backtest.range.from) / (365 * 86_400_000) : 0;

  const copy = () => (signedOut ? signIn() : router.push({ pathname: '/market/copy', params: { id: s.id } }));
  const tryIt = () => (signedOut ? signIn() : router.push({ pathname: '/market/try', params: { id: s.id } }));

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: DOCK_CLEARANCE, gap: space.s18 }}
      >
        {/* Who and what: the instrument's mark, the title, the maker; then what is true of it, as small badges. */}
        <Rise index={0} style={{ gap: space.s10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
            <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={52} />
            <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
              <Text variant="title" numberOfLines={2}>
                {s.title}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                {`${mine ? 'By you' : `By ${s.author.wallet ?? 'unknown'}`}${s.author.agent ? ' · agent' : ''} · ${s.instrument.label} · ${s.timeframe} · ${s.side}${leverage && leverage > 1 ? ` ${leverage}×` : ''}`}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            <Badge icon="key" label={s.sealed ? 'Sealed' : 'Open rules'} />
            <Badge icon={proofState === 'verified' ? 'check' : proofState === 'mismatch' || proofState === 'broken' ? 'warning' : 'shield'} label={PROOF_LABEL[proofState]} strong={proofState === 'verified'} />
            {s.luck ? <Badge label={VERDICT_LABEL[s.luck.verdict]} warn={s.luck.verdict === 'likely luck'} /> : null}
            {s.status !== 'listed' ? <Badge label={s.status === 'draft' ? 'Draft' : 'Unlisted'} /> : null}
          </View>
        </Rise>

        {/* Live beside backtest: the live record is the one that counts, so it is the big figure. */}
        <Rise index={1} style={{ flexDirection: 'row', gap: space.s16 }}>
          <View style={{ flex: 1.2, gap: space.s2 }}>
            <Text variant="meta">Live</Text>
            <RollingNumber
              value={live ? returnPct(fwd.returnPct, 2) : '—'}
              variant="displayM"
              figure="market"
              tone={live ? pnlTone(fwd.returnPct, 1) : 'neutral'}
              roll
            />
            <Text variant="meta" numberOfLines={1}>
              {s.firstListedAt ? `since ${day(Date.parse(s.firstListedAt))}` : 'not listed yet'}
            </Text>
          </View>
          <View style={{ flex: 1, gap: space.s2 }}>
            <Text variant="meta">Backtest</Text>
            <RollingNumber
              value={bt ? returnPct(bt.totalReturnPct, 2) : '—'}
              variant="displayM"
              figure="market"
              tone={bt ? pnlTone(bt.totalReturnPct, 1) : 'neutral'}
              roll
            />
            <Text variant="meta" numberOfLines={1}>
              {s.backtest ? `${btYears >= 1 ? `${Math.round(btYears * 10) / 10} years` : `${Math.round(btYears * 365)} days`} of real bars` : 'not run'}
            </Text>
          </View>
        </Rise>
        {s.runner?.lastError ? <NoticeRow text={'The live price didn’t answer'} onInfo={() => setTab('record')} /> : null}

        <Rise index={2}>
          <Tiles>
            <Tile label="Skill" value={s.luck ? ratio(s.luck.deflatedSharpe) : '—'} />
            <Tile label="Drawdown" value={bt ? plainPct(Math.max(bt.maxDrawdownPct, fwd.maxDrawdownPct)) : plainPct(fwd.maxDrawdownPct)} />
            <Tile label="Win rate" value={fwd.closedTrades > 0 && fwd.hitRatePct !== null ? plainPct(fwd.hitRatePct, 0) : bt ? plainPct(bt.winRatePct, 0) : '—'} />
            <Tile label="Copiers" value={String(s.subscribers)} />
          </Tiles>
        </Rise>

        <Rise index={3} style={{ gap: space.s10 }}>
          <ChipTabs
            options={[
              { value: 'live', label: 'Live' },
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
              formatValue={vsStart(shown[0])}
              accessibilityLabel={curve === 'live' ? 'Live equity' : 'Backtest equity'}
            />
          ) : (
            <View style={{ height: CHART_H, justifyContent: 'center' }}>
              <EmptyLine title={curve === 'live' ? 'No closed trade yet' : 'No backtest of these rules'} line={curve === 'live' ? `${fwd.signals} signal${fwd.signals === 1 ? '' : 's'} on the record` : undefined} />
            </View>
          )}
        </Rise>

        <View style={{ gap: space.s8 }}>
          <EvenTabs testID="strategy-tabs" options={TABS} value={tab} onChange={setTab} />
          <TabFade tab={tab}>
            {tab === 'overview' ? (
              <OverviewTab s={s} leverage={leverage} />
            ) : tab === 'backtest' ? (
              <BacktestTab s={s} />
            ) : tab === 'record' ? (
              <RecordTab s={s} proof={proof} />
            ) : tab === 'verify' ? (
              <VerifyTab proof={proof} />
            ) : (
              <CopiersTab id={s.id} />
            )}
          </TabFade>
        </View>
      </ScrollView>

      <Dock testID="strategy-dock">
        <View style={{ flex: 1, flexDirection: 'row', gap: space.s10 }}>
          <Button style={{ flex: 1 }} label="Try it" variant="secondary" onPress={tryIt} testID="strategy-try" />
          {mine ? (
            <Button style={{ flex: 1.4 }} label="My strategies" variant="secondary" onPress={() => router.push('/market/me')} />
          ) : s.status !== 'listed' ? (
            <Button style={{ flex: 1.4 }} label="Not listed" variant="secondary" disabled onPress={() => undefined} />
          ) : (
            <Button style={{ flex: 1.4 }} label={signedOut ? 'Sign in to copy' : `Copy · ${priceShort(s.price)}`} onPress={copy} testID="strategy-copy" />
          )}
        </View>
      </Dock>
    </>
  );
}

/** A small fact about the listing, white on the control grey. */
function Badge({ icon, label, strong = false, warn = false }: { icon?: 'key' | 'check' | 'warning' | 'shield'; label: string; strong?: boolean; warn?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s4,
        height: 26,
        paddingHorizontal: space.s8,
        borderRadius: radius.full,
        backgroundColor: warn ? colors.warnBg : colors.control,
      }}
    >
      {icon ? <Icon name={icon} size={12} color={strong ? colors.ink : colors.ink70} strokeWidth={2.4} /> : null}
      <Text variant="label" color={warn ? colors.warn : strong ? colors.ink : colors.ink70}>
        {label}
      </Text>
    </View>
  );
}
