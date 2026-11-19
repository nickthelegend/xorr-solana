/** Four discovery segments, one shared asset page and order sheet. All rows come from live adapters. */
import React, { useCallback, useMemo, useState } from 'react';
import { TourTarget } from '@/tour/TourTarget';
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
import { PREDICT_VENUE_LABEL, usePredictList, type PredictChip } from '@/trade/predictList';
import { VenueStack } from '@/ui/VenueLogo';
import { groupEvents, type Outcome } from '@/predict/events';
import { CategoryRail, EventBlock, FeaturedEvent, TrendingCard, type RailItem } from '@/predict/PredictFeed';
import { useDesktop } from '@/desktop/useDesktop';
import { WebTrade } from '@/web/trade/WebTrade';
import { scrollProbe, useRenderCount } from '@/perf/probe';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';
import { TabFade } from '@/ui/TabFade';
import {
  AssetMark,
  Button,
  ChipTabs,
  ColumnHeader,
  DetailRow,
  EmptyLine,
  InfoButton,
  InfoSheet,
  InlineError,
  ListRow,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  PickerSheet,
  Press,
  Screen,
  SortChip,
  Text,
  TextTabs,
  colors,
  compactMoney,
  percent,
  pnlTone,
  price,
  radius,
  setupRequired,
  size,
  space,
  typeScale,
  SectionHeader,
} from '@/ui';
import { MemeArt } from '@/home/HomeLists';
import { plainText } from '@/format';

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
      {/* G3 level 1 in the header position (OKX's market tabs), the Discover deck's compass at the right end. */}
      <TourTarget id="trade-kinds">
        <TextTabs
          testID="trade-kinds"
          options={KINDS}
          value={kind}
          onChange={(k) => {
            router.setParams({ kind: k });
            setQuery({ kind: k, text: '' });
          }}
          style={{ height: 52 }}
          right={
            <TourTarget id="trade-deck">
              <Press
                testID="trade-deck"
                accessibilityRole="button"
                accessibilityLabel="Swipe the market, card by card"
                onPress={() => router.push('/deck')}
                hitHeight={size.hit}
                hitWidth={size.hit}
                style={{
                  width: size.headerButton,
                  height: size.headerButton,
                  borderRadius: radius.full,
                  backgroundColor: colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="compass" size={18} color={colors.ink} />
              </Press>
            </TourTarget>
          }
        />
      </TourTarget>
      <SearchField
        value={search}
        onChange={(text) => setQuery({ kind, text })}
        placeholder={
          kind === 'memes'
            ? 'Search or paste a mint'
            : kind === 'predict'
              ? 'Search markets'
              : kind === 'perps'
                ? 'Search perps'
                : 'Search stocks'
        }
      />
      {/* A new market fades in under the tabs; the rows then arrive one after another. */}
      <TabFade tab={kind} style={{ flex: 1 }}>
        {kind === 'stocks' ? (
          <Stocks search={search} />
        ) : kind === 'memes' ? (
          <MemeList search={search} />
        ) : kind === 'perps' ? (
          <Perps search={search} />
        ) : (
          <Predict search={search} />
        )}
      </TabFade>
    </Screen>
  );
}

/** The list's search: 40 tall, radius 20, `inputBg` (LAYOUT-BLUEPRINT §2 block 2). It filters as you type. */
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
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s8,
        marginTop: space.s4,
        marginBottom: space.s12,
        paddingHorizontal: space.s14,
        height: size.search,
        borderRadius: radius.card,
        backgroundColor: colors.inputBg,
      }}
    >
      <Icon name="search" size={16} color={colors.ink55} />
      <TextInput
        accessibilityLabel="Search trade markets"
        placeholder={placeholder}
        placeholderTextColor={colors.ink55}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[typeScale.body, { flex: 1, color: colors.ink, height: size.search }]}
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

