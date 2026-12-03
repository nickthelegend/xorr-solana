/**
 * One prediction market on the desktop (2026-11-13): the question and its odds on the left, the Yes/No ticket docked on
 * the right. The ticket is the phone's `OrderSheet` with `docked`, so a Yes or No goes through the same prepare, review,
 * sign and confirm steps. A market that cannot be traded here (the devnet preview, a resolved or closed market) says
 * why where the ticket would be, instead of offering a button that would fail.
 */
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { useAsync } from '@/data/useAsync';
import { Icon } from '@/design/Icon';
import { DEFAULT_AGENT } from '@/chat/agents';
import { useChatDrawer } from '@/chat/chatDrawer';
import { loadSnapshot, snapshotKey } from '@/trade/assetData';
import { usePredictionEligibility } from '@/trade/eligibility';
import { OrderSheet } from '@/trade/OrderSheet';
import { venueName } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
import { colors, setupRequired } from '@/ui';
import { Badge, Btn, Hoverable, Page, Panel, SkeletonRows, WEmpty, WError, WText } from '../kit';
import { wcolor, wradius, wspace } from '../theme';
import { SetupPanel, cents } from './WebPredict';

export function WebPredictMarket() {
  const p = useLocalSearchParams<{
    market: string;
    venue?: string;
    cluster?: string;
    side?: string;
  }>();
  return <MarketPage key={`${p.market}:${p.venue}:${p.cluster ?? ''}`} />;
}

