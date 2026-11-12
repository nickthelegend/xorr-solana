/** Four discovery segments, one shared asset page and order sheet. All rows come from live adapters. */
import React, { useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { prefetch, useCachedAsync } from '@/data/cache';
import { loadSnapshot, snapshotKey } from '@/trade/assetData';
import { prefetchChart } from '@/trade/PriceChart';
import { useDebounced } from '@/data/useDebounced';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { system } from '@/data/system';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { memes, type MemePool } from '@/memes/api';
import { shellApi, type PerpMarket } from '@/shell/api';
import { OrderSheet } from '@/trade/OrderSheet';
import { TradePositions } from '@/trade/Positions';
import { useMemePreferences } from '@/trade/storage';
import { usePredictionEligibility } from '@/trade/eligibility';
import { tradeApi, eligibilityHeaders, type Comparison } from '@/trade/api';
import { venueName, type Action, type Asset, type Kind } from '@/trade/model';
import { xorrApi } from '@/trade/xorr';
import {
  AssetMark,
  Button,
  DetailRow,
  EmptyState,
  InfoButton,
  InfoSheet,
  InlineError,
  NoticeCard,
  SetupNotice,
  setupRequired,
  LoadingRows,
  MiniBadge,
  Pill,
  PillRow,
  PickerSheet,
  Press,
  Price,
  Row,
  Screen,
  Segmented,
  SheetCard,
  Text,
  border,
  colors,
  compactMoney,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';

const KINDS = [
  { value: 'stocks', label: 'Stocks' },
  { value: 'perps', label: 'Perps' },
  { value: 'predict', label: 'Predict' },
  { value: 'memes', label: 'Memes' },
] as const;
/** "3m", "5h", "2d" since a pool was created. */
const age = (iso: string) => {
  const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60_000);
  return m < 60
    ? `${Math.round(m)}m`
    : m < 1440
      ? `${Math.round(m / 60)}h`
      : `${Math.round(m / 1440)}d`;
};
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
        height={size.segThumb}
        options={KINDS}
        value={kind}
        onChange={(k) => {
          router.setParams({ kind: k });
          setQuery({ kind: k, text: '' });
        }}
      />
      <SearchField
        value={search}
        onChange={(text) => setQuery({ kind, text })}
        placeholder={
          kind === 'memes'
            ? 'Search tokens or paste a mint'
            : kind === 'predict'
              ? 'Search events'
              : 'Search'
        }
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

function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View
      style={[
        border.input,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s8,
          marginVertical: space.s12,
          paddingHorizontal: space.s12,
          height: size.hit,
          borderRadius: radius.tile,
          backgroundColor: colors.inputBg,
        },
      ]}
    >
      <Icon name="search" size={17} color={colors.ink45} />
      <TextInput
        accessibilityLabel="Search trade markets"
        placeholder={placeholder}
        placeholderTextColor={colors.ink45}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[typeScale.body, { flex: 1, color: colors.ink, height: size.hit }]}
      />
    </View>
  );
}

/**
 * Opens the asset page with what the row already knows (price, subtitle) so its first frame is filled, and starts the
 * page's own read and default chart before the push animation begins.
 */
function useOpenAsset() {
  const router = useRouter();
  return (
    asset: Asset,
    action?: Action,
    seed?: { price?: number | null; sub?: string; pool?: string; image?: string | null },
  ) => {
    prefetch(snapshotKey(asset.kind, asset.venue, asset.market, asset.cluster), () =>
      loadSnapshot(asset.kind, asset.venue, asset.market, asset.cluster, false),
    );
    if (asset.kind === 'stocks') prefetchChart('stocks', asset.market);
    if (asset.kind === 'perps')
      prefetchChart('perps', asset.market.replace(/[-/].*$/, '').toUpperCase());
    if (asset.kind === 'memes' && seed?.pool) prefetchChart('memes', seed.pool);
    router.push({
      pathname: '/venue-market',
      params: {
        kind: asset.kind,
        venue: asset.venue,
        market: asset.market,
        ...(asset.cluster ? { cluster: asset.cluster } : {}),
        ...(action ? { action } : {}),
        ...(seed?.price != null ? { seedPrice: String(seed.price) } : {}),
        ...(seed?.sub ? { seedSub: seed.sub } : {}),
        ...(seed?.image ? { seedImage: seed.image } : {}),
      },
    });
  };
}