/** The xStock sectors the server names, in the blueprint's short labels and order; any other sector keeps its name. */
const SECTOR_LABEL: Readonly<Record<string, string>> = {
  Technology: 'Tech',
  'Consumer Discretionary': 'Consumer',
  Financials: 'Financials',
  'Communication Services': 'Comms',
  'Index funds': 'ETFs',
};
const SECTOR_ORDER = Object.keys(SECTOR_LABEL);

type StockSort = 'move' | 'az';
const STOCK_SORTS = [
  { value: 'move', label: 'Top movers' },
  { value: 'az', label: 'A\u2013Z' },
] as const;

/**
 * Stocks (LAYOUT-BLUEPRINT §2a): sector chips with the sort at the right end, Hyperliquid's column header, and rows of
 * the real logo, the xStock ticker over the company, and the price over a filled 24h pill. The sort is the 24h move or
 * A–Z: the list has no volume or market cap per xStock, so it does not offer those sorts.
 */
function Stocks({ search }: { search: string }) {
  useRenderCount('Trade.Stocks');
  const open = useOpenAsset(),
    state = useCachedAsync('xstocks', () => system.xstocks(), []);
  useFreshOnReturn(state);
  const [sector, setSector] = useState('all');
  const [sort, setSort] = useState<StockSort>('move');
  const [picking, setPicking] = useState(false);
  const all = state.data?.rows;
  const logos = useLogos(useMemo(() => (all ?? []).map((r) => r.symbol), [all]));
  const sectors = useMemo(
    () =>
      [...(state.data?.sectors ?? [])].sort(
        (x, y) => (SECTOR_ORDER.indexOf(x) + 1 || 99) - (SECTOR_ORDER.indexOf(y) + 1 || 99),
      ),
    [state.data?.sectors],
  );
  const rows = useMemo(
    () =>
      (all ?? [])
        .filter((r) => matches(`${r.symbol} ${r.name}`, search) && (sector === 'all' || r.sector === sector))
        .sort((x, y) =>
          sort === 'az'
            ? x.symbol.localeCompare(y.symbol)
            : Math.abs(y.change24hPct ?? -1) - Math.abs(x.change24hPct ?? -1),
        ),
    [all, search, sector, sort],
  );
  if (state.error) return <NoticeRow text={'Stocks didn\u2019t load'} onAction={state.reload} />;
  if (state.loading) return <LoadingRows count={7} />;
  return (
    <View style={{ flex: 1 }}>
      <ChipTabs
        testID="trade-sectors"
        options={[
          { value: 'all', label: 'All' },
          ...sectors.map((x) => ({ value: x, label: SECTOR_LABEL[x] ?? x })),
        ]}
        value={sector}
        onChange={setSector}
        trailing={
          <SortChip
            label={sort === 'move' ? '24h move' : 'A\u2013Z'}
            accessibilityLabel="Sort stocks"
            onPress={() => setPicking(true)}
          />
        }
      />
      <ColumnHeader left="Name" right={'Price \u00B7 24h'} style={{ marginTop: space.s8 }} />
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: TAB_ROOM }}
        {...scrollProbe('trade-stocks')}
      >
        {rows.length ? (
          rows.map((r, i) => (
            <ListRise key={r.address} index={i}>
              <StockRow row={r} logo={logos[r.symbol]} logoKnown={r.symbol in logos} onOpen={open} />
            </ListRise>
          ))
        ) : (
          <EmptyLine title={search ? 'No stocks match' : 'Nothing listed here'} line={search ? `Nothing for \u201C${search}\u201D` : undefined} />
        )}
      </ScrollView>
      {picking ? (
        <PickerSheet
          title="Sort stocks"
          options={STOCK_SORTS.map((o) => ({ value: o.value, label: o.label }))}
          value={sort}
          onChange={(v) => setSort(v as StockSort)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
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
    <ListRow
      testID="trade-asset-row"
      mark={<AssetMark gradient={assetGradient(r.symbol)} uri={logo ?? null} pending={!logoKnown} size={size.listMark} />}
      title={r.symbol}
      meta={name}
      value={r.price === null ? '\u2014' : price(r.price)}
      change={
        r.price !== null && r.change24hPct !== null
          ? { label: percent(r.change24hPct), tone: pnlTone(r.change24hPct, 1) }
          : null
      }
      onPress={() =>
        onOpen({ kind: 'stocks', market: r.symbol, name: r.symbol, venue: 'jupiter' }, undefined, {
          price: r.price,
          sub: name,
        })
      }
    />
  );
});

