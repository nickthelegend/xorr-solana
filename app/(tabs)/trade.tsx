/** Four discovery segments, one shared asset page and order sheet. All rows come from live adapters. */
import React, { useCallback, useMemo, useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { prefetch, useCachedAsync } from '@/data/cache';
import { loadSnapshot, snapshotKey } from '@/trade/assetData';
import { prefetchChart } from '@/trade/PriceChart';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { perpLogoProps, useLogos } from '@/data/useLogos';
import { system, type XStockRow } from '@/data/system';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { memes, type MemePool } from '@/memes/api';
import { shellApi, type PerpMarket } from '@/shell/api';
import { OrderSheet } from '@/trade/OrderSheet';
import { TradePositions } from '@/trade/Positions';
import { useMemePreferences } from '@/trade/storage';
import { usePredictionEligibility } from '@/trade/eligibility';
import { venueName, type Action, type Asset, type Kind } from '@/trade/model';
import { PREDICT_CHIPS, PREDICT_VENUE_LABEL, usePredictList, type PredictChip } from '@/trade/predictList';
import { useDesktop } from '@/desktop/useDesktop';
import { WebTrade } from '@/web/trade/WebTrade';
import { scrollProbe, useRenderCount } from '@/perf/probe';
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
  Placeholder,
  alpha,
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

/** A desktop window gets the terminal (`src/web/trade`); a phone, and the web below 1024px, the four segments below. */
export default function TradeRoute() {
  return useDesktop() ? <WebTrade /> : <Trade />;
}

function Trade() {
  useRenderCount('Trade');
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
        onDeck={() => router.push('/deck')}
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
  onDeck,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  /** The Discover deck, one tap from every list. */
  onDeck: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      <View
        style={[
          border.input,
          {
            flex: 1,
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
      <Press
        accessibilityRole="button"
        accessibilityLabel="Swipe the market, card by card"
        onPress={onDeck}
        style={[
          border.input,
          {
            width: size.hit,
            height: size.hit,
            borderRadius: radius.tile,
            backgroundColor: colors.inputBg,
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <Icon name="compass" size={19} color={colors.ink70} />
      </Press>
    </View>
  );
}

/**
 * Opens the asset page with what the row already knows (price, subtitle) so its first frame is filled, and starts the
 * page's own read and default chart before the push animation begins.
 */
function useOpenAsset() {
  const router = useRouter();
  // Stable across renders, so a memoised row is not re-rendered for a new handler.
  return useCallback(
    (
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
    },
    [router],
  );
}

function Stocks({ search }: { search: string }) {
  useRenderCount('Trade.Stocks');
  const open = useOpenAsset(),
    state = useCachedAsync('xstocks', () => system.xstocks(), []);
  useFreshOnReturn(state);
  const all = state.data?.rows;
  const logos = useLogos(useMemo(() => (all ?? []).map((r) => r.symbol), [all]));
  const rows = useMemo(
    () => (all ?? []).filter((r) => matches(`${r.symbol} ${r.name}`, search)),
    [all, search],
  );
  if (state.error) return <InlineError error={state.error} onRetry={state.reload} />;
  if (state.loading) return <LoadingRows count={7} />;
  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: space.s26 }}
      {...scrollProbe('trade-stocks')}
    >
      {rows.length ? (
        rows.map((r) => (
          <StockRow
            key={r.address}
            row={r}
            logo={logos[r.symbol]}
            logoKnown={r.symbol in logos}
            onOpen={open}
          />
        ))
      ) : (
        <EmptyState text={search ? 'No stocks match.' : 'No stocks listed right now.'} />
      )}
    </ScrollView>
  );
}

/** One stock. Memoised on its own figures, so a search keystroke or a logo arriving re-renders only the rows it changes. */
const StockRow = React.memo(function StockRow({
  row: r,
  logo,
  logoKnown,
  onOpen,
}: {
  row: XStockRow;
  logo: string | null | undefined;
  logoKnown: boolean;
  onOpen: ReturnType<typeof useOpenAsset>;
}) {
  const name = r.name.replace(/\s*xStock$/i, '');
  return (
    <Row
      testID="trade-asset-row"
      height={size.rowLg}
      left={
        <AssetMark
          gradient={assetGradient(r.symbol)}
          uri={logo ?? null}
          pending={!logoKnown}
          size={size.mark}
        />
      }
      title={r.symbol}
      secondary={name}
      value={r.price === null ? 'No price' : price(r.price)}
      delta={r.price !== null && r.change24hPct !== null ? percent(r.change24hPct) : undefined}
      deltaTone={r.change24hPct !== null ? pnlTone(r.change24hPct, 1) : undefined}
      figure="market"
      onPress={() =>
        onOpen({ kind: 'stocks', market: r.symbol, name: r.symbol, venue: 'jupiter' }, undefined, {
          price: r.price,
          sub: name,
        })
      }
    />
  );
});

function MemeList({ search }: { search: string }) {
  useRenderCount('Trade.Memes');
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
  const state = useCachedAsync<{
    pools: MemePool[];
    errors?: Error[];
    stale?: boolean;
    observedAt?: string;
  }>(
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
  const quickBuy = useCallback((asset: Asset, amount: string) => setOrder({ asset, amount }), []);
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
      {state.loading || (feed === 'watchlist' && !prefs.ready && !prefs.error) ? (
        <LoadingRows count={7} />
      ) : (
        <ScrollView
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: space.s26 }}
          {...scrollProbe('trade-memes')}
        >
          <>
            {prefs.error ? <InlineError error={prefs.error} /> : null}
            {isMint ? (
              <Row
                title="Open this mint"
                secondary={`${search.trim().slice(0, 6)}…${search.trim().slice(-6)}`}
                onPress={() =>
                  open({
                    kind: 'memes',
                    market: search.trim(),
                    name: search.trim(),
                    venue: 'jupiter',
                  })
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
            ) : null}
            {!state.error && state.data?.stale && state.data.observedAt ? (
              <Text
                variant="secondarySm"
                color={colors.ink45}
                style={{ paddingVertical: space.s6 }}
              >
                {`Prices as of ${clock(state.data.observedAt)}. GeckoTerminal is limiting requests; fresher ones follow.`}
              </Text>
            ) : null}
            {!state.error
              ? (state.data?.errors ?? []).map((e, i) => (
                  <InlineError key={i} error={e} onRetry={state.reload} />
                ))
              : null}
          </>
          {!state.error && rows.length ? (
            rows.map((r) => (
              <MemeRow
                key={`${r.pool}:${r.mint}`}
                pool={r}
                fresh={feed === 'new'}
                quickAmount={quickAmount}
                onOpen={open}
                onQuickBuy={quickBuy}
              />
            ))
          ) : state.error ? null : (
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
          <Button
            label="Advanced token search"
            variant="ghost"
            onPress={() => router.push('/memes')}
          />
        </ScrollView>
      )}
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

/** One meme, with its quick buy. Memoised on the pool and the quick amount. */
const MemeRow = React.memo(function MemeRow({
  pool: r,
  fresh,
  quickAmount,
  onOpen,
  onQuickBuy,
}: {
  pool: MemePool;
  fresh: boolean;
  quickAmount: string | undefined;
  onOpen: ReturnType<typeof useOpenAsset>;
  onQuickBuy: (asset: Asset, amount: string) => void;
}) {
  const asset: Asset = { kind: 'memes', market: r.mint, name: r.symbol, venue: 'jupiter' };
  const risky = /danger|risk|high|warn|fail/i.test(r.safety.badge);
  const checked = !/unchecked|unknown/i.test(r.safety.badge);
  return (
    <Row
      testID="trade-asset-row"
      height={size.rowLg}
      figure="market"
      left={
        <AssetMark gradient={assetGradient(r.symbol)} uri={r.imageUrl ?? null} size={size.mark} />
      }
      title={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {r.symbol}
          </Text>
          {checked ? <MiniBadge label={r.safety.badge} tone={risky ? 'warn' : 'neutral'} /> : null}
        </View>
      }
      secondary={
        fresh && r.createdAt
          ? `${age(r.createdAt)} · MC ${compactMoney(r.marketCapUsd)}`
          : `MC ${compactMoney(r.marketCapUsd)} · Vol ${compactMoney(r.volume24hUsd)}`
      }
      onPress={() => onOpen(asset, undefined, { price: r.priceUsd, sub: r.name, pool: r.pool })}
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="value" figure="market">
              {r.priceUsd == null ? '—' : price(r.priceUsd)}
            </Text>
            {r.change24hPct != null ? (
              <Price variant="delta" tone={pnlTone(r.change24hPct, 1)}>
                {percent(r.change24hPct)}
              </Price>
            ) : null}
          </View>
          <Press
            accessibilityRole="button"
            accessibilityLabel={`Buy ${quickAmount} SOL of ${r.symbol}`}
            disabled={!quickAmount}
            onPress={() => quickAmount && onQuickBuy(asset, quickAmount)}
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
});

function Perps({ search }: { search: string }) {
  useRenderCount('Trade.Perps');
  const state = useCachedAsync(
    'perps:all',
    async () => {
      const result = await shellApi.allPerps();
      return { ...result, errors: result.errors.map((e) => ({ ...e, error: new Error(e.error) })) };
    },
    [],
  );
  useFreshOnReturn(state);
  const open = useOpenAsset();
  const data = state.data?.rows;
  const rows = useMemo(
    () =>
      (data ?? [])
        .filter(({ row }) => matches(`${row.market} ${row.name ?? ''}`, search))
        .sort((a, b) => {
          const rank = (m: string) => {
            const i = MAJORS.indexOf(m.replace(/[-/].*$/, '').toUpperCase());
            return i < 0 ? MAJORS.length : i;
          };
          return rank(a.row.market) - rank(b.row.market) || b.venues.length - a.venues.length;
        }),
    [data, search],
  );
  const [limit, setLimit] = useState(20);
  const logos = useLogos(
    useMemo(
      () => rows.slice(0, limit).map((r) => r.row.market.replace(/[-/].*$/, '')),
      [rows, limit],
    ),
  );
  if (state.error) return <InlineError error={state.error} onRetry={state.reload} />;
  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ gap: space.s12, paddingBottom: space.s26 }}
      {...scrollProbe('trade-perps')}
    >
      <TradePositions kind="perps" />
      {state.loading ? (
        <LoadingRows count={7} />
      ) : (
        <View>
          {/* Venues that would not list their markets, said once rather than a warning row each. */}
          {state.data?.errors.length ? (
            <InlineError
              label={state.data.errors.map((e) => venueName(e.venue)).join(', ')}
              error={state.data.errors[0]!.error}
              onRetry={state.reload}
            />
          ) : null}
          {rows.length ? (
            rows
              .slice(0, limit)
              .map((r) => (
                <PerpRow
                  key={r.row.market}
                  row={r.row}
                  venues={r.venues}
                  logo={logos[r.row.market.replace(/[-/].*$/, '')]}
                  onOpen={open}
                />
              ))
          ) : !state.data?.errors.length ? (
            <EmptyState text="No markets match." />
          ) : null}
          {rows.length > limit ? (
            <Button label="More markets" variant="ghost" onPress={() => setLimit(limit + 20)} />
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

/**
 * One perp market: its mark and how many venues list it. The venues are compared at the person's own size when the
 * order opens, not here: a quote per row asked all eight venues once for every market on the list.
 */
const PerpRow = React.memo(function PerpRow({
  row,
  venues,
  logo,
  onOpen,
}: {
  row: PerpMarket;
  venues: string[];
  logo: string | null | undefined;
  onOpen: ReturnType<typeof useOpenAsset>;
}) {
  useRenderCount('Trade.PerpRow');
  const base = row.market.replace(/[-/].*$/, '');
  return (
    <Row
      testID="trade-asset-row"
      height={size.rowLg}
      figure="market"
      left={
        <AssetMark
          gradient={assetGradient(base)}
          {...perpLogoProps({ [base]: logo ?? null }, base)}
          size={size.mark}
        />
      }
      title={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {row.market}
          </Text>
          {/* The cap as a chip beside the name, the first thing a perps trader reads after the market. */}
          <View
            style={{
              paddingHorizontal: space.s6,
              paddingVertical: 1,
              borderRadius: radius.glyph - 1,
              backgroundColor: alpha(colors.accent, 0.16),
            }}
          >
            <Text variant="tagSm" color={colors.brandLavender}>{`Up to ${row.maxLeverage}×`}</Text>
          </View>
        </View>
      }
      secondary={venues.length > 1 ? `${venues.length} venues` : venueName(venues[0]!)}
      value={row.markPrice == null ? 'No price' : price(row.markPrice)}
      onPress={() =>
        onOpen(
          {
            kind: 'perps',
            market: row.market,
            name: row.market,
            venue: venues[0]!,
            maxLeverage: row.maxLeverage,
          },
          undefined,
          { price: row.markPrice, sub: `Perpetual · up to ${row.maxLeverage}×` },
        )
      }
    />
  );
});

const CHIPS = PREDICT_CHIPS;
type Chip = PredictChip;
const cents = (v: number | null) =>
  v == null ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;

function Predict({ search }: { search: string }) {
  const router = useRouter(),
    open = useOpenAsset();
  // Every venue at once by default: a server without the XORR keeper or Jupiter's region check still lists Triad and World.
  const [chip, setChip] = useState<Chip>('all');
  const [cluster, setCluster] = useState<'devnet' | 'mainnet-beta'>('devnet');
  const [info, setInfo] = useState(false);
  const [picking, setPicking] = useState(false);
  const { accepted, setAccepted } = usePredictionEligibility();
  const { source, venue, rows, blocked, failure, loading, compliance, ours, state, venueList } = usePredictList({
    chip,
    cluster,
    search,
    accepted,
  });
  useFreshOnReturn(state, ours, venueList);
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
      {blocked.length && !failure ? (
        <InlineError
          error={
            new Error(
              `${blocked.map((v) => PREDICT_VENUE_LABEL[v.venue] ?? v.venue).join(' and ')} ${blocked.length > 1 ? 'are' : 'is'} not available on this server; the rest are listed.`,
            )
          }
        />
      ) : null}
      {failure && setupRequired(failure) && !['all', 'triad', 'world'].includes(source) ? (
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
        <InlineError
          error={failure}
          onRetry={source === 'xorr' ? ours.reload : ['all', 'triad', 'world'].includes(source) ? venueList.reload : state.reload}
        />
      ) : loading ? (
        // Card-shaped while the venues answer (a cold read of Triad and World takes the server several seconds).
        [0, 1, 2].map((i) => (
          <SheetCard key={i} padding={space.s16} style={{ gap: space.s12 }}>
            <View style={{ flexDirection: 'row', gap: space.s12 }}>
              <View style={{ flex: 1, gap: space.s8 }}>
                <Placeholder height={16} width={i % 2 ? '70%' : '86%'} color={colors.control} />
                <Placeholder height={11} width="42%" color={colors.control} />
              </View>
              <Placeholder height={28} width={44} color={colors.control} />
            </View>
            <View style={{ flexDirection: 'row', gap: space.s10 }}>
              <Placeholder height={44} width="48.5%" color={colors.control} style={{ borderRadius: radius.square }} />
              <Placeholder height={44} width="48.5%" color={colors.control} style={{ borderRadius: radius.square }} />
            </View>
          </SheetCard>
        ))
      ) : rows.length ? (
        rows.map((r) => {
          const asset: Asset = {
            kind: 'predict',
            market: r.market,
            name: r.name,
            venue: r.venue ?? venue,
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
                {/* The market's odds beside its question, the way a prediction venue leads: the number first. */}
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s12 }}>
                  <Text variant="cardTitle" numberOfLines={3} style={{ flex: 1 }}>
                    {r.name}
                  </Text>
                  {r.yes != null ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="cardTitleLg" figure="market">{`${Math.round(r.yes)}%`}</Text>
                      <Text variant="secondarySm" color={colors.ink45}>
                        chance
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                  <Text
                    variant="secondarySm"
                    color={colors.ink45}
                    numberOfLines={1}
                    style={{ flexShrink: 1 }}
                  >
                    {r.meta}
                  </Text>
                  {r.readOnly ? <MiniBadge label="View only" /> : !r.tradable ? <MiniBadge label="Closed" /> : null}
                </View>
              </Press>
              {r.readOnly ? null : (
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
              )}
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
                : source === 'jupiter'
                  ? 'Jupiter events'
                  : source === 'triad'
                    ? 'Triad Markets'
                    : source === 'world'
                      ? 'World'
                      : 'Prediction markets'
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
            source === 'all'
              ? 'Every venue this server can read, in one list: Triad and the pm-AMM trade here, Jupiter where its region check passes, and World is read from its Solana accounts and trades on world.xyz.'
              : null,
            source === 'world'
              ? 'Read from World’s public Solana accounts. Its prices come from its own fill service, so XORR shows the market and the collateral locked in it, and trading happens on world.xyz.'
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