function MarketPage() {
  const router = useRouter();
  const p = useLocalSearchParams<{
    market: string;
    venue?: string;
    cluster?: string;
    side?: string;
  }>();
  const venue = p.venue ?? 'pmamm';
  const { accepted } = usePredictionEligibility();
  const snap = useCachedAsync(
    snapshotKey('predict', venue, p.market, p.cluster, accepted),
    () => loadSnapshot('predict', venue, p.market, p.cluster, accepted),
    [],
  );
  const [side, setSide] = useState<'yes' | 'no' | 'lp-deposit' | 'lp-withdraw' | 'redeem-pair'>(p.side === 'no' ? 'no' : 'yes');
  const [n, setN] = useState(0);
  const ask = useChatDrawer((s) => s.ask);
  const s = snap.data;
  const evidence = useAsync(
    () =>
      s?.resolved && p.cluster ? xorrApi.evidence(p.market, p.cluster) : Promise.resolve(null),
    [s?.resolved, p.market, p.cluster],
  );
  const setup = snap.error ? setupRequired(snap.error) : null;
  const odds = s?.yes == null ? null : Math.max(0, Math.min(100, s.yes));

  return (
    <Page maxWidth={1320}>
      <Hoverable
        accessibilityRole="link"
        accessibilityLabel="All markets"
        onPress={() => router.navigate('/predict')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x1 + 2,
          alignSelf: 'flex-start',
          height: 26,
          paddingHorizontal: wspace.x2,
          marginLeft: -wspace.x2,
          borderRadius: wradius.chip,
        }}
      >
        <Icon name="back" size={13} color={colors.ink55} />
        <WText role="smallStrong" color={colors.ink55}>
          All markets
        </WText>
      </Hoverable>
      {setup ? (
        <SetupPanel
          names={setup.names}
          title="This market's source is not set up on this server"
          body="The server cannot read this market until the operator sets the value below. The rest of the app keeps working."
          onStatus={() => router.push('/service-status')}
        />
      ) : snap.error ? (
        <Panel>
          <WError error={snap.error} onRetry={snap.reload} label="Market" />
        </Panel>
      ) : (
        <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0, gap: wspace.x4 }}>
            <Panel>
              {snap.loading || !s ? (
                <SkeletonRows count={4} height={40} />
              ) : (
                <View style={{ gap: wspace.x4 }}>
                  <View style={{ flexDirection: 'row', gap: wspace.x2, flexWrap: 'wrap' }}>
                    <Badge label={venueName(venue)} tone="brand" />
                    {p.cluster === 'devnet' ? <Badge label="Devnet preview" tone="warn" /> : null}
                    {s.resolved ? (
                      <Badge label="Resolved" />
                    ) : !s.tradable ? (
                      <Badge label="Closed here" />
                    ) : (
                      <Badge label="Open" tone="live" />
                    )}
                  </View>
                  <WText
                    role="title"
                    accessibilityRole="header"
                    style={{ fontSize: 24, lineHeight: 30 }}
                  >
                    {s.asset.name}
                  </WText>
                  <WText role="body" color={colors.ink50}>
                    {s.stat}
                  </WText>
                  <View style={{ flexDirection: 'row', gap: wspace.x8, alignItems: 'flex-end' }}>
                    <View>
                      <WText role="display" figure="market">
                        {odds == null ? '—' : `${Math.round(odds)}%`}
                      </WText>
                      <WText role="small" color={colors.ink50}>
                        chance of Yes, from the Yes price
                      </WText>
                    </View>
                    <View style={{ flex: 1, gap: wspace.x2, paddingBottom: wspace.x1 }}>
                      <OutcomeBar label="Yes" value={s.yes} tone={colors.accent} />
                      <OutcomeBar label="No" value={s.no} tone={colors.ink65} />
                    </View>
                  </View>
                </View>
              )}
            </Panel>
            <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
              <Panel title="Market details" style={{ flex: 1 }}>
                {(s?.rows ?? []).length ? (
                  (s?.rows ?? []).map(([k, v]) => (
                    <View
                      key={k}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        height: 32,
                        alignItems: 'center',
                        borderBottomWidth: 1,
                        borderBottomColor: colors.hairline,
                      }}
                    >
                      <WText role="small" color={colors.ink50}>
                        {k}
                      </WText>
                      <WText role="num" figure="market">
                        {v}
                      </WText>
                    </View>
                  ))
                ) : (
                  <WText role="small" color={colors.ink45}>
                    {snap.loading ? ' ' : 'The venue reports no more detail for this market.'}
                  </WText>
                )}
              </Panel>
              <Panel title="How it settles" style={{ flex: 1 }}>
                <WText role="small" color={colors.ink55}>
                  {venue === 'pmamm'
                    ? 'Each Yes share pays 1 USDC if the market resolves Yes, each No share if it resolves No. Prices move with every trade on the pm-AMM.'
                    : 'Jupiter settles each event from its stated source. A winning share pays 1 USDC; claim it from your positions once it resolves.'}
                </WText>
                {s?.oracleNotice ? (
                  <WText role="small" color={colors.ink45} style={{ marginTop: wspace.x2 }}>
                    {s.oracleNotice}
                  </WText>
                ) : null}
                {evidence.data?.data?.[0] ? (
                  <Hoverable
                    accessibilityRole="link"
                    accessibilityLabel="Open the settlement transaction"
                    onPress={() => void Linking.openURL(evidence.data!.data[0]!.sourceUrl)}
                    style={{
                      marginTop: wspace.x2,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: wspace.x1 + 2,
                      alignSelf: 'flex-start',
                    }}
                  >
                    <WText role="smallStrong">{`Settled ${evidence.data.data[0]!.outcome}`}</WText>
                    <Icon name="external" size={12} color={colors.ink55} />
                  </Hoverable>
                ) : null}
              </Panel>
            </View>
          </View>
          <Panel flush style={{ width: 360, minHeight: 520 }}>
            <View
              style={{
                flexDirection: 'row',
                gap: wspace.x1 + 2,
                margin: wspace.x3,
                padding: 3,
                borderRadius: wradius.control,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.inputBorder,
              }}
            >
              {(['yes', 'no'] as const).map((sd) => {
                const on = side === sd;
                return (
                  <Hoverable
                    key={sd}
                    accessibilityRole="tab"
                    accessibilityLabel={`Buy ${sd === 'yes' ? 'Yes' : 'No'}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setSide(sd);
                      setN((x) => x + 1);
                    }}
                    hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                    style={{
                      flex: 1,
                      height: 32,
                      borderRadius: wradius.chip,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? colors.accent : 'transparent',
                    }}
                  >
                    <WText
                      role="bodyStrong"
                      figure="market"
                      color={on ? colors.accentInk : colors.ink55}
                    >
                      {`${sd === 'yes' ? 'Yes' : 'No'} ${cents(sd === 'yes' ? s?.yes : s?.no)}`}
                    </WText>
                  </Hoverable>
                );
              })}
            </View>
            {s && venue === 'pmamm' ? (
              <View style={{ gap: wspace.x1, flexDirection: 'row', flexWrap: 'wrap' }}>
                {([['lp-deposit', 'Add liquidity'], ['lp-withdraw', 'Withdraw LP'], ['redeem-pair', 'Redeem pairs']] as const)
                  .filter(([action]) => action !== 'lp-deposit' || s.tradable)
                  .map(([action, label]) => <Btn key={action} label={label} onPress={() => setSide(action)} />)}
              </View>
            ) : null}
            {snap.loading || !s ? (
              <SkeletonRows count={6} height={40} />
            ) : s.tradable || side === 'lp-withdraw' || side === 'redeem-pair' ? (
              <OrderSheet
                key={`${side}:${n}`}
                docked
                asset={s.asset}
                action={side}
                accepted={accepted}
                onClose={() => setN((x) => x + 1)}
              />
            ) : (
              <WEmpty
                icon="target"
                title={
                  s.resolved
                    ? 'This market has resolved'
                    : p.cluster === 'devnet'
                      ? 'Devnet preview: not tradable here'
                      : 'Trading is closed for this market'
                }
                body={
                  s.resolved
                    ? 'Winning shares can be claimed from your positions on the Predict page.'
                    : p.cluster === 'devnet'
                      ? 'The preview trades test mUSDC on devnet, and your wallet here trades mainnet. Mainnet XORR Markets are not live yet.'
                      : 'The venue is not accepting orders on it right now.'
                }
                action={{
                  label: 'Ask the agent about it',
                  icon: 'sparkle',
                  onPress: () =>
                    ask(DEFAULT_AGENT.name, `What do you make of the market "${s.asset.name}"?`),
                }}
              />
            )}
          </Panel>
        </View>
      )}
    </Page>
  );
}

function OutcomeBar({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | null | undefined;
  tone: string;
}) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
      <WText role="smallStrong" style={{ width: 28 }}>
        {label}
      </WText>
      <View
        style={{
          flex: 1,
          height: 8,
          borderRadius: 4,
          backgroundColor: colors.control,
          overflow: 'hidden',
        }}
      >
        <View style={{ width: `${v}%`, height: 8, borderRadius: 4, backgroundColor: tone }} />
      </View>
      <WText role="num" figure="market" style={{ width: 52, textAlign: 'right' }}>
        {cents(value)}
      </WText>
    </View>
  );
}