/** The floating tab bar plus 12 (G1), so a list's last row clears it. */
const TAB_ROOM = 60 + space.s12 + space.s26;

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
  const limited = !!state.error && /limiting requests|HTTP 429/i.test(state.error.message);
  return (
    <View style={{ flex: 1 }}>
      <ChipTabs
        testID="trade-meme-feeds"
        options={[
          { value: 'trending', label: 'Hot' },
          { value: 'new', label: 'New' },
          { value: 'watchlist', label: 'Saved' },
        ]}
        value={feed}
        onChange={setFeed}
        trailing={
          <SortChip
            label={`${quickAmount ?? '\u2014'} SOL`}
            accessibilityLabel={`Quick buy amount ${quickAmount ?? ''} SOL`}
            onPress={() => prefs.ready && setPicking(true)}
          />
        }
      />
      {/* The feed returns one window, so the time row is a single label until it carries 5m, 1h and 6h (data gap). */}
      <ColumnHeader left={'Token \u00B7 Vol \u00B7 Age'} right={'MC \u00B7 24h'} style={{ marginTop: space.s8 }} />
      {state.loading || (feed === 'watchlist' && !prefs.ready && !prefs.error) ? (
        <LoadingRows count={7} />
      ) : (
        <ScrollView
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: TAB_ROOM }}
          {...scrollProbe('trade-memes')}
        >
          <View style={{ gap: space.s8, paddingTop: space.s8 }}>
            {prefs.error ? <NoticeRow text={'Saved tokens didn\u2019t load'} /> : null}
            {limited ? (
              <NoticeRow text="GeckoTerminal is limiting requests" onAction={state.reload} />
            ) : state.error ? (
              <NoticeRow text={'Meme prices didn\u2019t load'} onAction={state.reload} />
            ) : null}
            {!state.error && state.data?.stale && state.data.observedAt ? (
              <NoticeRow text={`Prices as of ${clock(state.data.observedAt)} \u00B7 rate limited`} />
            ) : null}
            {!state.error && state.data?.errors?.length ? (
              <NoticeRow
                text={`${state.data.errors.length} saved ${state.data.errors.length === 1 ? 'token' : 'tokens'} didn\u2019t answer`}
                onAction={state.reload}
              />
            ) : null}
          </View>
          {isMint ? (
            <ListRow
              title="Open this mint"
              meta={`${search.trim().slice(0, 6)}\u2026${search.trim().slice(-6)}`}
              onPress={() => open({ kind: 'memes', market: search.trim(), name: search.trim(), venue: 'jupiter' })}
            />
          ) : null}
          {!state.error && rows.length ? (
            rows.map((r, i) => (
              <ListRise key={`${r.pool}:${r.mint}`} index={i}>
                <MemeRow pool={r} quickAmount={quickAmount} onOpen={open} onQuickBuy={quickBuy} />
              </ListRise>
            ))
          ) : state.error ? null : (
            <EmptyLine
              title={
                feed === 'watchlist'
                  ? search
                    ? 'No saved tokens match'
                    : 'Nothing saved yet'
                  : search
                    ? 'No tokens match'
                    : 'No tokens right now'
              }
              line={feed === 'watchlist' && !search ? 'Star a token to keep it here' : undefined}
            />
          )}
          <Press
            accessibilityRole="link"
            accessibilityLabel="Advanced token search"
            onPress={() => router.push('/memes')}
            hitHeight={size.hit}
            style={{ alignSelf: 'center', paddingVertical: space.s16 }}
          >
            <Text variant="pill" color={colors.accent}>
              Advanced token search
            </Text>
          </Press>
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
            <Text variant="meta" style={{ paddingTop: space.s12 }}>
              Edit presets from any meme order.
            </Text>
          }
        />
      ) : null}
      {order ? (
        <OrderSheet asset={order.asset} action="buy" initialAmount={order.amount} onClose={() => setOrder(undefined)} />
      ) : null}
    </View>
  );
}

