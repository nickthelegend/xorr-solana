import React, { useState } from 'react';
import { toast } from '@/ui/Toast';
import { Linking, ScrollView, View } from 'react-native';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { PriceChart } from '@/trade/PriceChart';
import { loadSnapshot, snapshotKey, type Snapshot } from '@/trade/assetData';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import {
  AssetMark,
  Button,
  DetailRow,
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
  Text,
  colors,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
  Money,
  StatStrip,
} from '@/ui';
import { OrderSheet } from '@/trade/OrderSheet';
import { usePredictionEligibility } from '@/trade/eligibility';
import { tradeApi } from '@/trade/api';
import { useMemePreferences } from '@/trade/storage';
import { useWatchlist } from '@/watch/watchlist';
import { alertSymbol } from '@/watch/quickAlert';
import { venueName, type Action, type Kind } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
import { useDesktop } from '@/desktop/useDesktop';
import { marketHref } from '@/web/routes';

const cents = (v: number | null | undefined) =>
  v == null ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;
const ACTIONS = ['buy', 'sell', 'long', 'short', 'yes', 'no'];

/** How far from the left edge a back swipe may start on a market screen, in points. */
const EDGE_SWIPE = 32;

export default function AssetRoute() {
  const p = useLocalSearchParams<{
    kind?: string;
    venue?: string;
    market?: string;
    mint?: string;
    cluster?: string;
  }>();
  const desktop = useDesktop();
  // The desktop has one page per market (the terminal, or a prediction market's page): every link here lands there.
  if (desktop && p.kind && (p.market ?? p.mint))
    return (
      <Redirect
        href={marketHref({
          kind: p.kind as Kind,
          market: (p.market ?? p.mint)!,
          venue: p.venue ?? (p.kind === 'perps' ? 'phoenix' : p.kind === 'predict' ? 'pmamm' : 'jupiter'),
          cluster: p.cluster,
        })}
      />
    );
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
    seedPrice?: string;
    seedSub?: string;
    seedImage?: string;
  }>();
  const kind = params.kind as Kind,
    market = params.market ?? params.mint ?? '',
    venue =
      params.venue ?? (kind === 'predict' ? 'pmamm' : kind === 'perps' ? 'phoenix' : 'jupiter');
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { accepted, setAccepted } = usePredictionEligibility();
  const [order, setOrder] = useState<{
    action: Action;
    amount?: string;
    percent?: 25 | 50 | 100;
  }>();
  const [sheet, setSheet] = useState<'info' | 'evidence' | 'safety'>();
  const [problem, setProblem] = useState('');
  const [autoOpened, setAutoOpened] = useState(false);
  const back = useGoBack(),
    prefs = useMemePreferences();
  const state = useCachedAsync<Snapshot>(
    snapshotKey(kind, venue, market, params.cluster, accepted),
    () => loadSnapshot(kind, venue, market, params.cluster, accepted),
    [],
  );
  const compliance = useAsync(
    () => (kind === 'predict' ? tradeApi.compliance(venue, accepted) : Promise.resolve(null)),
    [kind, venue, accepted],
  );
  useFreshOnReturn(state, compliance);
  const data = state.data;
  const canOrder =
    !!data?.tradable &&
    (kind !== 'predict' || (!compliance.loading && compliance.data?.allowed === true));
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
  const saved = useWatchlist((w) => w.items.some((x) => x.kind === kind && x.market === market));
  const watchReady = useWatchlist((w) => w.loaded);

  return (
    <Screen>
      {/*
        iOS 26 lets a rightward drag anywhere on a pushed screen go back. Here a drag across the chart reads its candles
        (hold, then drag), so going back by swipe starts from the left edge on this screen, as it did before iOS 26.
      */}
      <Stack.Screen options={{ gestureResponseDistance: { end: EDGE_SWIPE } }} />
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
            {kind !== 'predict' ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={saved ? 'Remove from Watchlist' : 'Add to Watchlist'}
                accessibilityState={{ selected: saved }}
                disabled={!watchReady}
                hitHeight={size.hit}
                onPress={async () => {
                  try {
                    const on = await useWatchlist.getState().toggle({
                      kind,
                      market,
                      venue,
                      name: (data?.asset.name ?? market).slice(0, 80),
                    });
                    toast.success(on ? 'Added to Watchlist' : 'Removed from Watchlist', data?.asset.name);
                  } catch {
                    setProblem('Watchlist could not be saved.');
                  }
                }}
              >
                <Icon
                  name={saved ? 'starFilled' : 'star'}
                  size={22}
                  color={saved ? colors.rankFirst : colors.ink65}
                />
              </Press>
            ) : null}
            {kind === 'stocks' || kind === 'perps' ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel="Set a price alert"
                hitHeight={size.hit}
                onPress={() =>
                  router.push({
                    pathname: '/alerts/new',
                    params: { symbol: alertSymbol({ kind, market }) ?? market },
                  })
                }
              >
                <Icon name="bell" size={21} color={colors.ink65} />
              </Press>
            ) : null}
            {kind === 'predict' || kind === 'perps' ? (
              <InfoButton onPress={() => setSheet('info')} accessibilityLabel="About this market" />
            ) : null}
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={{ gap: space.s20, paddingTop: space.s16, paddingBottom: space.s30 }}
      >
        {state.error ? (
          <InlineError error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <View style={{ gap: space.s6 }}>
            <Text variant="secondary" color={colors.ink55}>
              {params.seedSub ?? ' '}
            </Text>
            <Text variant="priceLg" figure="market">
              {params.seedPrice ? price(+params.seedPrice) : ' '}
            </Text>
            <View
              style={{
                height: 230,
                borderRadius: radius.tile,
                backgroundColor: colors.surface,
                marginTop: space.s14,
              }}
            />
          </View>
        ) : data ? (
          <>
            {kind === 'predict' ? (
              <View style={{ gap: space.s12 }}>
                <Text variant="titleLg">{data.asset.name}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                  <Text variant="secondary" color={colors.ink55}>
                    {venueName(data.asset.venue)} · {data.stat}
                  </Text>
                  {data.asset.cluster === 'devnet' ? (
                    <MiniBadge label="Devnet" tone="warn" />
                  ) : null}
                  {venue === 'world' ? (
                    <MiniBadge label="View only" />
                  ) : !data.tradable ? (
                    <MiniBadge label="Closed" />
                  ) : null}
                </View>
                {venue === 'world' ? null : (
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s8 }}>
                  <Text variant="priceLg" figure="market">
                    {data.yes == null ? '—' : `${Math.round(data.yes)}%`}
                  </Text>
                  <Text variant="body" color={colors.ink55}>
                    chance of Yes
                  </Text>
                </View>
                )}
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
                        : { uri: params.seedImage ?? null })}
                    size={size.markSm}
                  />
                  <Text
                    variant="secondary"
                    color={colors.ink55}
                    numberOfLines={1}
                    style={{ flex: 1 }}
                  >
                    {data.stat}
                  </Text>
                  {data.safety ? (
                    <MiniBadge
                      label={data.safety.badge}
                      tone={
                        /danger|risk|high|warn|fail/i.test(data.safety.badge) ? 'warn' : 'neutral'
                      }
                    />
                  ) : null}
                </View>
                {data.price == null ? (
                  <Text variant="priceLg" figure="market">
                    No price
                  </Text>
                ) : (
                  <Money text={price(data.price)} variant="heroAmount" />
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                  {data.change != null ? (
                    <View
                      style={{
                        paddingHorizontal: space.s6,
                        paddingVertical: space.s2,
                        borderRadius: radius.glyph,
                        backgroundColor:
                          pnlTone(data.change, 1) === 'up'
                            ? colors.upBg
                            : pnlTone(data.change, 1) === 'down'
                              ? colors.downBg
                              : colors.neutralBg,
                      }}
                    >
                      <Price variant="delta" tone={pnlTone(data.change, 1)}>
                        {`${percent(data.change)} 24h`}
                      </Price>
                    </View>
                  ) : null}
                  {kind === 'perps' ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, flexShrink: 1 }}>
                      <View style={{ width: 6, height: 6, borderRadius: radius.full, backgroundColor: colors.up }} />
                      <Text variant="secondarySm" color={colors.ink55} numberOfLines={1}>
                        {`Mark price · live from ${venueName(data.asset.venue)}`}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            )}
            {kind !== 'predict' && (kind !== 'memes' || data.pool) ? (
              <View style={{ padding: space.s12, borderRadius: radius.tile, backgroundColor: colors.card }}>
              <PriceChart
                kind={kind}
                symbol={
                  kind === 'memes' ? data.pool! : kind === 'perps' ? base.toUpperCase() : market
                }
                caption={
                  kind === 'perps'
                    ? 'Spot reference price'
                    : kind === 'memes'
                      ? 'Pool trades · GeckoTerminal'
                      : undefined
                }
              />
              </View>
            ) : null}
            {/* The market's facts in one card under the price; safety and evidence keep their rows, they open sheets. */}
            <StatStrip
              items={[
                ...(data.rows ?? []).map(([label, value]) => ({ label: label.replace(/^Funding, yearly$/, 'Funding /yr'), value })),
                { label: 'Venue', value: venueName(data.asset.venue) },
              ]}
            />
            <View>
              {data.safety ? (
                <DetailRow
                  label="Safety"
                  value={data.safety.badge}
                  info={data.safety.warning ? () => setSheet('safety') : undefined}
                />
              ) : null}
              {data.asset.cluster && data.resolved ? (
                <DetailRow
                  label="Resolution evidence"
                  value="View"
                  onPress={() => setSheet('evidence')}
                />
              ) : null}
            </View>
            {kind === 'predict' && compliance.data && !compliance.data.allowed ? (
              <SheetCard padding={space.s14} style={{ gap: space.s10 }}>
                <Text variant="rowPrimary">
                  {venue === 'jupiter'
                    ? 'Confirm you can trade Jupiter events'
                    : 'Not available in your region'}
                </Text>
                <Button
                  label="Review requirements"
                  variant="secondary"
                  onPress={() => setSheet('info')}
                />
              </SheetCard>
            ) : null}
            {kind === 'predict' && data.asset.cluster === 'devnet' ? (
              <Text variant="footnote" color={colors.ink45} align="center">
                Devnet preview · trading opens on mainnet
              </Text>
            ) : null}
          </>
        ) : null}
        {compliance.error ? (
          <InlineError error={compliance.error} onRetry={compliance.reload} />
        ) : null}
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
          {kind === 'predict' && venue === 'world' ? (
            // World fills come from its own service: the way to trade is its site, said as the one action here.
            <Button
              style={{ flex: 1 }}
              variant="secondary"
              label="Trade on world.xyz"
              onPress={() => {
                void Linking.openURL('https://world.xyz');
              }}
            />
          ) : kind === 'predict' ? (
            <>
              <Outcome
                side="yes"
                value={data.yes}
                disabled={!canOrder}
                onPress={() => {
                  setAutoOpened(true);
                  setOrder({ action: 'yes' });
                }}
              />
              <Outcome
                side="no"
                value={data.no}
                disabled={!canOrder}
                onPress={() => setOrder({ action: 'no' })}
              />
            </>
          ) : (
            <>
              <Button
                style={{ flex: 1 }}
                variant="long"
                label={kind === 'perps' ? 'Long' : 'Buy'}
                disabled={!canOrder}
                onPress={() => setOrder({ action: buy })}
              />
              <Button
                style={{ flex: 1 }}
                variant="short"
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
              label={
                accepted ? 'Withdraw my eligibility confirmation' : 'I meet Jupiter’s requirements'
              }
              variant={accepted ? 'ghost' : 'primary'}
              onPress={() => setAccepted(!accepted)}
            />
          ) : null}
        </InfoSheet>
      ) : null}
      {sheet === 'safety' && data?.safety ? (
        <InfoSheet
          title={`Safety · ${data.safety.badge}`}
          lines={[data.safety.warning]}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet === 'evidence' && data?.asset.cluster ? (
        <ResolutionEvidence
          market={market}
          cluster={data.asset.cluster}
          onClose={() => setSheet(undefined)}
        />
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
    <Sheet
      title="Resolution evidence"
      subtitle="Published proof, including signed Pyth update bytes"
      onClose={onClose}
    >
      {state.error ? (
        <InlineError error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={2} />
      ) : (
        state.data?.data.map((e, i) => (
          <View key={i} style={{ gap: space.s4 }}>
            <DetailRow label="Outcome" value={e.outcome.toUpperCase()} />
            <DetailRow label="Pyth price" value={`$${e.price} ± ${e.confidence}`} />
            <DetailRow
              label="Published"
              value={new Date(e.publishTime * 1000).toUTCString().slice(5, 25)}
            />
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
