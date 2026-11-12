import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/data/api';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import {
  AssetMark,
  Button,
  DetailRow,
  EmptyState,
  HeaderBar,
  InfoButton,
  InfoSheet,
  InlineError,
  LoadingRows,
  MiniBadge,
  Press,
  Price,
  Screen,
  Sheet,
  SheetCard,
  Sparkline,
  Text,
  colors,
  compactMoney,
  percent,
  pnlTone,
  price,
  radius,
  size,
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
  /** 24h move in percent, where the venue reports one. */
  change?: number | null;
  stat: string;
  tradable: boolean;
  pool?: string;
  safety?: { badge: string; warning?: string };
  yes?: number | null;
  no?: number | null;
  rows?: [string, string][];
  resolved?: boolean;
  oracleNotice?: string;
};
const cents = (v: number | null | undefined) =>
  v == null ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;
const ACTIONS = ['buy', 'sell', 'long', 'short', 'yes', 'no'];

/** Keyed by market: opening another market on the same route starts clean, never with the last one's order open. */
export default function AssetRoute() {
  const p = useLocalSearchParams<{ kind?: string; venue?: string; market?: string; mint?: string; cluster?: string }>();
  return <AssetPage key={`${p.kind}:${p.venue}:${p.market ?? p.mint}:${p.cluster ?? ''}`} />;
}

