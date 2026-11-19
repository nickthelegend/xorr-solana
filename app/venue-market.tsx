import React, { useState } from 'react';
import { toast } from '@/ui/Toast';
import { Linking, ScrollView, View } from 'react-native';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { PriceChart } from '@/trade/PriceChart';
import { loadSnapshot, snapshotKey, type Snapshot } from '@/trade/assetData';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { useGoBack } from '@/nav/useGoBack';
import {
  AssetMark,
  Button,
  DOCK_CLEARANCE,
  DetailRow,
  Dock,
  EmptyLine,
  ListRow,
  InfoSheet,
  InlineError,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  Panel,
  PanelRow,
  Press,
  Price,
  Screen,
  StatPair,
  StatPanel,
  Sheet,
  Text,
  TextTabs,
  colors,
  compactMoney,
  divider,
  percent,
  price,
  radius,
  size,
  space,
} from '@/ui';
import { tinyPrice } from '@/format';
import { me } from '@/data/me';
import { useStore } from '@/state/store';
import {
  AssetIdentity,
  AuditTab,
  CallsTab,
  DayMove,
  HeaderIcon,
  MemeIdentity,
  PerpPositionRow,
  PositionRow,
  StockAbout,
  VenuesTab,
  holdersLine,
  shareMarket,
  useHolding,
  useOwnFills,
  usePerpPosition,
} from '@/trade/AssetDetail';
import { OrderSheet } from '@/trade/OrderSheet';
import { usePredictionEligibility } from '@/trade/eligibility';
import { PredictMarketView } from '@/predict/PredictMarketView';
import { tradeApi } from '@/trade/api';
import { useMemePreferences } from '@/trade/storage';
import { useWatchlist } from '@/watch/watchlist';
import { alertSymbol } from '@/watch/quickAlert';
import { venueName, type Action, type Kind } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
import { useDesktop } from '@/desktop/useDesktop';
import { marketHref } from '@/web/routes';
import { VenueName } from '@/ui/VenueLogo';
import { Rise } from '@/ui/Rise';
import { TabFade } from '@/ui/TabFade';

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

  const fills = useOwnFills(kind, market);
  const symbolForHolding = kind === 'memes' ? (data?.meme?.symbol ?? '') : market;
  const holding = useHolding(kind === 'memes' ? 'memes' : 'stocks', symbolForHolding, market);
  const held = (kind === 'stocks' || kind === 'memes') && !!holding;
  const perpPosition = usePerpPosition(venue, market);
  const [tab, setTab] = useState<string>(kind === 'memes' ? 'audit' : kind === 'predict' ? 'rules' : 'overview');
  const [rangeMove, setRangeMove] = useState<{ text: string | null; tone: 'up' | 'down' | 'neutral' }>({ text: null, tone: 'neutral' });
  const onMove = React.useCallback((text: string | null, tone: 'up' | 'down' | 'neutral') => setRangeMove({ text, tone }), []);
  const findCrew = () => router.push('/crew');
  const name = data?.asset.name ?? market;
  const mark =
    kind === 'memes' || kind === 'predict' ? null : (
      <AssetMark
        gradient={assetGradient(kind === 'perps' ? base : name)}
        {...(kind === 'stocks' ? logoProps(logos, name) : perpLogoProps(logos, base))}
        size={28}
      />
    );

  return (
    <Screen>
      {/*
        iOS 26 lets a rightward drag anywhere on a pushed screen go back. Here a drag across the chart reads its candles
        (hold, then drag), so going back by swipe starts from the left edge on this screen, as it did before iOS 26.
      */}
      <Stack.Screen options={{ gestureResponseDistance: { end: EDGE_SWIPE } }} />
      {/* G2c, the asset header: back, the logo with the symbol over its name, then star, alert and share. */}
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <HeaderIcon name="back" label="Back" onPress={back} testID="asset-back" />
        <View style={{ flex: 1, minWidth: 0 }}>
          {mark ? (
            <AssetIdentity
              mark={mark}
              symbol={kind === 'perps' ? `${base}-PERP` : name}
              name={kind === 'perps' ? 'Perpetual' : (data?.stock?.company ?? data?.stat ?? '')}
            />
          ) : null}
        </View>
        {kind !== 'predict' ? (
          <HeaderIcon
            testID="asset-star"
            name={saved ? 'starFilled' : 'star'}
            active={saved}
            label={saved ? 'Remove from Watchlist' : 'Add to Watchlist'}
            disabled={!watchReady}
            onPress={async () => {
              try {
                const on = await useWatchlist.getState().toggle({ kind, market, venue, name: name.slice(0, 80) });
                toast.success(on ? 'Added to Watchlist' : 'Removed from Watchlist', name);
              } catch {
                setProblem('Watchlist could not be saved.');
              }
            }}
          />
        ) : null}
        {kind === 'stocks' || kind === 'perps' ? (
          <HeaderIcon
            name="bell"
            label="Set a price alert"
            onPress={() =>
              router.push({ pathname: '/alerts/new', params: { symbol: alertSymbol({ kind, market }) ?? market } })
            }
          />
        ) : null}
        {kind !== 'perps' ? (
          <HeaderIcon
            name="external"
            label="Share"
            onPress={() =>
              shareMarket(
                kind === 'predict'
                  ? `${name}${data?.yes != null ? ` \u00B7 ${Math.round(data.yes)}% chance` : ''} on XORR`
                  : `${kind === 'memes' ? (data?.meme?.name ?? name) : name}${data?.price != null ? ` ${kind === 'memes' ? tinyPrice(data.price) : price(data.price)}` : ''} on XORR`,
              )
            }
          />
        ) : null}
        {kind === 'predict' || kind === 'perps' ? (
          <HeaderIcon name="more" label="About this market" onPress={() => setSheet('info')} />
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingTop: space.s8, paddingBottom: DOCK_CLEARANCE }}>
        {state.error ? (
          <NoticeRow text={'This market didn\u2019t load'} onAction={state.reload} />
        ) : state.loading ? (
          <View style={{ gap: space.s6 }}>
            <Text variant="displayM" figure="market">
              {params.seedPrice ? price(+params.seedPrice) : ' '}
            </Text>
            <Text variant="meta">{params.seedSub ?? ' '}</Text>
            <View style={{ height: 240, borderRadius: radius.tile, backgroundColor: colors.surfaceAlt, marginTop: space.s14 }} />
          </View>
        ) : data ? (
          <>
            {kind === 'predict' ? (
              <>
                {/* §7, Polymarket's market page: status line, title, the outcomes, the chance chart and the agent card. */}
                <PredictMarketView
                  data={data}
                  venue={venue}
                  market={market}
                  onOpenOutcome={(next, title, side) =>
                    router.push({
                      pathname: '/venue-market',
                      params: { kind: 'predict', venue, market: next, ...(side ? { action: side } : {}), seedSub: title },
                    })
                  }
                />
                {data.book ? <BookTable book={data.book} venue={venueName(data.asset.venue)} /> : null}
                {compliance.data && !compliance.data.allowed ? (
                  <NoticeRow
                    text={venue === 'jupiter' ? 'Confirm you can trade Jupiter events' : 'Not available in your region'}
                    action="Review"
                    onAction={() => setSheet('info')}
                  />
                ) : null}
                {data.asset.cluster === 'devnet' ? <NoticeRow text="Devnet preview · trading opens on mainnet" /> : null}
                <TextTabs
                  options={[
                    { value: 'rules', label: 'Rules' },
                    { value: 'activity', label: 'Activity' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                {tab === 'activity' ? (
                  <PredictActivity market={market} />
                ) : (
                  <View>
                    {(data.rows ?? []).map(([label, value]) => (
                      <DetailRow key={label} label={label} value={value} />
                    ))}
                    <DetailRow label="Venue" value={venueName(data.asset.venue)} />
                    {data.asset.cluster && data.resolved ? (
                      <DetailRow label="Resolution evidence" value="View" onPress={() => setSheet('evidence')} />
                    ) : null}
                    {data.oracleNotice ? (
                      <Text variant="meta" style={{ paddingTop: space.s12 }}>
                        {data.oracleNotice}
                      </Text>
                    ) : null}
                  </View>
                )}
              </>
            ) : kind === 'stocks' ? (
              <>
                {/* §3 block 2: the token's price and day on the left, the real share price on the right. */}
                <Rise index={0} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s12 }}>
                  <View style={{ flex: 1, gap: space.s2 }}>
                    <Price variant="displayM" figure="market" numberOfLines={1} adjustsFontSizeToFit>
                      {data.price == null ? '\u2014' : price(data.price)}
                    </Price>
                    <DayMove price={data.price} pct={data.change} />
                    {rangeMove.text ? <Text variant="meta">{rangeMove.text}</Text> : null}
                  </View>
                  {data.stock?.sharePrice != null ? (
                    <View style={{ alignItems: 'flex-end', gap: space.s2, paddingTop: space.s6 }}>
                      <Text variant="label">Share price</Text>
                      <Price variant="rowValue" figure="market">
                        {price(data.stock.sharePrice)}
                      </Price>
                      {data.price ? (
                        <Text variant="meta">{`${percent(((data.stock.sharePrice - data.price) / data.price) * 100)} vs token`}</Text>
                      ) : null}
                    </View>
                  ) : null}
                </Rise>
                <PriceChart kind="stocks" symbol={market} height={260} bleed fills={fills} onMove={onMove} />
                {holding ? <PositionRow holding={holding} symbol={market} /> : null}
                <TextTabs
                  options={[
                    { value: 'overview', label: 'Overview' },
                    { value: 'calls', label: 'Calls' },
                    { value: 'about', label: 'About' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                {/* A new tab's content fades in (`<TabFade>`); the prices in it still snap. */}
                <TabFade tab={tab}>
                  {tab === 'calls' ? (
                    <CallsTab kind="stocks" market={market} onFindCrew={findCrew} />
                  ) : tab === 'about' ? (
                    <StockAbout symbol={market} company={data.stock?.company ?? data.stat} sector={data.stock?.sector ?? '\u2014'} />
                  ) : (
                    // Sanctum's detail layout (2026-11-19): two figures as stat cards, then the profile as one grey card.
                    <View style={{ gap: space.s10 }}>
                      <StatPair>
                        <StatPanel
                          label="24h move"
                          value={data.change != null ? percent(data.change) : '\u2014'}
                          tone={data.change == null ? 'muted' : data.change >= 0 ? 'up' : 'down'}
                          caption={`${market} on Solana`}
                        />
                        <StatPanel
                          label="Liquidity"
                          value={data.stock?.liquidity != null ? compactMoney(data.stock.liquidity) : '\u2014'}
                          caption={`Pool depth \u00B7 ${venueName(data.asset.venue)}`}
                        />
                      </StatPair>
                      <Panel
                        title={data.stock?.company ?? data.stat ?? market}
                        sub="Profile"
                        mark={
                          <AssetMark gradient={assetGradient(name)} {...logoProps(logos, name)} size={32} />
                        }
                      >
                        <PanelRow label="Sector" value={data.stock?.sector ?? '\u2014'} />
                        <PanelRow
                          label="Share price"
                          value={data.stock?.sharePrice != null ? price(data.stock.sharePrice) : '\u2014'}
                        />
                        {data.stock?.sharePrice != null && data.price ? (
                          <PanelRow
                            label="Share vs token"
                            value={percent(((data.stock.sharePrice - data.price) / data.price) * 100)}
                          />
                        ) : null}
                        <PanelRow label="Venue" value={<VenueName venue={data.asset.venue} name={venueName(data.asset.venue)} />} />
                        <PanelRow label="Company" value="About" onPress={() => setTab('about')} />
                      </Panel>
                    </View>
                  )}
                </TabFade>
              </>
            ) : kind === 'perps' ? (
              <>
                {/* §4 block 2, Hyperliquid's top: the mark and the leverage, funding on the right. */}
                <Rise index={0} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s12 }}>
                  <View style={{ flex: 1, gap: space.s6 }}>
                    <Price variant="displayM" figure="market" numberOfLines={1} adjustsFontSizeToFit>
                      {data.price == null ? '\u2014' : price(data.price)}
                    </Price>
                    {rangeMove.text ? <Text variant="meta">{`Spot ${rangeMove.text}`}</Text> : null}
                    <View style={{ alignSelf: 'flex-start' }}>
                      <MiniBadge label={`Up to ${data.asset.maxLeverage ?? '\u2014'}\u00D7`} />
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: space.s8, paddingTop: space.s4 }}>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="label">Funding</Text>
                      <Text variant="rowValue" figure="market">
                        {data.funding
                          ? `${data.funding.ratePercent.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}%/${data.funding.interval}`
                          : 'Not reported'}
                      </Text>
                    </View>
                    {data.funding?.yearlyPercent != null ? (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text variant="label">Yearly</Text>
                        <Text variant="rowValue" figure="market">
                          {`${data.funding.yearlyPercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Rise>
                <PriceChart kind="perps" symbol={base.toUpperCase()} height={240} bleed fills={fills} onMove={onMove} caption="Spot reference price" />
                {perpPosition ? (
                  <PerpPositionRow side={perpPosition.side} pnl={perpPosition.unrealizedPnlUsd} venue={venue} />
                ) : null}
                <TextTabs
                  options={[
                    { value: 'overview', label: 'Overview' },
                    { value: 'venues', label: 'Venues' },
                    { value: 'calls', label: 'Calls' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                <TabFade tab={tab}>
                  {tab === 'venues' ? (
                    <VenuesTab market={market} current={venue} />
                  ) : tab === 'calls' ? (
                    <CallsTab kind="perps" market={market} onFindCrew={findCrew} />
                  ) : (
                    // Sanctum's detail layout (2026-11-19): funding and leverage as stat cards, the market as one grey card.
                    <View style={{ gap: space.s10 }}>
                      <StatPair>
                        <StatPanel
                          label="Funding"
                          value={
                            data.funding
                              ? `${data.funding.ratePercent.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}%`
                              : 'Not reported'
                          }
                          caption={
                            data.funding
                              ? `Per ${data.funding.interval} \u00B7 ${data.funding.ratePercent >= 0 ? 'longs pay shorts' : 'shorts pay longs'}`
                              : undefined
                          }
                        />
                        <StatPanel
                          label="Max leverage"
                          value={`${data.asset.maxLeverage ?? '\u2014'}\u00D7`}
                          caption={`On ${venueName(data.asset.venue)}`}
                        />
                      </StatPair>
                      <Panel title={`${base}-PERP`} sub="Perpetual" mark={mark ? <AssetMark gradient={assetGradient(base)} {...perpLogoProps(logos, base)} size={32} /> : undefined}>
                        <PanelRow
                          label="Funding, yearly"
                          value={
                            data.funding?.yearlyPercent != null
                              ? `${data.funding.yearlyPercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`
                              : '\u2014'
                          }
                        />
                        <PanelRow label="Funding interval" value={data.funding?.interval ?? '\u2014'} />
                        <PanelRow label="Venue" value={<VenueName venue={data.asset.venue} name={venueName(data.asset.venue)} />} />
                        <PanelRow label="Other venues" value="Compare" onPress={() => setTab('venues')} />
                      </Panel>
                    </View>
                  )}
                </TabFade>
              </>
            ) : (
              <>
                {/* §5, pump.fun's token page: identity, market cap as the hero, holders, the chart, the audit. */}
                <MemeIdentity
                  image={params.seedImage ?? null}
                  name={data.meme?.name ?? name}
                  symbol={data.meme?.symbol ?? name}
                  mint={market}
                  badge={data.safety?.badge ?? null}
                  risky={!!data.safety && /danger|risk|high|warn|fail/i.test(data.safety.badge)}
                  priceUsd={data.price}
                />
                {/* Sanctum's valuation cards (2026-11-19): what the token is worth and how deep its pool is. */}
                <StatPair>
                  <StatPanel
                    label={data.meme?.marketCap != null ? 'Market cap' : 'FDV'}
                    value={
                      data.meme?.marketCap != null
                        ? compactMoney(data.meme.marketCap)
                        : data.meme?.fdv != null
                          ? compactMoney(data.meme.fdv)
                          : '\u2014'
                    }
                    caption={holdersLine(data.meme?.safety?.holders) ?? undefined}
                  />
                  <StatPanel
                    label="Liquidity"
                    value={data.meme?.liquidity != null ? compactMoney(data.meme.liquidity) : '\u2014'}
                    caption="In the pool"
                  />
                </StatPair>
                {data.pool ? (
                  <PriceChart kind="memes" symbol={data.pool} height={240} bleed fills={fills} caption={'Pool trades \u00B7 GeckoTerminal'} />
                ) : null}
                {holding ? <PositionRow holding={holding} symbol={data.meme?.symbol ?? name} /> : null}
                <TextTabs
                  options={[
                    { value: 'audit', label: 'Audit' },
                    { value: 'calls', label: 'Calls' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                <TabFade tab={tab}>
                  {tab === 'calls' ? (
                    <CallsTab kind="memes" market={market} onFindCrew={findCrew} />
                  ) : (
                    <AuditTab safety={data.meme?.safety ?? null} warning={data.safety?.warning} />
                  )}
                </TabFade>
              </>
            )}
          </>
        ) : null}
        {compliance.error ? <InlineError error={compliance.error} onRetry={compliance.reload} /> : null}
        {prefs.error && kind === 'memes' ? <NoticeRow text={'Meme presets didn\u2019t load'} /> : null}
        {problem ? (
          <Text variant="meta" color={colors.down}>
            {problem}
          </Text>
        ) : null}
      </ScrollView>
      {data ? (
        <Dock
          testID="asset-dock"
          above={
            kind === 'memes' && prefs.presets.length ? (
              <View style={{ flexDirection: 'row', gap: space.s8 }}>
                {prefs.presets.slice(0, 3).map((amount) => (
                  <Press
                    key={amount}
                    accessibilityRole="button"
                    accessibilityLabel={`Buy ${amount} SOL`}
                    disabled={!canOrder}
                    onPress={() => setOrder({ action: 'buy', amount })}
                    style={{
                      flex: 1,
                      height: 36,
                      borderRadius: radius.full,
                      backgroundColor: colors.chip,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text variant="pill">{`${amount} SOL`}</Text>
                  </Press>
                ))}
              </View>
            ) : undefined
          }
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
                label={data.predict?.yesLabel}
                value={data.yes}
                disabled={!canOrder}
                onPress={() => {
                  setAutoOpened(true);
                  setOrder({ action: 'yes' });
                }}
              />
              <Outcome
                side="no"
                label={data.predict?.noLabel}
                value={data.no}
                disabled={!canOrder}
                onPress={() => setOrder({ action: 'no' })}
              />
            </>
          ) : (
            <>
              <Button
                testID="asset-buy"
                style={{ flex: 1 }}
                variant="long"
                label={kind === 'perps' ? 'Long' : 'Buy'}
                disabled={!canOrder}
                onPress={() => setOrder({ action: buy })}
              />
              {/* §3 block 7: Sell only beside a holding; Short always beside Long. Never a white button. */}
              {kind === 'perps' || held ? (
                <Button
                  testID="asset-sell"
                  style={{ flex: 1 }}
                  variant="short"
                  label={kind === 'perps' ? 'Short' : 'Sell'}
                  disabled={!canOrder}
                  onPress={() => setOrder({ action: sell })}
                />
              ) : null}
            </>
          )}
        </Dock>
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
  label,
  value,
  onPress,
  disabled,
}: {
  side: 'yes' | 'no';
  /** The venue's own name for this side ("Bitcoin"); Yes / No otherwise. */
  label?: string | null;
  value?: number | null;
  onPress: () => void;
  disabled?: boolean;
}) {
  const yes = side === 'yes';
  return (
    <Button
      testID={`asset-buy-${side}`}
      style={{ flex: 1 }}
      variant={yes ? 'long' : 'short'}
      // Yes green and No red, with white words (the founder's rule for prediction markets, 2026-11-18).
      backgroundColor={disabled ? undefined : yes ? colors.up : colors.down}
      color={disabled ? undefined : yes ? colors.upInk : colors.ink}
      label={`${label ? label : `Buy ${yes ? 'Yes' : 'No'}`} ${cents(value)}`}
      figure="market"
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/**
 * Polymarket's book, as far as the venue's route goes: Triad's market read returns the best resting ask and bid on each
 * side (`top()` in the Triad adapter), not the ladder of levels, so this is the top of the book. Before Triad's fee.
 */
function BookTable({
  book,
  venue,
}: {
  book: { yes: { ask: number | null; bid: number | null }; no: { ask: number | null; bid: number | null } };
  venue: string;
}) {
  const cell = (v: number | null) => (v == null ? '\u2014' : cents(v));
  if ([book.yes.ask, book.yes.bid, book.no.ask, book.no.bid].every((v) => v == null))
    return <NoticeRow text={`No resting orders on ${venue}\u2019s book`} />;
  const rows: [string, number | null, number | null][] = [
    ['Best ask', book.yes.ask, book.no.ask],
    ['Best bid', book.yes.bid, book.no.bid],
  ];
  return (
    <View testID="predict-book">
      <View style={[{ flexDirection: 'row', alignItems: 'center', minHeight: 28 }, divider]}>
        <Text variant="label" style={{ flex: 1 }}>
          {`Order book \u00B7 ${venue}`}
        </Text>
        <Text variant="label" style={{ width: 84, textAlign: 'right' }}>
          Yes
        </Text>
        <Text variant="label" style={{ width: 84, textAlign: 'right' }}>
          No
        </Text>
      </View>
      {rows.map(([label, yes, no]) => (
        <View key={label} style={[{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }, divider]}>
          <Text variant="meta" style={{ flex: 1 }}>
            {label}
          </Text>
          <Price variant="rowValue" figure="market" style={{ width: 84, textAlign: 'right' }} color={colors.accent}>
            {cell(yes)}
          </Price>
          <Price variant="rowValue" figure="market" style={{ width: 84, textAlign: 'right' }}>
            {cell(no)}
          </Price>
        </View>
      ))}
      <Text variant="label" style={{ paddingTop: space.s6 }}>
        Best resting orders, before the venue fee
      </Text>
    </View>
  );
}

/** §7 Activity: the person's own fills in this market, newest first. */
function PredictActivity({ market }: { market: string }) {
  const signedIn = !!useStore((st) => st.wallet?.address);
  const fills = useCachedAsync('me:fills', () => (signedIn ? me.fills() : Promise.resolve({ fills: [] })), [signedIn]);
  const mine = (fills.data?.fills ?? []).filter((f) => f.kind === 'predict' && f.market === market);
  if (fills.loading) return <LoadingRows count={2} />;
  if (fills.error) return <NoticeRow text="Your fills didn’t load" onAction={fills.reload} style={{ marginTop: space.s8 }} />;
  // No venue publishes a public trade feed through this server, so the tab carries the person's own fills only.
  if (!mine.length) return <EmptyLine title="No recent activity" line="Your fills in this market land here" />;
  return (
    <View>
      {mine.map((f) => (
        <ListRow
          key={f.signature}
          title={`${f.side.charAt(0).toUpperCase()}${f.side.slice(1)} ${f.amount} ${f.amountUnit}`}
          meta={new Date(f.landedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          value={f.notional != null ? price(f.notional) : '—'}
          valueFigure="own"
        />
      ))}
    </View>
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
