/** Four discovery segments, one shared asset page and order sheet. All rows come from live adapters. */
import React, { useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { system } from '@/data/system';
import { memes, type MemePool } from '@/memes/api';
import { shellApi, type PerpMarket } from '@/shell/api';
import { OrderSheet, tradeInputStyle } from '@/trade/OrderSheet';
import { TradePositions } from '@/trade/Positions';
import { useMemePreferences } from '@/trade/storage';
import { usePredictionEligibility } from '@/trade/eligibility';
import { tradeApi, eligibilityHeaders, type Comparison } from '@/trade/api';
import { venueName, type Asset, type Kind } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
import { XorrStats } from '@/trade/XorrStats';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  Pill,
  PillRow,
  Press,
  Row,
  Screen,
  Segmented,
  SheetCard,
  Text,
  colors,
  price,
  space,
} from '@/ui';
const KINDS = [
  { value: 'stocks', label: 'Stocks' },
  { value: 'perps', label: 'Perps' },
  { value: 'predict', label: 'Predict' },
  { value: 'memes', label: 'Memes' },
] as const;
const matches = (name: string, query: string) =>
  name.toLowerCase().includes(query.trim().toLowerCase());
export default function Trade() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const kind: Kind = KINDS.some((k) => k.value === params.kind) ? (params.kind as Kind) : 'stocks';
  const [query, setQuery] = useState({ kind, text: '' });
  const search = query.kind === kind ? query.text : '';
  return (
    <Screen tabBar>
      <Segmented
        height={space.s44}
        options={KINDS}
        value={kind}
        onChange={(k) => {
          router.setParams({ kind: k });
          setQuery({ kind: k, text: '' });
        }}
      />
      <TextInput
        accessibilityLabel="Search trade markets"
        placeholder="Search"
        placeholderTextColor={colors.ink65}
        value={search}
        onChangeText={(text) => setQuery({ kind, text })}
        autoCapitalize="none"
        autoCorrect={false}
        style={[tradeInputStyle, { marginVertical: space.s16 }]}
      />
      {kind === 'stocks' ? (
        <Stocks search={search} />
      ) : kind === 'memes' ? (
        <MemeList search={search} />
      ) : kind === 'perps' ? (
        <Perps search={search} />
      ) : (
        <Predict search={search} />
      )}
    </Screen>
  );
}
function useOpenAsset() {
  const router = useRouter();
  return (asset: Asset) =>
    router.push({
      pathname: '/venue-market',
      params: {
        kind: asset.kind,
        venue: asset.venue,
        market: asset.market,
        ...(asset.cluster ? { cluster: asset.cluster } : {}),
      },
    });
}
function Stocks({ search }: { search: string }) {
  const open = useOpenAsset(),
    state = useAsync(() => system.xstocks(), []);
  useFreshOnReturn(state);
  const rows = state.data?.rows.filter((r) => matches(`${r.symbol} ${r.name}`, search)) ?? [];
  return (
    <ScrollView>
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={6} />
      ) : rows.length ? (
        rows.map((r) => (
          <Row
            testID="trade-asset-row"
            key={r.address}
            title={r.symbol}
            secondary={r.name}
            value={r.price === null ? 'Price unavailable' : price(r.price)}
            figure="market"
            onPress={() =>
              open({ kind: 'stocks', market: r.symbol, name: r.symbol, venue: 'jupiter' })
            }
          />
        ))
      ) : (
        <EmptyState text={search ? 'No stocks match your search.' : 'No stocks reported.'} />
      )}
    </ScrollView>
  );
}
function MemeList({ search }: { search: string }) {
  const router = useRouter(),
    open = useOpenAsset(),
    prefs = useMemePreferences();
  const [feed, setFeed] = useState<'trending' | 'new' | 'watchlist'>('trending');
  const [order, setOrder] = useState<{ asset: Asset; amount: string }>();
  const state = useAsync(async () => {
    if (feed !== 'watchlist')
      return { pools: (await memes.feed(feed)).pools, errors: [] as Error[] };
    if (!prefs.ready) return { pools: [] as MemePool[], errors: [] as Error[] };
    const results = await Promise.allSettled(prefs.watchlist.map((mint) => memes.token(mint)));
    const pools: MemePool[] = [],
      errors: Error[] = [];
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        errors.push(new Error(`Saved token ${prefs.watchlist[i]} could not be read.`));
        return;
      }
      const t = r.value,
        m = t.market;
      pools.push({
        pool: m?.pool ?? t.mint,
        mint: t.mint,
        name: m?.name ?? t.mint,
        symbol: m?.symbol ?? t.mint,
        priceUsd: m?.priceUsd ?? null,
        marketCapUsd: m?.marketCapUsd ?? null,
        liquidityUsd: m?.liquidityUsd ?? null,
        safety: { badge: t.safety?.badge ?? 'Unknown', score: t.safety?.score ?? null },
      });
    });
    return { pools, errors };
  }, [feed, prefs.ready, prefs.watchlist.join(',')]);
  useFreshOnReturn(state);
  const rows =
    state.data?.pools.filter((r) => matches(`${r.symbol} ${r.name} ${r.mint}`, search)) ?? [];
  return (
    <View style={{ flex: 1, gap: space.s12 }}>
      <Segmented
        height={space.s44}
        options={[
          { value: 'trending', label: 'Trending' },
          { value: 'new', label: 'New' },
          { value: 'watchlist', label: 'Watchlist' },
        ]}
        value={feed}
        onChange={setFeed}
      />
      <ScrollView contentContainerStyle={{ gap: space.s8 }}>
        {prefs.error ? <ErrorState error={prefs.error} /> : null}
        {state.error ? (
          <ErrorState error={state.error} onRetry={state.reload} />
        ) : state.loading || (feed === 'watchlist' && !prefs.ready && !prefs.error) ? (
          <LoadingRows count={5} />
        ) : (
          <>
            {state.data?.errors.map((e, i) => (
              <ErrorState key={i} error={e} onRetry={state.reload} />
            ))}
            {rows.length ? (
              rows.map((r) => {
                const asset: Asset = {
                  kind: 'memes',
                  market: r.mint,
                  name: r.symbol,
                  venue: 'jupiter',
                };
                return (
                  <View key={`${r.pool}:${r.mint}`}>
                    <Row
                      testID="trade-asset-row"
                      title={r.symbol}
                      secondary={`Safety · ${r.safety.badge}`}
                      value={r.priceUsd == null ? 'Price unavailable' : price(r.priceUsd)}
                      figure="market"
                      onPress={() => open(asset)}
                    />
                    <PillRow>
                      {prefs.presets.map((v, i) => (
                        <Pill
                          style={{ height: space.s44, minWidth: space.s44 }}
                          key={i}
                          label={`${v} SOL`}
                          onPress={() => setOrder({ asset, amount: v })}
                        />
                      ))}
                    </PillRow>
                  </View>
                );
              })
            ) : (
              <EmptyState
                text={
                  feed === 'watchlist'
                    ? search
                      ? 'No saved tokens match your search.'
                      : state.data?.errors.length
                        ? 'Saved tokens are currently unavailable.'
                        : 'Save a token from its asset page to see it here.'
                    : search
                      ? 'No tokens match your search.'
                      : 'No tokens reported.'
                }
              />
            )}
          </>
        )}
        {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(search.trim()) ? (
          <Button
            label="Open token mint"
            variant="ghost"
            onPress={() =>
              open({ kind: 'memes', market: search.trim(), name: search.trim(), venue: 'jupiter' })
            }
          />
        ) : null}
        <Button
          label="Advanced token search"
          variant="ghost"
          onPress={() => router.push('/memes')}
        />
      </ScrollView>
      {order ? (
        <OrderSheet
          asset={order.asset}
          action="buy"
          initialAmount={order.amount}
          onClose={() => setOrder(undefined)}
        />
      ) : null}
    </View>
  );
}
function Perps({ search }: { search: string }) {
  const state = useAsync(async () => {
    const results = await Promise.allSettled(['phoenix', 'jupperps'].map((v) => shellApi.perps(v)));
    const grouped = new Map<string, { row: PerpMarket; venues: string[] }>(),
      errors: { venue: string; error: Error }[] = [];
    results.forEach((r, i) => {
      const venue = ['phoenix', 'jupperps'][i]!;
      if (r.status === 'rejected') {
        errors.push({
          venue,
          error: r.reason instanceof Error ? r.reason : new Error('Markets unavailable'),
        });
        return;
      }
      r.value.markets.forEach((m) => {
        const key = m.market;
        const hit = grouped.get(key);
        if (hit) hit.venues.push(venue);
        else grouped.set(key, { row: m, venues: [venue] });
      });
    });
    return { rows: [...grouped.values()], errors };
  }, []);
  useFreshOnReturn(state);
  const [limit, setLimit] = useState(8);
  const rows =
    state.data?.rows.filter(({ row }) => matches(`${row.market} ${row.name ?? ''}`, search)) ?? [];
  return (
    <ScrollView contentContainerStyle={{ gap: space.s16 }}>
      <TradePositions kind="perps" />
      <Text variant="secondarySm" color={colors.ink55}>
        Best venue for 25 USDC · 2× long. Compare your size on the order sheet.
      </Text>
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={5} />
      ) : (
        <>
          {state.data?.errors.map((e) => (
            <View key={e.venue}>
              <Text variant="secondary">{venueName(e.venue)}</Text>
              <ErrorState error={e.error} onRetry={state.reload} />
            </View>
          ))}
          {rows.length ? (
            rows
              .slice(0, limit)
              .map((r) => <PerpRow key={r.row.market} row={r.row} venues={r.venues} />)
          ) : !state.data?.errors.length ? (
            <EmptyState text="No perpetual markets match your search." />
          ) : null}
          {rows.length > limit ? (
            <Button label="More markets" variant="ghost" onPress={() => setLimit(limit + 8)} />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
function PerpRow({ row, venues }: { row: PerpMarket; venues: string[] }) {
  const open = useOpenAsset();
  const quote = useAsync(
    () =>
      api.get<Comparison>(
        `/perps/quote?${new URLSearchParams({ market: row.market, side: 'long', usd: '25', leverage: '2' })}`,
      ),
    [row.market],
  );
  const best = !quote.loading ? quote.data?.best : undefined;
  return (
    <View>
      <Row
        testID="trade-asset-row"
        title={row.market}
        secondary={
          best
            ? `${venueName(best.venue)} · fee ${price(best.quote.fee)} · depth checked`
            : quote.loading
              ? 'Comparing venues…'
              : 'Best venue unavailable · review your size'
        }
        value={row.markPrice == null ? 'Price unavailable' : price(row.markPrice)}
        figure="market"
        onPress={() =>
          open({
            kind: 'perps',
            market: row.market,
            name: row.market,
            venue: best?.venue ?? venues[0]!,
            maxLeverage: row.maxLeverage,
          })
        }
      />
      {quote.error ? <ErrorState error={quote.error} onRetry={quote.reload} /> : null}
    </View>
  );
}
const CATEGORIES = ['crypto', 'sports', 'politics', 'culture'] as const;
function Predict({ search }: { search: string }) {
  const open = useOpenAsset(),
    [source, setSource] = useState<'xorr' | 'pmamm' | 'jupiter'>('xorr'),
    [category, setCategory] = useState('crypto');
  const [cluster, setCluster] = useState<'devnet' | 'mainnet-beta'>('devnet');
  const { accepted, setAccepted } = usePredictionEligibility();
  const compliance = useAsync(
    () => tradeApi.compliance(source === 'xorr' ? 'pmamm' : source, accepted),
    [source, accepted],
  );
  const ours = useAsync(
    () => (source === 'xorr' ? xorrApi.markets(cluster) : Promise.resolve(null)),
    [source, cluster],
  );
  const discoveryQuery = useDebounced(source === 'jupiter' ? search : '');
  const state = useAsync(async () => {
    if (source === 'xorr') return [];
    if (source === 'pmamm')
      return (await shellApi.predictions()).markets.map((r) => ({
        market: r.market,
        name: r.name,
        yes: r.yesCents,
        no: r.noCents,
        tradable: r.tradable,
      }));
    const events = await api.get<{
      data: {
        eventId: string;
        title?: string;
        markets?: {
          marketId: string;
          title?: string;
          question?: string;
          tradable?: boolean;
          pricing?: { buyYesPriceUsd?: number | null; buyNoPriceUsd?: number | null };
        }[];
      }[];
    }>(
      `/predict/jupiter/events?category=${category}&start=0&end=10${discoveryQuery.trim() ? `&query=${encodeURIComponent(discoveryQuery.trim())}` : ''}`,
      eligibilityHeaders(accepted),
    );
    return events.data.flatMap((e) =>
      (e.markets ?? []).map((m) => ({
        market: m.marketId,
        name: m.title ?? m.question ?? e.title ?? m.marketId,
        yes: m.pricing?.buyYesPriceUsd == null ? null : m.pricing.buyYesPriceUsd * 100,
        no: m.pricing?.buyNoPriceUsd == null ? null : m.pricing.buyNoPriceUsd * 100,
        tradable: m.tradable === true,
      })),
    );
  }, [source, category, accepted, discoveryQuery]);
  useFreshOnReturn(state, ours);
  const rows =
    (source === 'xorr'
      ? ours.data?.markets.map((r) => ({ ...r, yes: r.yesCents, no: r.noCents }))
      : state.data
    )?.filter((r) => matches(`${r.name} ${r.market}`, search)) ?? [];
  const cents = (v: number | null) =>
    v == null ? 'Unavailable' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;
  return (
    <ScrollView contentContainerStyle={{ gap: space.s16 }}>
      <Segmented
        height={space.s44}
        options={[
          { value: 'xorr', label: 'XORR Markets' },
          { value: 'pmamm', label: 'All pm-AMM' },
          { value: 'jupiter', label: 'Jupiter events' },
        ]}
        value={source}
        onChange={setSource}
      />
      {source === 'xorr' ? (
        <>
          <Text variant="cardTitle">XORR Markets</Text>
          <Text variant="secondarySm">
            Recurring SOL, BTC, ETH and xStock reference markets · powered by pm-AMM and Pyth.
          </Text>
          <Text variant="secondarySm">
            Devnet preview uses test mUSDC. Mainnet is BLOCKED until Nick funds a creator wallet and
            approves it.
          </Text>
          <Segmented
            height={space.s44}
            options={[
              { value: 'devnet', label: 'Devnet preview' },
              { value: 'mainnet-beta', label: 'Mainnet' },
            ]}
            value={cluster}
            onChange={setCluster}
          />
        </>
      ) : null}
      <TradePositions
        kind="predict"
        source={source === 'xorr' ? 'pmamm' : source}
        title={source === 'xorr' ? 'Mainnet positions' : 'Positions'}
        accepted={accepted}
      />
      <PillRow>
        {CATEGORIES.map((c) => (
          <Pill
            style={{ height: space.s44, minWidth: space.s44 }}
            key={c}
            label={c.charAt(0).toUpperCase() + c.slice(1)}
            selected={source === 'jupiter' && category === c}
            onPress={() => {
              setCategory(c);
              setSource('jupiter');
            }}
          />
        ))}
      </PillRow>
      {source === 'pmamm' ? (
        <Text variant="secondarySm" color={colors.ink55}>
          Live pm-AMM markets · category is not recorded on chain. XORR-created mainnet markets
          require keeper activation.
        </Text>
      ) : null}
      {(source === 'xorr' ? ours.error : state.error) ? (
        <ErrorState
          error={(source === 'xorr' ? ours.error : state.error)!}
          onRetry={source === 'xorr' ? ours.reload : state.reload}
        />
      ) : source === 'xorr' && ours.loading ? (
        <LoadingRows count={4} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={4} />
      ) : rows.length ? (
        rows.map((r) => (
          <SheetCard key={r.market}>
            <Press
              testID="trade-asset-row"
              accessibilityRole="button"
              accessibilityLabel={`Open ${r.name}`}
              onPress={() =>
                open({
                  kind: 'predict',
                  market: r.market,
                  name: r.name,
                  venue: source === 'xorr' ? 'pmamm' : source,
                  ...(source === 'xorr' ? { cluster } : {}),
                })
              }
              style={{ gap: space.s8, paddingBottom: space.s16 }}
            >
              <Text variant="cardTitle">{r.name}</Text>
              <Text variant="secondarySm" color={colors.ink55}>
                {source === 'xorr'
                  ? `XORR · pm-AMM · ${cluster === 'devnet' ? 'Devnet preview' : 'Mainnet'}`
                  : venueName(source)}
                {r.tradable ? '' : ' · Not tradable'}
              </Text>
            </Press>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s12 }}>
              <Text variant="rowPrimary">YES {cents(r.yes)}</Text>
              <Text variant="rowPrimary">NO {cents(r.no)}</Text>
            </View>
          </SheetCard>
        ))
      ) : (
        <EmptyState text={search ? 'No events match your search.' : 'No live markets reported.'} />
      )}
      {source === 'xorr' && ours.data ? (
        <Text variant="secondarySm">{ours.data.oracleNotice}</Text>
      ) : null}
      {source === 'xorr' ? <XorrStats key={cluster} cluster={cluster} /> : null}
      {compliance.error ? (
        <ErrorState error={compliance.error} onRetry={compliance.reload} />
      ) : compliance.data ? (
        <>
          <Text variant="secondarySm" color={colors.ink55}>
            {compliance.data.text}
          </Text>
          <Button
            label="Venue terms"
            variant="ghost"
            onPress={() => {
              void Linking.openURL(compliance.data!.terms);
            }}
          />
          {source === 'jupiter' ? (
            <Button
              label={
                accepted
                  ? 'Withdraw eligibility acceptance'
                  : 'I meet the Jupiter eligibility requirements'
              }
              variant="secondary"
              onPress={() => setAccepted(!accepted)}
            />
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}