function Stocks({ search }: { search: string }) {
  const open = useOpenAsset(),
    state = useCachedAsync('xstocks', () => system.xstocks(), []);
  useFreshOnReturn(state);
  const all = state.data?.rows ?? [];
  const logos = useLogos(all.map((r) => r.symbol));
  const rows = all.filter((r) => matches(`${r.symbol} ${r.name}`, search));
  return (
    <ScrollView keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: space.s26 }}>
      {state.error ? (
        <InlineError error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={7} />
      ) : rows.length ? (
        rows.map((r) => (
          <Row
            testID="trade-asset-row"
            key={r.address}
            height={size.rowLg}
            left={
              <AssetMark
                gradient={assetGradient(r.symbol)}
                {...logoProps(logos, r.symbol)}
                size={size.mark}
              />
            }
            title={r.symbol}
            secondary={r.name.replace(/\s*xStock$/i, '')}
            value={r.price === null ? 'No price' : price(r.price)}
            delta={
              r.price !== null && r.change24hPct !== null ? percent(r.change24hPct) : undefined
            }
            deltaTone={r.change24hPct !== null ? pnlTone(r.change24hPct) : undefined}
            figure="market"
            onPress={() =>
              open(
                { kind: 'stocks', market: r.symbol, name: r.symbol, venue: 'jupiter' },
                undefined,
                {
                  price: r.price,
                  sub: r.name.replace(/\s*xStock$/i, ''),
                },
              )
            }
          />
        ))
      ) : (
        <EmptyState text={search ? 'No stocks match.' : 'No stocks listed right now.'} />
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
  const [quick, setQuick] = useState<string>();
  const [picking, setPicking] = useState(false);
  const quickAmount = quick && prefs.presets.includes(quick) ? quick : prefs.presets[0];
  // `memes:trending:` is shared with Discover, the chat's quote cards and the call composer, which cache the feed as the
  // server sends it (no `errors`), so `errors` is optional here and read with a fallback.
  const state = useCachedAsync<{ pools: MemePool[]; errors?: Error[]; stale?: boolean; observedAt?: string }>(
    `memes:${feed}:${prefs.watchlist.join(',')}`,
    async () => {
      if (feed !== 'watchlist') return { ...(await memes.feed(feed)), errors: [] };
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
    },
    [feed, prefs.ready],
  );
  useFreshOnReturn(state);
  const rows =
    state.data?.pools.filter((r) => matches(`${r.symbol} ${r.name} ${r.mint}`, search)) ?? [];
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(search.trim());
  return (
    <View style={{ flex: 1, gap: space.s8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <View style={{ flexDirection: 'row', gap: space.s8, flex: 1 }}>
          {(['trending', 'new', 'watchlist'] as const).map((f) => (
            <Pill
              key={f}
              label={f === 'trending' ? 'Hot' : f === 'new' ? 'New' : 'Saved'}
              selected={feed === f}
              onPress={() => setFeed(f)}
            />
          ))}
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Quick buy amount ${quickAmount ?? ''} SOL`}
          disabled={!prefs.ready}
          onPress={() => setPicking(true)}
          hitHeight={size.hit}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s4,
            height: size.pillH,
            paddingHorizontal: space.s12,
            borderRadius: radius.full,
            backgroundColor: colors.control,
          }}
        >
          <Text variant="control">{quickAmount ?? '—'} SOL</Text>
          <Icon name="sort" size={13} color={colors.ink55} />
        </Press>
      </View>
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: space.s26 }}
      >
        {prefs.error ? <InlineError error={prefs.error} /> : null}
        {isMint ? (
          <Row
            title="Open this mint"
            secondary={`${search.trim().slice(0, 6)}…${search.trim().slice(-6)}`}
            onPress={() =>
              open({ kind: 'memes', market: search.trim(), name: search.trim(), venue: 'jupiter' })
            }
            right={<Icon name="chevron" size={14} color={colors.ink38} />}
          />
        ) : null}
        {state.error && /limiting requests|HTTP 429/i.test(state.error.message) ? (
          <NoticeCard
            tone="wait"
            title="Meme prices are catching their breath"
            body="GeckoTerminal, where these prices come from, is limiting requests right now. They come back within a minute."
            action={{ label: 'Try again', onPress: state.reload }}
            style={{ marginTop: space.s4 }}
          />
        ) : state.error ? (
          <InlineError error={state.error} onRetry={state.reload} />
        ) : state.loading || (feed === 'watchlist' && !prefs.ready && !prefs.error) ? (
          <LoadingRows count={7} />
        ) : (
          <>
            {state.data?.stale && state.data.observedAt ? (
              <Text variant="secondarySm" color={colors.ink45} style={{ paddingVertical: space.s6 }}>
                {`Prices as of ${clock(state.data.observedAt)}. GeckoTerminal is limiting requests; fresher ones follow.`}
              </Text>
            ) : null}
            {(state.data?.errors ?? []).map((e, i) => (
              <InlineError key={i} error={e} onRetry={state.reload} />
            ))}
            {rows.length ? (
              rows.map((r) => {
                const asset: Asset = {
                  kind: 'memes',
                  market: r.mint,
                  name: r.symbol,
                  venue: 'jupiter',
                };
                const risky = /danger|risk|high|warn|fail/i.test(r.safety.badge);
                const checked = !/unchecked|unknown/i.test(r.safety.badge);
                return (
                  <Row
                    key={`${r.pool}:${r.mint}`}
                    testID="trade-asset-row"
                    height={size.rowLg}
                    figure="market"
                    left={
                      <AssetMark
                        gradient={assetGradient(r.symbol)}
                        uri={r.imageUrl ?? null}
                        size={size.mark}
                      />
                    }
                    title={
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                        <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {r.symbol}
                        </Text>
                        {checked ? (
                          <MiniBadge label={r.safety.badge} tone={risky ? 'warn' : 'neutral'} />
                        ) : null}
                      </View>
                    }
                    secondary={
                      feed === 'new' && r.createdAt
                        ? `${age(r.createdAt)} · MC ${compactMoney(r.marketCapUsd)}`
                        : `MC ${compactMoney(r.marketCapUsd)} · Vol ${compactMoney(r.volume24hUsd)}`
                    }
                    onPress={() =>
                      open(asset, undefined, { price: r.priceUsd, sub: r.name, pool: r.pool })
                    }
                    right={
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text variant="value" figure="market">
                            {r.priceUsd == null ? '—' : price(r.priceUsd)}
                          </Text>
                          {r.change24hPct != null ? (
                            <Price variant="delta" tone={pnlTone(r.change24hPct)}>
                              {percent(r.change24hPct)}
                            </Price>
                          ) : null}
                        </View>
                        <Press
                          accessibilityRole="button"
                          accessibilityLabel={`Buy ${quickAmount} SOL of ${r.symbol}`}
                          disabled={!quickAmount}
                          onPress={() => quickAmount && setOrder({ asset, amount: quickAmount })}
                          hitHeight={size.hit}
                          style={{
                            width: 44,
                            height: 34,
                            borderRadius: radius.full,
                            backgroundColor: colors.upBg,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="plus" size={18} color={colors.up} strokeWidth={2.6} />
                        </Press>
                      </View>
                    }
                  />
                );
              })
            ) : (
              <EmptyState
                text={
                  feed === 'watchlist'
                    ? search
                      ? 'No saved tokens match.'
                      : state.data?.errors?.length
                        ? 'Saved tokens are unavailable.'
                        : 'Star a token to keep it here.'
                    : search
                      ? 'No tokens match.'
                      : 'No tokens right now.'
                }
              />
            )}
          </>
        )}
        <Button
          label="Advanced token search"
          variant="ghost"
          onPress={() => router.push('/memes')}
        />
      </ScrollView>
      {picking ? (
        <PickerSheet
          title="Quick buy"
          options={prefs.presets.map((v) => ({ value: v, label: `${v} SOL` }))}
          value={quickAmount ?? ''}
          onChange={setQuick}
          onClose={() => setPicking(false)}
          footer={
            <Text variant="secondary" color={colors.ink45} style={{ paddingTop: space.s12 }}>
              Edit presets from any meme order.
            </Text>
          }
        />
      ) : null}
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
  const state = useCachedAsync(
    'perps:all',
    async () => {
      const result = await shellApi.allPerps();
      return { ...result, errors: result.errors.map((e) => ({ ...e, error: new Error(e.error) })) };
    },
    [],
  );
  useFreshOnReturn(state);
  const [limit, setLimit] = useState(10);
  const rows = (
    state.data?.rows.filter(({ row }) => matches(`${row.market} ${row.name ?? ''}`, search)) ?? []
  )
    .slice()
    .sort((a, b) => {
      const rank = (m: string) => {
        const i = MAJORS.indexOf(m.replace(/[-/].*$/, '').toUpperCase());
        return i < 0 ? MAJORS.length : i;
      };
      return rank(a.row.market) - rank(b.row.market) || b.venues.length - a.venues.length;
    });
  const logos = useLogos(rows.slice(0, limit).map((r) => r.row.market.replace(/[-/].*$/, '')));
  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ gap: space.s12, paddingBottom: space.s26 }}
    >
      <TradePositions kind="perps" />
      {state.error ? (
        <InlineError error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={7} />
      ) : (
        <View>
          {state.data?.errors.map((e) => (
            <InlineError
              key={e.venue}
              label={venueName(e.venue)}
              error={e.error}
              onRetry={state.reload}
            />
          ))}
          {rows.length ? (
            rows
              .slice(0, limit)
              .map((r) => (
                <PerpRow key={r.row.market} row={r.row} venues={r.venues} logos={logos} />
              ))
          ) : !state.data?.errors.length ? (
            <EmptyState text="No markets match." />
          ) : null}
          {rows.length > limit ? (
            <Button label="More markets" variant="ghost" onPress={() => setLimit(limit + 10)} />
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

/** The markets people come for first; everything else follows by how many venues list it. */
const MAJORS = [
  'SOL',
  'BTC',
  'ETH',
  'JUP',
  'BONK',
  'WIF',
  'HYPE',
  'XRP',
  'DOGE',
  'SUI',
  'NVDA',
  'TSLA',
  'AAPL',
  'XAU',
];

function PerpRow({
  row,
  venues,
  logos,
}: {
  row: PerpMarket;
  venues: string[];
  logos: Record<string, string | null>;
}) {
  const open = useOpenAsset();
  // The best venue for a reference size (25 USD, 2×). The order sheet re-compares at the person's own size.
  const quote = useCachedAsync(
    `perps:ref-quote:${row.market}`,
    () =>
      api.get<Comparison>(
        `/perps/quote?${new URLSearchParams({ market: row.market, side: 'long', usd: '25', leverage: '2' })}`,
      ),
    [],
  );
  const best = !quote.loading ? quote.data?.best : undefined;
  const base = row.market.replace(/[-/].*$/, '');
  return (
    <Row
      testID="trade-asset-row"
      height={size.rowLg}
      figure="market"
      left={
        <AssetMark
          gradient={assetGradient(base)}
          {...perpLogoProps(logos, base)}
          size={size.mark}
        />
      }
      title={row.market}
      secondary={
        best
          ? `${venueName(best.venue)}${venues.length > 1 ? ` · best of ${venues.length}` : ''} · ${row.maxLeverage}×`
          : quote.loading
            ? `${venues.length} venue${venues.length === 1 ? '' : 's'} · ${row.maxLeverage}×`
            : `${venueName(venues[0]!)} · ${row.maxLeverage}×`
      }
      value={
        best
          ? price(best.quote.entryPrice)
          : row.markPrice == null
            ? 'No price'
            : price(row.markPrice)
      }
      onPress={() =>
        open(
          {
            kind: 'perps',
            market: row.market,
            name: row.market,
            venue: best?.venue ?? venues[0]!,
            maxLeverage: row.maxLeverage,
          },
          undefined,
          {
            price: best?.quote.entryPrice ?? row.markPrice,
            sub: `Perpetual · up to ${row.maxLeverage}×`,
          },
        )
      }
    />
  );
}

const CHIPS = [
  { value: 'xorr', label: 'XORR' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'sports', label: 'Sports' },
  { value: 'politics', label: 'Politics' },
  { value: 'culture', label: 'Culture' },
  { value: 'pmamm', label: 'pm-AMM' },
] as const;
type Chip = (typeof CHIPS)[number]['value'];
const cents = (v: number | null) =>
  v == null ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;
const endsAt = (ts: number) => {
  const d = new Date(ts * 1000);
  const hm = d.toISOString().slice(11, 16);
  return d.toDateString() === new Date().toDateString()
    ? `${hm} UTC`
    : `${d.toUTCString().slice(5, 11)} ${hm} UTC`;
};

function Predict({ search }: { search: string }) {
  const router = useRouter(),
    open = useOpenAsset();
  const [chip, setChip] = useState<Chip>('xorr');
  const [cluster, setCluster] = useState<'devnet' | 'mainnet-beta'>('devnet');
  const [info, setInfo] = useState(false);
  const [picking, setPicking] = useState(false);
  const source: 'xorr' | 'pmamm' | 'jupiter' =
    chip === 'xorr' ? 'xorr' : chip === 'pmamm' ? 'pmamm' : 'jupiter';
  const category = source === 'jupiter' ? chip : 'crypto';
  const { accepted, setAccepted } = usePredictionEligibility();
  const compliance = useAsync(
    () => tradeApi.compliance(source === 'xorr' ? 'pmamm' : source, accepted),
    [source, accepted],
  );
  const ours = useCachedAsync(
    `predict:ours:${source}:${cluster}`,
    () => (source === 'xorr' ? xorrApi.markets(cluster) : Promise.resolve(null)),
    [],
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
        meta: 'pm-AMM',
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
        meta: e.title && e.title !== (m.title ?? m.question) ? e.title : 'Jupiter',
      })),
    );
  }, [source, category, accepted, discoveryQuery]);
  useFreshOnReturn(state, ours);
  const rows =
    (source === 'xorr'
      ? ours.data?.markets.map((r) => ({
          ...r,
          yes: r.yesCents,
          no: r.noCents,
          meta: r.resolved ? 'Resolved' : `Ends ${endsAt(r.endTs)}`,
        }))
      : state.data
    )?.filter((r) => matches(`${r.name} ${r.market}`, search)) ?? [];
  const venue = source === 'xorr' ? 'pmamm' : source;
  const failure = source === 'xorr' ? ours.error : state.error;
  const loading = source === 'xorr' ? ours.loading : state.loading;
  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ gap: space.s12, paddingBottom: space.s26 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <View style={{ flex: 1 }}>
          <PillRow>
            {CHIPS.map((c) => (
              <Pill
                key={c.value}
                label={c.label}
                selected={chip === c.value}
                onPress={() => setChip(c.value)}
              />
            ))}
          </PillRow>
        </View>
        <InfoButton onPress={() => setInfo(true)} accessibilityLabel="About these markets" />
      </View>
      {source === 'xorr' ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel="Choose network"
          onPress={() => setPicking(true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}
        >
          <Text variant="secondary" color={colors.ink55} style={{ flex: 1 }}>
            Hourly SOL, BTC, ETH and stock markets
          </Text>
          <MiniBadge
            label={cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
            tone={cluster === 'devnet' ? 'warn' : 'neutral'}
          />
        </Press>
      ) : null}
      {source === 'jupiter' && !state.error && compliance.data && !compliance.data.allowed ? (
        <SheetCard padding={space.s14} style={{ gap: space.s10 }}>
          <Text variant="rowPrimary">Confirm you can trade Jupiter events</Text>
          <Button label="Review requirements" variant="secondary" onPress={() => setInfo(true)} />
        </SheetCard>
      ) : null}
      <TradePositions kind="predict" source={venue} title="Your positions" accepted={accepted} />
      {failure && setupRequired(failure) ? (
        <SetupNotice
          error={failure}
          what={
            source === 'xorr'
              ? 'XORR Markets are not running here'
              : setupRequired(failure)!.names.includes('PREDICT_REGION_SECRET')
                ? 'Jupiter events need a region check'
                : 'Jupiter events are not set up here'
          }
          body={
            source === 'xorr'
              ? 'This server has no market keeper, so it has no hourly markets to list. The other tabs keep working.'
              : setupRequired(failure)!.names.includes('PREDICT_REGION_SECRET')
                ? 'Prediction events are only open where they are allowed, and this server cannot check that yet, so they stay closed. XORR Markets and the other tabs keep working.'
                : 'This server has no Jupiter key, so it cannot list these events yet. XORR Markets and the other tabs keep working.'
          }
        />
      ) : failure ? (
        <InlineError error={failure} onRetry={source === 'xorr' ? ours.reload : state.reload} />
      ) : loading ? (
        <LoadingRows count={4} height={120} />
      ) : rows.length ? (
        rows.map((r) => {
          const asset: Asset = {
            kind: 'predict',
            market: r.market,
            name: r.name,
            venue,
            ...(source === 'xorr' ? { cluster } : {}),
          };
          return (
            <SheetCard key={r.market} padding={space.s16} style={{ gap: space.s12 }}>
              <Press
                testID="trade-asset-row"
                accessibilityRole="button"
                accessibilityLabel={`Open ${r.name}`}
                onPress={() => open(asset)}
                style={{ gap: space.s6 }}
              >
                <Text variant="cardTitle" numberOfLines={3}>
                  {r.name}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                  <Text
                    variant="secondarySm"
                    color={colors.ink45}
                    numberOfLines={1}
                    style={{ flexShrink: 1 }}
                  >
                    {r.meta}
                  </Text>
                  {!r.tradable ? <MiniBadge label="Closed" /> : null}
                </View>
              </Press>
              <View style={{ flexDirection: 'row', gap: space.s10 }}>
                <OutcomeButton
                  side="yes"
                  cents={r.yes}
                  onPress={() => open(asset, 'yes')}
                  disabled={!r.tradable}
                />
                <OutcomeButton
                  side="no"
                  cents={r.no}
                  onPress={() => open(asset, 'no')}
                  disabled={!r.tradable}
                />
              </View>
            </SheetCard>
          );
        })
      ) : (
        <EmptyState text={search ? 'No events match.' : 'No live markets right now.'} />
      )}
      {source === 'xorr' ? (
        <Row
          title="Market activity"
          secondary="Wallets, trades and volume, read from chain"
          onPress={() => router.push({ pathname: '/stats', params: { cluster } })}
          right={<Icon name="chevron" size={14} color={colors.ink38} />}
        />
      ) : null}
      {info ? (
        <InfoSheet
          title={
            source === 'xorr'
              ? 'XORR Markets'
              : source === 'pmamm'
                ? 'pm-AMM markets'
                : 'Jupiter events'
          }
          lines={[
            source === 'xorr'
              ? 'Recurring hourly and daily markets on SOL, BTC, ETH and top xStocks, created by the XORR keeper on the pm-AMM and settled from the Pyth price at the end time.'
              : null,
            source === 'xorr' && cluster === 'devnet'
              ? 'You are viewing the devnet preview, which uses test mUSDC. Mainnet XORR Markets are not live yet.'
              : null,
            source === 'xorr' ? ours.data?.oracleNotice : null,
            source === 'pmamm'
              ? 'Every live pm-AMM market on Solana. Categories are not recorded on chain.'
              : null,
            compliance.data?.text,
          ]}
          onClose={() => setInfo(false)}
        >
          {compliance.error ? (
            <InlineError error={compliance.error} onRetry={compliance.reload} />
          ) : null}
          {compliance.data ? (
            <Button
              label="Venue terms"
              variant="ghost"
              onPress={() => {
                void Linking.openURL(compliance.data!.terms);
              }}
            />
          ) : null}
          {source === 'jupiter' ? (
            <Button
              label={
                accepted ? 'Withdraw my eligibility confirmation' : 'I meet Jupiter’s requirements'
              }
              variant={accepted ? 'ghost' : 'primary'}
              onPress={() => setAccepted(!accepted)}
            />
          ) : null}
          {source === 'xorr' ? (
            <DetailRow
              label="Network"
              value={cluster === 'devnet' ? 'Devnet preview' : 'Mainnet'}
              onPress={() => {
                setInfo(false);
                setPicking(true);
              }}
            />
          ) : null}
        </InfoSheet>
      ) : null}
      {picking ? (
        <PickerSheet
          title="Network"
          value={cluster}
          onChange={setCluster}
          onClose={() => setPicking(false)}
          options={[
            { value: 'devnet', label: 'Devnet preview', detail: 'Test mUSDC · keeper running' },
            { value: 'mainnet-beta', label: 'Mainnet', detail: 'USDC · not live yet' },
          ]}
        />
      ) : null}
    </ScrollView>
  );
}

/** Yes / No with its price. Tinted by outcome the way every prediction venue does; the label always says which. */
function OutcomeButton({
  side,
  cents: value,
  onPress,
  disabled,
}: {
  side: 'yes' | 'no';
  cents: number | null;
  onPress: () => void;
  disabled?: boolean;
}) {
  const yes = side === 'yes';
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${yes ? 'Yes' : 'No'} at ${cents(value)}`}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        height: size.hit,
        borderRadius: radius.square,
        backgroundColor: yes ? colors.upBg : colors.downBg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text variant="control" color={yes ? colors.up : colors.down} figure="market">
        {yes ? 'Yes' : 'No'} {cents(value)}
      </Text>
    </Press>
  );
}

/** "14:05" in the phone's own clock, for when a list says how old it is. */
function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
