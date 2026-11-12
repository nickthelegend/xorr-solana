import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/data/api';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useGoBack } from '@/nav/useGoBack';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import {
  Button,
  EmptyState,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Pill,
  PillRow,
  Row,
  Screen,
  Sparkline,
  Text,
  colors,
  price,
  space,
} from '@/ui';
import { OrderSheet } from '@/trade/OrderSheet';
import { usePredictionEligibility } from '@/trade/eligibility';
import { tradeApi, eligibilityHeaders } from '@/trade/api';
import { useMemePreferences } from '@/trade/storage';
import { venueName, type Asset, type Action, type Kind } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
type Snapshot = {
  asset: Asset;
  price: number | null;
  stat: string;
  tradable: boolean;
  pool?: string;
  safety?: string;
  resolved?: boolean;
  oracleNotice?: string;
};
export default function AssetPage() {
  const params = useLocalSearchParams<{
    kind?: string;
    venue?: string;
    market?: string;
    mint?: string;
    cluster?: string;
  }>();
  const kind = params.kind as Kind,
    market = params.market ?? params.mint ?? '',
    venue =
      params.venue ?? (kind === 'predict' ? 'pmamm' : kind === 'perps' ? 'phoenix' : 'jupiter');
  const { accepted, setAccepted } = usePredictionEligibility();
  const [order, setOrder] = useState<{
    action: Action;
    amount?: string;
    percent?: 25 | 50 | 100;
  }>();
  const [problem, setProblem] = useState('');
  const [chartWidth, setChartWidth] = useState(0);
  const back = useGoBack(),
    prefs = useMemePreferences();
  const valid = ['stocks', 'perps', 'predict', 'memes'].includes(kind) && !!market;
  const state = useAsync<Snapshot>(async () => {
    if (!valid) throw new Error('Choose an asset from Trade.');
    if (kind === 'stocks') {
      const row = (await system.xstocks()).rows.find((r) => r.symbol === market);
      if (!row) throw new Error('This stock is not listed.');
      return {
        asset: { kind, market, name: row.symbol, venue: 'jupiter' },
        price: row.price,
        stat: row.name,
        tradable: true,
      };
    }
    if (kind === 'memes') {
      const token = await memes.token(market),
        row = token.market;
      return {
        asset: { kind, market, name: row?.symbol ?? market, venue: 'jupiter' },
        price: row?.priceUsd ?? null,
        stat:
          row?.liquidityUsd == null
            ? 'Liquidity unavailable'
            : `Liquidity ${price(row.liquidityUsd)}`,
        pool: row?.pool ?? undefined,
        safety: token.safety
          ? `${token.safety.badge} · ${token.safety.warning}`
          : 'Safety unknown · evidence unavailable',
        tradable: true,
      };
    }
    if (kind === 'perps') {
      const row = (await shellApi.perps(venue)).markets.find((r) => r.market === market);
      if (!row) throw new Error('This market is not listed at the selected venue.');
      return {
        asset: { kind, market, name: row.market, venue, maxLeverage: row.maxLeverage },
        price: row.markPrice,
        stat: `Up to ${row.maxLeverage}× · ${venueName(venue)}`,
        tradable: true,
      };
    }
    if (venue === 'jupiter') {
      const r = await api.get<{
        marketId: string;
        title?: string;
        question?: string;
        status: string;
        tradable?: boolean;
        pricing?: { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
      }>(`/predict/jupiter/markets/${encodeURIComponent(market)}`, eligibilityHeaders(accepted));
      const yes = r.pricing?.buyYesPriceUsd,
        no = r.pricing?.buyNoPriceUsd;
      return {
        asset: { kind, market, name: r.title ?? r.question ?? r.marketId, venue },
        price: yes ?? null,
        stat: `YES ${yes == null ? 'unavailable' : `${(yes * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`} · NO ${no == null ? 'unavailable' : `${(no * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`}`,
        tradable: r.tradable === true,
      };
    }
    if (params.cluster) {
      if (!['devnet', 'mainnet-beta'].includes(params.cluster))
        throw new Error('Unknown market cluster.');
      const cluster = params.cluster as 'devnet' | 'mainnet-beta';
      const result = await xorrApi.markets(cluster),
        r = result.markets.find((m) => m.market === market);
      if (!r) throw new Error('This market is not a verified XORR market.');
      return {
        asset: { kind, market, name: r.name, venue, cluster },
        price: r.yesCents / 100,
        stat: `YES ${r.yesCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ · NO ${r.noCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ · Ends ${new Date(r.endTs * 1000).toUTCString()}`,
        tradable: cluster === 'mainnet-beta' && r.tradable,
        resolved: r.resolved,
        oracleNotice: result.oracleNotice,
      };
    }
    const r = await api.get<{
      name: string;
      yesCents: number;
      noCents: number;
      tradable: boolean;
      effectiveLiquidityUsdc: number;
    }>(`/predict/pmamm/markets/${encodeURIComponent(market)}`);
    return {
      asset: { kind, market, name: r.name, venue },
      price: r.yesCents / 100,
      stat: `YES ${r.yesCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ · NO ${r.noCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ · Liquidity ${price(r.effectiveLiquidityUsdc)}`,
      tradable: r.tradable,
    };
  }, [kind, market, venue, accepted, params.cluster]);
  const compliance = useAsync(
    () => (kind === 'predict' ? tradeApi.compliance(venue, accepted) : Promise.resolve(null)),
    [kind, venue, accepted],
  );
  const history = useAsync(async () => {
    if (!valid) return [];
    if (kind === 'stocks') return (await system.observed(market, 24)).points.map((p) => p.usd);
    if (kind === 'memes' && state.data?.pool && !state.loading)
      return (await memes.chart(state.data.pool)).candles.map((c) => c[4]!).filter(Number.isFinite);
    // Perps/prediction adapters expose spot prices, not historical series. Never synthesize a chart.
    return [];
  }, [kind, market, state.data?.pool, state.loading, valid]);
  useFreshOnReturn(state, history, compliance);
  const data = state.loading ? undefined : state.data;
  const canOrder =
    !!data?.tradable &&
    (kind !== 'predict' || (!compliance.loading && compliance.data?.allowed === true));
  return (
    <Screen>
      <HeaderBar
        onBack={back}
        title={
          <Text variant="screenTitle" numberOfLines={2}>
            {kind === 'predict' ? 'Prediction' : (data?.asset.name ?? 'Asset')}
          </Text>
        }
      />
      <ScrollView contentContainerStyle={{ gap: space.s20, paddingVertical: space.s20 }}>
        {state.error ? (
          <ErrorState error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <LoadingRows count={3} />
        ) : data ? (
          <>
            <View style={{ gap: space.s8 }}>
              {kind === 'predict' ? <Text variant="cardTitle">{data.asset.name}</Text> : null}
              <Text variant="screenTitle">
                {data.price == null
                  ? 'Price unavailable'
                  : kind === 'predict'
                    ? `${(data.price * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ YES`
                    : price(data.price)}
              </Text>
              <Text variant="secondary" color={colors.ink55}>
                {data.stat}
              </Text>
            </View>
            {history.error ? (
              <ErrorState error={history.error} onRetry={history.reload} />
            ) : history.loading ? (
              <LoadingRows count={2} />
            ) : (history.data?.length ?? 0) > 1 ? (
              <View
                accessibilityLabel="Observed price history"
                onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
              >
                {chartWidth > 0 ? (
                  <Sparkline data={history.data!} width={chartWidth} height={160} />
                ) : null}
                <Text variant="secondarySm">
                  {kind === 'stocks'
                    ? 'Observed prices · past 24 hours'
                    : 'GeckoTerminal · 5-minute closes'}
                </Text>
              </View>
            ) : (
              <EmptyState text="Price history is unavailable for this market." />
            )}
            {data.safety ? <Text variant="secondary">Safety · {data.safety}</Text> : null}
            <View style={{ flexDirection: 'row', gap: space.s12 }}>
              <Button
                style={{ flex: 1 }}
                label={kind === 'perps' ? 'Long' : kind === 'predict' ? 'Yes' : 'Buy'}
                disabled={!canOrder}
                onPress={() =>
                  setOrder({
                    action: kind === 'perps' ? 'long' : kind === 'predict' ? 'yes' : 'buy',
                  })
                }
              />
              <Button
                style={{ flex: 1 }}
                variant="secondary"
                label={kind === 'perps' ? 'Short' : kind === 'predict' ? 'No' : 'Sell'}
                disabled={!canOrder}
                onPress={() =>
                  setOrder({
                    action: kind === 'perps' ? 'short' : kind === 'predict' ? 'no' : 'sell',
                  })
                }
              />
            </View>
            {kind === 'memes' ? (
              <>
                <PillRow>
                  {prefs.presets.map((v, i) => (
                    <Pill
                      style={{ height: space.s44, minWidth: space.s44 }}
                      key={i}
                      label={`${v} SOL`}
                      onPress={() => setOrder({ action: 'buy', amount: v })}
                    />
                  ))}
                </PillRow>
                <Text variant="secondary">Sell your spendable balance</Text>
                <PillRow>
                  {([25, 50, 100] as const).map((p) => (
                    <Pill
                      style={{ height: space.s44, minWidth: space.s44 }}
                      key={p}
                      label={`Sell ${p}%`}
                      onPress={() => setOrder({ action: 'sell', percent: p })}
                    />
                  ))}
                </PillRow>
                <Button
                  label={
                    prefs.watchlist.includes(market) ? 'Remove from Watchlist' : 'Add to Watchlist'
                  }
                  variant="ghost"
                  disabled={!prefs.ready}
                  onPress={async () => {
                    try {
                      await prefs.toggle(market);
                    } catch {
                      setProblem('Watchlist could not be saved.');
                    }
                  }}
                />
                {prefs.error ? <ErrorState error={prefs.error} /> : null}
              </>
            ) : null}
            <Row title="Venue" value={venueName(data.asset.venue)} />
            {data.asset.cluster === 'devnet' ? (
              <Text variant="secondary">
                Devnet preview · test mUSDC. Mainnet creation is BLOCKED pending Nick’s funded
                creator wallet and approval.
              </Text>
            ) : null}
            {data.oracleNotice ? <Text variant="secondarySm">{data.oracleNotice}</Text> : null}
            {data.asset.cluster ? (
              data.resolved ? (
                <ResolutionEvidence market={market} cluster={data.asset.cluster} />
              ) : (
                <Text variant="secondarySm">
                  Resolution evidence will appear after the oracle observation and resolution
                  transaction are confirmed.
                </Text>
              )
            ) : null}
            {!data.tradable ? (
              <Text variant="secondary">This market is closed or is not currently tradable.</Text>
            ) : null}
          </>
        ) : null}
        {kind === 'predict' ? (
          <>
            {compliance.loading ? (
              <Text variant="secondary">Checking venue eligibility…</Text>
            ) : null}
            {compliance.error ? (
              <ErrorState error={compliance.error} onRetry={compliance.reload} />
            ) : compliance.data ? (
              <>
                <Text variant="secondary">{compliance.data.text}</Text>
                <Button
                  label="Venue terms and restrictions"
                  variant="ghost"
                  onPress={() => {
                    void Linking.openURL(compliance.data!.terms);
                  }}
                />
                {venue === 'jupiter' ? (
                  <Button
                    label={
                      accepted ? 'Withdraw eligibility acceptance' : 'I meet Jupiter’s requirements'
                    }
                    variant="secondary"
                    onPress={() => setAccepted(!accepted)}
                  />
                ) : null}
                {!compliance.data.allowed ? (
                  <Text variant="secondary">
                    Venue access is restricted or eligibility setup is required. Verified region and
                    acceptance are required for Jupiter.
                  </Text>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
        {problem ? <Text variant="secondary">{problem}</Text> : null}
      </ScrollView>
      {order && data ? (
        <OrderSheet
          asset={data.asset}
          action={order.action}
          initialAmount={order.amount}
          initialPercent={order.percent}
          accepted={accepted}
          onClose={() => setOrder(undefined)}
        />
      ) : null}
    </Screen>
  );
}
function ResolutionEvidence({ market, cluster }: { market: string; cluster: string }) {
  const [show, setShow] = useState(false);
  const state = useAsync(
    () => (show ? xorrApi.evidence(market, cluster) : Promise.resolve(null)),
    [market, cluster, show],
  );
  return (
    <View style={{ gap: space.s12 }}>
      <Button
        label={show ? 'Hide published evidence' : 'Read published evidence'}
        variant="ghost"
        onPress={() => setShow(!show)}
      />
      {show ? (
        state.error ? (
          <ErrorState error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <LoadingRows count={2} />
        ) : (
          state.data?.data.map((e, i) => (
            <View key={i} style={{ gap: space.s8 }}>
              <Text variant="secondary">
                {e.outcome.toUpperCase()} · Pyth ${e.price} ± {e.confidence} ·{' '}
                {new Date(e.publishTime * 1000).toUTCString()}
              </Text>
              <Button
                label="Confirmed resolution transaction"
                variant="ghost"
                onPress={() => {
                  void Linking.openURL(e.resolveTransaction);
                }}
              />
              <Text variant="secondarySm">Public proof, including signed Pyth update bytes:</Text>
              <Text variant="secondarySm" selectable>
                {JSON.stringify(e, null, 2)}
              </Text>
            </View>
          ))
        )
      ) : null}
    </View>
  );
}