function AssetPage() {
  const params = useLocalSearchParams<{
    kind?: string;
    venue?: string;
    market?: string;
    mint?: string;
    cluster?: string;
    action?: string;
  }>();
  const kind = params.kind as Kind,
    market = params.market ?? params.mint ?? '',
    venue = params.venue ?? (kind === 'predict' ? 'pmamm' : kind === 'perps' ? 'phoenix' : 'jupiter');
  const insets = useSafeAreaInsets();
  const { accepted, setAccepted } = usePredictionEligibility();
  const [order, setOrder] = useState<{ action: Action; amount?: string; percent?: 25 | 50 | 100 }>();
  const [sheet, setSheet] = useState<'info' | 'evidence'>();
  const [problem, setProblem] = useState('');
  const [chartWidth, setChartWidth] = useState(0);
  const [autoOpened, setAutoOpened] = useState(false);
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
        change: row.change24hPct,
        stat: row.name.replace(/\s*xStock$/i, ''),
        tradable: true,
        rows: [
          ['Sector', row.sector],
          ...(row.underlyingPrice == null
            ? []
            : ([['Share price', price(row.underlyingPrice)]] as [string, string][])),
          ['Liquidity', compactMoney(row.liquidityUsd)],
        ],
      };
    }
    if (kind === 'memes') {
      const token = await memes.token(market),
        row = token.market;
      return {
        asset: { kind, market, name: row?.symbol ?? market, venue: 'jupiter' },
        price: row?.priceUsd ?? null,
        stat: row?.name ?? `${market.slice(0, 4)}…${market.slice(-4)}`,
        pool: row?.pool ?? undefined,
        safety: token.safety
          ? { badge: token.safety.badge, warning: token.safety.warning }
          : { badge: 'Unknown', warning: 'Safety evidence unavailable.' },
        tradable: true,
        rows: [
          ['Market cap', compactMoney(row?.marketCapUsd)],
          ['Liquidity', compactMoney(row?.liquidityUsd)],
          ['Mint', `${market.slice(0, 4)}…${market.slice(-4)}`],
        ],
      };
    }
    if (kind === 'perps') {
      const [list, funding] = await Promise.all([
        shellApi.perps(venue),
        api
          .get<{ ratePercent: number | null; annualizedRatePercent: number | null; intervalSeconds: number }>(
            `/perps/${encodeURIComponent(venue)}/funding?market=${encodeURIComponent(market)}`,
          )
          .catch(() => null),
      ]);
      const row = list.markets.find((r) => r.market === market);
      if (!row) throw new Error('This market is not listed at the selected venue.');
      const fundingRow: [string, string][] =
        funding?.ratePercent == null
          ? [['Funding', 'Not reported']]
          : [
              [
                'Funding',
                `${funding.ratePercent.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}% / ${funding.intervalSeconds >= 3600 ? `${funding.intervalSeconds / 3600}h` : `${funding.intervalSeconds}s`}`,
              ],
              ...(funding.annualizedRatePercent == null
                ? []
                : ([['Funding, yearly', `${funding.annualizedRatePercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`]] as [string, string][])),
            ];
      return {
        asset: { kind, market, name: row.market, venue, maxLeverage: row.maxLeverage },
        price: row.markPrice,
        stat: `Perpetual · up to ${row.maxLeverage}×`,
        tradable: true,
        rows: [['Max leverage', `${row.maxLeverage}×`], ...fundingRow],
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
        yes: yes == null ? null : yes * 100,
        no: no == null ? null : no * 100,
        stat: r.status,
        tradable: r.tradable === true,
      };
    }
    if (params.cluster) {
      if (!['devnet', 'mainnet-beta'].includes(params.cluster)) throw new Error('Unknown market cluster.');
      const cluster = params.cluster as 'devnet' | 'mainnet-beta';
      const result = await xorrApi.markets(cluster),
        r = result.markets.find((m) => m.market === market);
      if (!r) throw new Error('This market is not a verified XORR market.');
      return {
        asset: { kind, market, name: r.name, venue, cluster },
        price: r.yesCents / 100,
        yes: r.yesCents,
        no: r.noCents,
        stat: r.resolved ? 'Resolved' : `Ends ${new Date(r.endTs * 1000).toUTCString().slice(5, 22)} UTC`,
        tradable: cluster === 'mainnet-beta' && r.tradable,
        resolved: r.resolved,
        oracleNotice: result.oracleNotice,
        rows: [
          ['Liquidity', `${r.effectiveLiquidityUsdc.toLocaleString('en-US')} ${cluster === 'devnet' ? 'mUSDC' : 'USDC'}`],
          ['Settles from', 'Pyth price'],
        ],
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
      yes: r.yesCents,
      no: r.noCents,
      stat: 'pm-AMM',
      tradable: r.tradable,
      rows: [['Liquidity', `${price(r.effectiveLiquidityUsdc)} USDC`]],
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
    if (kind === 'perps') {
      // The venue has no history endpoint; the spot reference series is real and labelled as spot.
      const base = market.replace(/[-/].*$/, '').toUpperCase();
      const r = await api
        .get<{ rows: number[][] }>(`/market/ohlc?symbol=${encodeURIComponent(base)}&days=30`)
        .catch(() => null);
      return (r?.rows ?? []).map((row) => row[4]!).filter(Number.isFinite);
    }
    // Prediction adapters expose prices, not historical series. Never synthesize a chart.
    return [];
  }, [kind, market, state.data?.pool, state.loading, valid]);
  useFreshOnReturn(state, history, compliance);
  const data = state.loading ? undefined : state.data;
  const canOrder =
    !!data?.tradable && (kind !== 'predict' || (!compliance.loading && compliance.data?.allowed === true));
  const logos = useLogos(kind === 'stocks' && data ? [data.asset.name] : []);
  const base = market.replace(/[-/].*$/, '');

  // A Yes / No tapped on a Trade card lands here with the order already open.
  const landing =
    !autoOpened && canOrder && params.action && ACTIONS.includes(params.action)
      ? (params.action as Action)
      : undefined;
  const openOrder = order ?? (landing ? { action: landing } : undefined);

  const buy: Action = kind === 'perps' ? 'long' : kind === 'predict' ? 'yes' : 'buy';
  const sell: Action = kind === 'perps' ? 'short' : kind === 'predict' ? 'no' : 'sell';
  const saved = prefs.watchlist.includes(market);

  return (
    <Screen>
      <HeaderBar
        onBack={back}
        title={
          kind === 'predict' ? null : (
            <Text variant="cardTitleLg" numberOfLines={1}>
              {data?.asset.name ?? ''}
            </Text>
          )
        }
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
            {kind === 'memes' ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={saved ? 'Remove from Watchlist' : 'Add to Watchlist'}
                accessibilityState={{ selected: saved }}
                disabled={!prefs.ready}
                hitHeight={size.hit}
                onPress={async () => {
                  try {
                    await prefs.toggle(market);
                  } catch {
                    setProblem('Watchlist could not be saved.');
                  }
                }}
              >
                <Icon name={saved ? 'starFilled' : 'star'} size={22} color={saved ? colors.rankFirst : colors.ink65} />
              </Press>
            ) : null}
            {kind === 'predict' || kind === 'perps' ? (
              <InfoButton onPress={() => setSheet('info')} accessibilityLabel="About this market" />
            ) : null}
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ gap: space.s20, paddingTop: space.s16, paddingBottom: space.s30 }}>
        {state.error ? (
          <InlineError error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <LoadingRows count={3} />
        ) : data ? (
          <>
            {kind === 'predict' ? (
              <View style={{ gap: space.s12 }}>
                <Text variant="titleLg">{data.asset.name}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                  <Text variant="secondary" color={colors.ink55}>
                    {venueName(data.asset.venue)} · {data.stat}
                  </Text>
                  {data.asset.cluster === 'devnet' ? <MiniBadge label="Devnet" tone="warn" /> : null}
                  {!data.tradable ? <MiniBadge label="Closed" /> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s8 }}>
                  <Text variant="priceLg" figure="market">
                    {data.yes == null ? '—' : `${Math.round(data.yes)}%`}
                  </Text>
                  <Text variant="body" color={colors.ink55}>
                    chance of Yes
                  </Text>
                </View>
              </View>
            ) : (
              <View style={{ gap: space.s6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
                  <AssetMark
                    gradient={assetGradient(kind === 'perps' ? base : data.asset.name)}
                    {...(kind === 'stocks'
                      ? logoProps(logos, data.asset.name)
                      : kind === 'perps'
                        ? perpLogoProps(logos, base)
                        : {})}
                    size={size.markSm}
                  />
                  <Text variant="secondary" color={colors.ink55} numberOfLines={1} style={{ flex: 1 }}>
                    {data.stat}
                  </Text>
                  {data.safety ? (
                    <MiniBadge
                      label={data.safety.badge}
                      tone={/danger|risk|high|warn|fail/i.test(data.safety.badge) ? 'warn' : 'neutral'}
                    />
                  ) : null}
                </View>
                <Text variant="priceLg" figure="market">
                  {data.price == null ? 'No price' : price(data.price)}
                </Text>
                {data.change != null ? (
                  <Price variant="delta" tone={pnlTone(data.change)}>
                    {`${percent(data.change)} today`}
                  </Price>
                ) : null}
              </View>
            )}
            {kind === 'stocks' || kind === 'memes' || (kind === 'perps' && (history.data?.length ?? 0) > 1) ? (
              history.error ? (
                <InlineError error={history.error} onRetry={history.reload} />
              ) : history.loading ? (
                <View style={{ height: 180, borderRadius: radius.tile, backgroundColor: colors.surface }} />
              ) : (history.data?.length ?? 0) > 1 ? (
                <View
                  accessibilityLabel="Price history"
                  onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
                  style={{ gap: space.s6 }}
                >
                  {chartWidth > 0 ? <Sparkline data={history.data!} width={chartWidth} height={180} /> : null}
                  <Text variant="footnote" color={colors.ink38}>
                    {kind === 'stocks' ? 'Past 24 hours' : kind === 'perps' ? 'Spot reference · 30 days' : '5-minute closes'}
                  </Text>
                </View>
              ) : (
                <EmptyState text="No price history yet." />
              )
            ) : null}
            {data.safety?.warning ? (
              <SheetCard padding={space.s14}>
                <Text variant="secondary" color={colors.ink70}>
                  {data.safety.warning}
                </Text>
              </SheetCard>
            ) : null}
            <View>
              {(data.rows ?? []).map(([label, value]) => (
                <DetailRow key={label} label={label} value={value} />
              ))}
              <DetailRow label="Venue" value={venueName(data.asset.venue)} />
              {data.asset.cluster && data.resolved ? (
                <DetailRow label="Resolution evidence" value="View" onPress={() => setSheet('evidence')} />
              ) : null}
            </View>
            {kind === 'predict' && compliance.data && !compliance.data.allowed ? (
              <SheetCard padding={space.s14} style={{ gap: space.s10 }}>
                <Text variant="rowPrimary">
                  {venue === 'jupiter' ? 'Confirm you can trade Jupiter events' : 'Not available in your region'}
                </Text>
                <Button label="Review requirements" variant="secondary" onPress={() => setSheet('info')} />
              </SheetCard>
            ) : null}
            {kind === 'predict' && data.asset.cluster === 'devnet' ? (
              <Text variant="footnote" color={colors.ink45} align="center">
                Devnet preview · trading opens on mainnet
              </Text>
            ) : null}
          </>
        ) : null}
        {compliance.error ? <InlineError error={compliance.error} onRetry={compliance.reload} /> : null}
        {prefs.error && kind === 'memes' ? <InlineError error={prefs.error} /> : null}
        {problem ? (
          <Text variant="secondary" color={colors.down}>
            {problem}
          </Text>
        ) : null}
      </ScrollView>
      {data ? (
        <View
          style={{
            flexDirection: 'row',
            gap: space.s10,
            paddingTop: space.s10,
            paddingBottom: Math.max(insets.bottom - space.s10, space.s4),
          }}
        >
          {kind === 'predict' ? (
            <>
              <Outcome side="yes" value={data.yes} disabled={!canOrder} onPress={() => {
                  setAutoOpened(true);
                  setOrder({ action: 'yes' });
                }} />
              <Outcome side="no" value={data.no} disabled={!canOrder} onPress={() => setOrder({ action: 'no' })} />
            </>
          ) : (
            <>
              <Button
                style={{ flex: 1 }}
                label={kind === 'perps' ? 'Long' : 'Buy'}
                disabled={!canOrder}
                onPress={() => setOrder({ action: buy })}
              />
              <Button
                style={{ flex: 1 }}
                variant="secondary"
                label={kind === 'perps' ? 'Short' : 'Sell'}
                disabled={!canOrder}
                onPress={() => setOrder({ action: sell })}
              />
            </>
          )}
        </View>
      ) : null}
      {sheet === 'info' ? (
        <InfoSheet
          title={kind === 'predict' ? 'About this market' : 'About this perp'}
          lines={[
            kind === 'perps'
              ? 'XORR compares every live Solana perps venue for your size and shows the best one first. You can switch venue on the order sheet.'
              : null,
            data?.asset.cluster === 'devnet'
              ? 'This is a devnet preview using test mUSDC. Mainnet XORR Markets are not live yet.'
              : null,
            data?.oracleNotice,
            data?.asset.cluster && !data.resolved
              ? 'Resolution evidence appears after the oracle observation and resolution transaction confirm.'
              : null,
            compliance.data?.text,
            kind === 'predict' && compliance.data && !compliance.data.allowed && venue === 'jupiter'
              ? 'Jupiter requires a verified region and your confirmation before trading.'
              : null,
          ]}
          onClose={() => setSheet(undefined)}
        >
          {compliance.data ? (
            <Button
              label="Venue terms and restrictions"
              variant="ghost"
              onPress={() => {
                void Linking.openURL(compliance.data!.terms);
              }}
            />
          ) : null}
          {kind === 'predict' && venue === 'jupiter' ? (
            <Button
              label={accepted ? 'Withdraw my eligibility confirmation' : 'I meet Jupiter’s requirements'}
              variant={accepted ? 'ghost' : 'primary'}
              onPress={() => setAccepted(!accepted)}
            />
          ) : null}
        </InfoSheet>
      ) : null}
      {sheet === 'evidence' && data?.asset.cluster ? (
        <ResolutionEvidence market={market} cluster={data.asset.cluster} onClose={() => setSheet(undefined)} />
      ) : null}
      {openOrder && data ? (
        <OrderSheet
          asset={data.asset}
          action={openOrder.action}
          initialAmount={openOrder.amount}
          initialPercent={openOrder.percent}
          accepted={accepted}
          onClose={() => {
            setAutoOpened(true);
            setOrder(undefined);
          }}
        />
      ) : null}
    </Screen>
  );
}