/**
 * One meme, pump.fun's row (LAYOUT-BLUEPRINT §2d): the art as a 44 square, the name with XORR's safety badge, volume and
 * age on line 2, market cap first on the right over a filled 24h pill, and the quick-buy square outside it. The price
 * is on the meme page, with subscript zeros. Memoised on the pool and the quick amount.
 */
const MemeRow = React.memo(function MemeRow({
  pool: r,
  quickAmount,
  onOpen,
  onQuickBuy,
}: {
  pool: MemePool;
  quickAmount: string | undefined;
  onOpen: ReturnType<typeof useOpenAsset>;
  onQuickBuy: (asset: Asset, amount: string) => void;
}) {
  const asset: Asset = { kind: 'memes', market: r.mint, name: r.symbol, venue: 'jupiter' };
  const risky = /danger|risk|high|warn|fail/i.test(r.safety.badge);
  const checked = !/unchecked|unknown/i.test(r.safety.badge);
  const meta = [
    r.volume24hUsd != null ? `Vol ${compactMoney(r.volume24hUsd)}` : null,
    r.createdAt ? age(r.createdAt) : null,
  ]
    .filter(Boolean)
    .join(' \u00B7 ');
  return (
    <ListRow
      testID="trade-asset-row"
      mark={<MemeArt uri={r.imageUrl ?? null} name={r.name} />}
      title={plainText(r.name)}
      badge={checked ? <MiniBadge label={r.safety.badge} tone={risky ? 'warn' : 'neutral'} /> : null}
      meta={meta || r.symbol}
      // GeckoTerminal gives no market cap for unverified tokens; their fully diluted value stands in, marked as such.
      value={
        r.marketCapUsd != null
          ? compactMoney(r.marketCapUsd)
          : r.fdvUsd != null
            ? `${compactMoney(r.fdvUsd)} FDV`
            : '\u2014'
      }
      change={r.change24hPct != null ? { label: percent(r.change24hPct), tone: pnlTone(r.change24hPct, 1) } : null}
      onPress={() => onOpen(asset, undefined, { price: r.priceUsd, sub: r.name, pool: r.pool, image: r.imageUrl ?? null })}
      trailing={
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Buy ${quickAmount} SOL of ${r.symbol}`}
          disabled={!quickAmount}
          onPress={() => quickAmount && onQuickBuy(asset, quickAmount)}
          hitHeight={size.hit}
          hitWidth={size.hit}
          style={{
            width: size.quickBuy,
            height: size.quickBuy,
            borderRadius: space.s10,
            backgroundColor: colors.accentBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="plus" size={18} color={colors.accent} strokeWidth={2.6} />
        </Press>
      }
    />
  );
});

type PerpFilter = 'all' | 'majors' | 'memes' | 'stocks';
type PerpSort = 'majors' | 'leverage';
const PERP_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'majors', label: 'Majors' },
  { value: 'memes', label: 'Memes' },
  { value: 'stocks', label: 'Stocks' },
] as const;
const PERP_SORTS = [
  { value: 'majors', label: 'Majors first' },
  { value: 'leverage', label: 'Max leverage' },
] as const;
/** Which list a base asset belongs to. "New" waits for a listing date from the venues (the blueprint's data gap). */
const PERP_GROUP: Readonly<Record<Exclude<PerpFilter, 'all'>, readonly string[]>> = {
  majors: ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'SUI', 'HYPE', 'JUP', 'AVAX', 'LTC', 'LINK', 'ADA'],
  memes: ['BONK', 'WIF', 'POPCAT', 'PENGU', 'FARTCOIN', 'TRUMP', 'PNUT', 'MEW', 'BOME', 'MOODENG', 'GOAT', 'PEPE', 'SHIB'],
  stocks: ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'COIN', 'MSTR', 'SPY', 'QQQ', 'HOOD', 'CRCL', 'XAU'],
};
const perpBase = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();

/**
 * Perps (LAYOUT-BLUEPRINT §2b, Hyperliquid's market list): chips, the column header, and rows of the logo, the market
 * with its leverage badge over how many venues list it, and the mark price over the underlying's 24h move (the server
 * adds it, since no venue reports one); venues that did not answer merge into one notice.
 */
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
  const [filter, setFilter] = useState<PerpFilter>('all');
  const [sort, setSort] = useState<PerpSort>('majors');
  const [picking, setPicking] = useState(false);
  const data = state.data?.rows;
  const rows = useMemo(
    () =>
      (data ?? [])
        .filter(
          ({ row }) =>
            matches(`${row.market} ${row.name ?? ''}`, search) &&
            (filter === 'all' || PERP_GROUP[filter].includes(perpBase(row.market))),
        )
        .sort((a, b) => {
          if (sort === 'leverage') return b.row.maxLeverage - a.row.maxLeverage;
          const rank = (m: string) => {
            const i = MAJORS.indexOf(perpBase(m));
            return i < 0 ? MAJORS.length : i;
          };
          return rank(a.row.market) - rank(b.row.market) || b.venues.length - a.venues.length;
        }),
    [data, search, filter, sort],
  );
  const [limit, setLimit] = useState(20);
  const logos = useLogos(
    useMemo(() => rows.slice(0, limit).map((r) => r.row.market.replace(/[-/].*$/, '')), [rows, limit]),
  );
  if (state.error) return <NoticeRow text={'Perp markets didn\u2019t load'} onAction={state.reload} />;
  const failed = state.data?.errors ?? [];
  return (
    <View style={{ flex: 1 }}>
      <ChipTabs
        testID="trade-perp-filters"
        options={PERP_FILTERS}
        value={filter}
        onChange={setFilter}
        trailing={
          <SortChip
            label={sort === 'leverage' ? 'Leverage' : 'Majors'}
            accessibilityLabel="Sort perps"
            onPress={() => setPicking(true)}
          />
        }
      />
      {failed.length ? (
        <NoticeRow
          testID="trade-perp-failed"
          text={`${failed.map((e) => venueName(e.venue)).join(', ')} didn\u2019t answer`}
          onAction={state.reload}
          style={{ marginTop: space.s8 }}
        />
      ) : null}
      <ColumnHeader left="Market" right={'Price \u00B7 24h'} style={{ marginTop: space.s8 }} />
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: TAB_ROOM }}
        {...scrollProbe('trade-perps')}
      >
        <TradePositions kind="perps" />
        {state.loading ? (
          <LoadingRows count={7} />
        ) : rows.length ? (
          rows
            .slice(0, limit)
            .map((r, i) => (
              <ListRise key={r.row.market} index={i}>
                <PerpRow
                  row={r.row}
                  venues={r.venues}
                  change24hPct={r.change24hPct}
                  logo={logos[r.row.market.replace(/[-/].*$/, '')]}
                  onOpen={open}
                />
              </ListRise>
            ))
        ) : (
          <EmptyLine title="No markets match" />
        )}
        {rows.length > limit ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel="More markets"
            onPress={() => setLimit(limit + 20)}
            hitHeight={size.hit}
            style={{ alignSelf: 'center', paddingVertical: space.s16 }}
          >
            <Text variant="pill" color={colors.accent}>
              More markets
            </Text>
          </Press>
        ) : null}
      </ScrollView>
      {picking ? (
        <PickerSheet
          title="Sort perps"
          options={PERP_SORTS.map((o) => ({ value: o.value, label: o.label }))}
          value={sort}
          onChange={(v) => setSort(v as PerpSort)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

/** The markets people come for first; everything else follows by how many venues list it. */
const MAJORS = ['SOL', 'BTC', 'ETH', 'JUP', 'BONK', 'WIF', 'HYPE', 'XRP', 'DOGE', 'SUI', 'NVDA', 'TSLA', 'AAPL', 'XAU'];

/**
 * One perp market: its mark, its leverage, and how many venues list it. The venues are compared at the person's own
 * size when the order opens, not here: a quote per row asked all eight venues once for every market on the list.
 */
const PerpRow = React.memo(function PerpRow({
  row,
  venues,
  change24hPct,
  logo,
  onOpen,
}: {
  row: PerpMarket;
  venues: string[];
  /** The underlying's 24h move, from the server (`venues/perps/index.ts` dayMoves); null when no source knows it. */
  change24hPct: number | null | undefined;
  logo: string | null | undefined;
  onOpen: ReturnType<typeof useOpenAsset>;
}) {
  useRenderCount('Trade.PerpRow');
  const base = row.market.replace(/[-/].*$/, '');
  return (
    <ListRow
      testID="trade-asset-row"
      mark={<AssetMark gradient={assetGradient(base)} {...perpLogoProps({ [base]: logo ?? null }, base)} size={size.listMark} />}
      title={base}
      badge={<MiniBadge label={`${row.maxLeverage}\u00D7`} />}
      // The venues listing it, as their real logos (2026-11-19), then how many.
      meta={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <VenueStack venues={venues} size={16} max={4} />
          <Text variant="meta" numberOfLines={1}>
            {venues.length > 1 ? `${venues.length} venues` : venueName(venues[0]!)}
          </Text>
        </View>
      }
      value={row.markPrice == null ? '\u2014' : price(row.markPrice)}
      change={
        row.markPrice == null
          ? null
          : change24hPct == null
            ? { label: '\u2014', tone: 'neutral' }
            : { label: percent(change24hPct), tone: pnlTone(change24hPct, 1) }
      }
      onPress={() =>
        onOpen(
          { kind: 'perps', market: row.market, name: row.market, venue: venues[0]!, maxLeverage: row.maxLeverage },
          undefined,
          { price: row.markPrice, sub: `Perpetual \u00B7 up to ${row.maxLeverage}\u00D7` },
        )
      }
    />
  );
});

type Chip = PredictChip;
/**
 * The phone's category rail (Polymarket's Home · MLB · Pro row): every venue at once, the venues' own categories across
 * them, then the sources that are lists of their own.
 */
const PREDICT_RAIL: readonly RailItem[] = [
  { value: 'all', label: 'All', icon: 'compass' },
  { value: 'politics', label: 'Politics', icon: 'users' },
  { value: 'sports', label: 'Sports', icon: 'target' },
  { value: 'crypto', label: 'Crypto', icon: 'candles' },
  { value: 'culture', label: 'Culture', icon: 'sparkle' },
  { value: 'xorr', label: 'Hourly', icon: 'history' },
  { value: 'world', label: 'World', icon: 'grid' },
  { value: 'pmamm', label: 'pm-AMM', icon: 'pulse' },
];
const RAIL_CATEGORIES = new Set(['politics', 'sports', 'crypto', 'culture']);

function Predict({ search }: { search: string }) {
  const router = useRouter(),
    open = useOpenAsset();
  // Every venue at once by default: a server without the XORR keeper or Jupiter's region check still lists Triad and World.
  const [rail, setRail] = useState<string>('all');
  const chip: Chip = rail === 'xorr' || rail === 'world' || rail === 'pmamm' ? rail : 'all';
  const category = RAIL_CATEGORIES.has(rail) ? rail : null;
  const [cluster, setCluster] = useState<'devnet' | 'mainnet-beta'>('devnet');
  const [info, setInfo] = useState(false);
  const [picking, setPicking] = useState(false);
  const { accepted, setAccepted } = usePredictionEligibility();
  const { source, venue, rows, blocked, failure, loading, compliance, ours, state, venueList } = usePredictList({
    chip,
    cluster,
    search,
    accepted,
    category,
    limit: 40,
  });
  const events = useMemo(() => groupEvents(rows), [rows]);
  // Polymarket's banner: the busiest open event with several outcomes, when the list is long enough to carry one.
  const featured =
    !search && events.length >= 4 ? (events.find((e) => !e.binary && e.tradable && !e.readOnly) ?? null) : null;
  const trending = featured
    ? [
        ...events.filter((e) => e !== featured && e.trending && e.tradable && !e.readOnly),
        ...events.filter((e) => e !== featured && !e.trending && e.tradable && !e.readOnly),
      ].slice(0, 6)
    : [];
  const listed = events.filter((e) => e !== featured);
  const openOutcome = (o: Outcome, action?: Action) =>
    open(
      {
        kind: 'predict',
        market: o.row.market,
        name: o.row.name,
        venue: o.row.venue ?? venue,
        ...(source === 'xorr' ? { cluster } : {}),
      },
      action,
    );
  useFreshOnReturn(state, ours, venueList);
  const setup = failure && setupRequired(failure) && !['all', 'triad', 'world'].includes(source) ? setupRequired(failure) : null;
  return (
    <View style={{ flex: 1 }}>
      <CategoryRail
        items={PREDICT_RAIL}
        value={rail}
        onChange={setRail}
        trailing={<InfoButton onPress={() => setInfo(true)} accessibilityLabel="About these markets" />}
      />
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: TAB_ROOM }}
      >
        <View style={{ gap: space.s8, paddingTop: space.s8 }}>
          {source === 'xorr' ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel="Choose network"
              onPress={() => setPicking(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, minHeight: size.noticeRow }}
            >
              <Text variant="meta" style={{ flex: 1 }}>
                Hourly SOL, BTC, ETH and stock markets
              </Text>
              <MiniBadge label={cluster === 'devnet' ? 'Devnet' : 'Mainnet'} tone={cluster === 'devnet' ? 'warn' : 'neutral'} />
            </Press>
          ) : null}
          {source === 'jupiter' && !state.error && compliance.data && !compliance.data.allowed ? (
            <NoticeRow text="Confirm you can trade Jupiter events" action="Review" onAction={() => setInfo(true)} />
          ) : null}
          {blocked.length && !failure ? (
            <NoticeRow
              testID="trade-predict-blocked"
              text={`${blocked.map((v) => PREDICT_VENUE_LABEL[v.venue] ?? v.venue).join(', ')} not available here`}
              onInfo={() => setInfo(true)}
            />
          ) : null}
        </View>
        <TradePositions kind="predict" source={venue} title="Your positions" accepted={accepted} />
        {setup ? (
          <NoticeRow
            text={source === 'xorr'
      ? 'Setup required \u00B7 XORR Markets aren\u2019t running here'
      : setupRequired(failure)!.names.includes('PREDICT_REGION_SECRET')
        ? 'Setup required \u00B7 Jupiter needs a region check'
        : 'Setup required \u00B7 Jupiter events aren\u2019t set up here'}
            onInfo={() => setInfo(true)}
            style={{ marginTop: space.s8 }}
          />
        ) : failure ? (
          <NoticeRow
            text={'Markets didn\u2019t load'}
            onAction={source === 'xorr' ? ours.reload : ['all', 'triad', 'world'].includes(source) ? venueList.reload : state.reload}
            style={{ marginTop: space.s8 }}
          />
        ) : loading ? (
          <LoadingRows count={5} />
        ) : events.length ? (
          <View style={{ gap: space.s16, paddingTop: space.s8 }}>
            {featured ? (
              <Rise index={0}>
                <FeaturedEvent event={featured} onOpen={() => openOutcome(featured.outcomes[0]!)} />
              </Rise>
            ) : null}
            {trending.length ? (
              <View style={{ gap: space.s8 }}>
                <Rise index={1}>
                  <SectionHeader title="Trending" />
                </Rise>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s8 }}>
                  {trending.map((e, i) => (
                    <ListRise key={e.key} index={i} from={1}>
                      <TrendingCard event={e} onOpen={() => openOutcome(e.outcomes[0]!)} />
                    </ListRise>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <View>
              <Rise index={2}>
                <SectionHeader
                  title={
                    category
                      ? (PREDICT_RAIL.find((r) => r.value === category)?.label ?? 'Markets')
                      : source === 'xorr'
                        ? 'XORR Markets'
                        : source === 'world'
                          ? 'World'
                          : source === 'pmamm'
                            ? 'pm-AMM'
                            : 'All markets'
                  }
                />
              </Rise>
              {listed.map((e, i) => (
                <ListRise key={e.key} index={i} from={2}>
                  <EventBlock event={e} onOpen={(o) => openOutcome(o)} onBuy={(o) => openOutcome(o, o.side)} />
                </ListRise>
              ))}
            </View>
          </View>
        ) : (
          <EmptyLine title={search ? 'No markets match' : category ? 'No live markets in this category' : 'No live markets right now'} />
        )}
        {source === 'xorr' ? (
          <ListRow
            title="Market activity"
            meta="Wallets, trades and volume, read from chain"
            onPress={() => router.push({ pathname: '/stats', params: { cluster } })}
          />
        ) : null}
      </ScrollView>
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
            setup
              ? source === 'xorr'
                ? 'This server has no market keeper, so it has no hourly markets to list. The other tabs keep working.'
                : setup.names.includes('PREDICT_REGION_SECRET')
                  ? 'Prediction events are only open where they are allowed, and this server cannot check that yet, so they stay closed. XORR Markets and the other tabs keep working.'
                  : 'This server has no Jupiter key, so it cannot list these events yet. XORR Markets and the other tabs keep working.'
              : null,
            setup ? `Setup required: ${setup.names.join(', ')}` : null,
            blocked.length && !failure
              ? `${blocked.map((v) => PREDICT_VENUE_LABEL[v.venue] ?? v.venue).join(' and ')} ${blocked.length > 1 ? 'are' : 'is'} not available on this server; the rest are listed.`
              : null,
            source === 'xorr'
              ? 'Recurring hourly and daily markets on SOL, BTC, ETH and top xStocks, created by the XORR keeper on the pm-AMM and settled from the Pyth price at the end time.'
              : null,
            source === 'xorr' && cluster === 'devnet'
              ? 'You are viewing the devnet preview, which uses test mUSDC. Mainnet XORR Markets are not live yet.'
              : null,
            source === 'xorr' ? ours.data?.oracleNotice : null,
            source === 'pmamm' ? 'Every live pm-AMM market on Solana. Categories are not recorded on chain.' : null,
            source === 'all'
              ? 'Every venue this server can read, in one list: Triad and the pm-AMM trade here, Jupiter where its region check passes, and World is read from its Solana accounts and trades on world.xyz.'
              : null,
            source === 'world'
              ? 'Read from World\u2019s public Solana accounts. Its prices come from its own fill service, so XORR shows the market and the collateral locked in it, and trading happens on world.xyz.'
              : null,
            compliance.data?.text,
          ]}
          onClose={() => setInfo(false)}
        >
          {compliance.error ? <InlineError error={compliance.error} onRetry={compliance.reload} /> : null}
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
              label={accepted ? 'Withdraw my eligibility confirmation' : 'I meet Jupiter\u2019s requirements'}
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
            { value: 'devnet', label: 'Devnet preview', detail: 'Test mUSDC \u00B7 keeper running' },
            { value: 'mainnet-beta', label: 'Mainnet', detail: 'USDC \u00B7 not live yet' },
          ]}
        />
      ) : null}
    </View>
  );
}

/** "14:05" in the phone's own clock, for when a list says how old it is. */
function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