function Outcome({
  side,
  value,
  onPress,
  disabled,
}: {
  side: 'yes' | 'no';
  value?: number | null;
  onPress: () => void;
  disabled?: boolean;
}) {
  const yes = side === 'yes';
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`Buy ${yes ? 'Yes' : 'No'} at ${cents(value)}`}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        height: 54,
        borderRadius: radius.full,
        backgroundColor: yes ? colors.upBg : colors.downBg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text variant="button" color={yes ? colors.up : colors.down} figure="market">
        {yes ? 'Yes' : 'No'} {cents(value)}
      </Text>
    </Press>
  );
}

function ResolutionEvidence({
  market,
  cluster,
  onClose,
}: {
  market: string;
  cluster: string;
  onClose: () => void;
}) {
  const state = useAsync(() => xorrApi.evidence(market, cluster), [market, cluster]);
  return (
    <Sheet title="Resolution evidence" subtitle="Published proof, including signed Pyth update bytes" onClose={onClose}>
      {state.error ? (
        <InlineError error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={2} />
      ) : (
        state.data?.data.map((e, i) => (
          <View key={i} style={{ gap: space.s4 }}>
            <DetailRow label="Outcome" value={e.outcome.toUpperCase()} />
            <DetailRow label="Pyth price" value={`$${e.price} ± ${e.confidence}`} />
            <DetailRow label="Published" value={new Date(e.publishTime * 1000).toUTCString().slice(5, 25)} />
            <DetailRow
              label="Resolution transaction"
              value="Open"
              onPress={() => {
                void Linking.openURL(e.resolveTransaction);
              }}
            />
            <Text variant="footnote" color={colors.ink45} selectable>
              {JSON.stringify(e, null, 2)}
            </Text>
          </View>
        ))
      )}
    </Sheet>
  );
}
