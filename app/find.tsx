/**
 * Find — one box for everything on the phone, as Cmd+K is on the desktop (2026-11-13): stocks, perps, the memes being
 * traded, crews and the app's own screens. Markets come from the same cached lists Trade reads, so results are there
 * as you type; crews are searched on the server by name and handle. A group whose read failed says so.
 *
 * `/search` is the Base build's market search and redirects on Solana; this is the Solana build's search.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { system } from '@/data/system';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon, type IconName } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { crewApi } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { findScore } from '@/nav/findScore';
import {
  AssetMark,
  CloseButton,
  InlineError,
  Panel,
  Press,
  Price,
  Screen,
  Text,
  colors,
  percent,
  pnlTone,
  price,
  radius,
  space,
  typeScale,
} from '@/ui';

const PAGES: { title: string; sub: string; href: string; icon: IconName }[] = [
  { title: 'Home', sub: 'Balance and positions', href: '/', icon: 'home' },
  { title: 'Trade', sub: 'Stocks, perps and memes', href: '/trade', icon: 'candles' },
  { title: 'Predict', sub: 'Prediction markets', href: '/predict', icon: 'target' },
  { title: 'Crews', sub: 'Rooms, calls and copies', href: '/crew', icon: 'users' },
  { title: 'Top callers', sub: 'The crews leaderboard', href: '/crew/leaderboard', icon: 'users' },
  { title: 'Discover', sub: 'What is moving today', href: '/discover', icon: 'compass' },
  { title: 'Swipe the market', sub: 'Buy, skip or watch, card by card', href: '/deck', icon: 'compass' },
  { title: 'Watchlist', sub: 'Markets you starred', href: '/watchlist', icon: 'star' },
  {
    title: 'Portfolio',
    sub: 'Value over time, allocation, P&L',
    href: '/portfolio',
    icon: 'activity',
  },
  { title: 'Trade history', sub: 'Every fill with its receipt', href: '/trades', icon: 'receipt' },
  { title: 'Inbox', sub: 'Calls, alerts and your agent', href: '/inbox', icon: 'inbox' },
  { title: 'Price alerts', sub: 'Levels that notify you', href: '/alerts', icon: 'bell' },
  { title: 'Agent', sub: 'Ask the agent', href: '/agent', icon: 'sparkle' },
  { title: 'Deposit', sub: 'Add funds', href: '/deposit', icon: 'plus' },
  { title: 'Send', sub: 'Withdraw to another address', href: '/send', icon: 'send' },
  { title: 'Invite friends', sub: 'Codes for the beta', href: '/invite', icon: 'users' },
  { title: 'Notifications', sub: 'What reaches your phone', href: '/notifications', icon: 'bell' },
  { title: 'Settings', sub: 'Wallet and security', href: '/settings', icon: 'gear' },
  { title: 'Send feedback', sub: 'Tell the team', href: '/feedback', icon: 'chat' },
  { title: 'System status', sub: 'Is everything up', href: '/service-status', icon: 'activity' },
];

const base = (m: string) => m.replace(/[-/].*$/, '').toUpperCase();

export default function Find() {
  const router = useRouter();
  const goBack = useGoBack();
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const crewQuery = useDebounced(q.trim());
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const feed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  const crews = useCachedAsync(
    `crews:discover:${crewQuery}`,
    () => crewApi.list('discover', crewQuery),
    [crewQuery],
  );

  const results = useMemo(() => {
    const pages = PAGES.map((p) => ({ p, s: findScore(`${p.title} ${p.sub}`, query) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, query ? 4 : 6)
      .map((x) => x.p);
    const stockRows = (stocks.data?.rows ?? [])
      .map((r) => ({ r, s: Math.max(findScore(r.symbol, query) + 1, findScore(r.name, query)) }))
      .filter((x) => x.s > (query ? 1 : 0))
      .sort((a, b) => b.s - a.s)
      .slice(0, query ? 8 : 4)
      .map((x) => x.r);
    const perpRows = (perps.data?.rows ?? [])
      .filter(({ row }) => findScore(`${row.market} ${row.name ?? ''}`, query) > 0)
      .slice(0, query ? 6 : 4);
    const memeRows = (feed.data?.pools ?? [])
      .filter((p) => findScore(`${p.symbol} ${p.name} ${p.mint}`, query) > 0)
      .slice(0, query ? 6 : 3);
    return { pages, stockRows, perpRows, memeRows };
  }, [query, stocks.data, perps.data, feed.data]);

  const logos = useLogos([
    ...results.stockRows.map((r) => r.symbol),
    ...results.perpRows.map(({ row }) => base(row.market)),
  ]);
  const crewRows = (crews.data?.crews ?? []).slice(0, query ? 6 : 3);
  const nothing =
    query &&
    !results.pages.length &&
    !results.stockRows.length &&
    !results.perpRows.length &&
    !results.memeRows.length &&
    !crewRows.length &&
    !stocks.loading &&
    !perps.loading;

  const market = (kind: 'stocks' | 'perps' | 'memes', m: string, venue: string) =>
    router.push({ pathname: '/venue-market', params: { kind, venue, market: m } });

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s8,
            height: 46,
            borderRadius: radius.full,
            backgroundColor: colors.control,
            paddingHorizontal: space.s14,
          }}
        >
          <Icon name="search" size={17} color={colors.ink45} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Stocks, perps, memes, crews"
            placeholderTextColor={colors.ink38}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search"
            style={[typeScale.body, { flex: 1, color: colors.ink, height: 44 }]}
          />
          {q ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQ('')}
            >
              <Icon name="close" size={15} color={colors.ink45} />
            </Press>
          ) : null}
        </View>
        <CloseButton onPress={() => goBack()} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s20, paddingTop: space.s18, paddingBottom: space.s30 }}
      >
        {nothing ? (
          <Text variant="meta" align="center" style={{ paddingHorizontal: space.s8 }}>
            {`Nothing matches “${q.trim()}”. Try a ticker like NVDAx, a perp like SOL, or a crew’s name.`}
          </Text>
        ) : null}
        <Group title="Screens" show={results.pages.length > 0}>
          {results.pages.map((p) => (
            <Line
              key={p.href}
              left={<Glyph icon={p.icon} />}
              title={p.title}
              sub={p.sub}
              onPress={() => router.push(p.href as never)}
            />
          ))}
        </Group>
        <Group
          title="Stocks"
          show={results.stockRows.length > 0}
          error={stocks.error}
          retry={stocks.reload}
        >
          {results.stockRows.map((r) => (
            <Line
              key={r.symbol}
              left={
                <AssetMark
                  gradient={assetGradient(r.symbol)}
                  {...logoProps(logos, r.symbol)}
                  size={36}
                />
              }
              title={r.symbol}
              sub={r.name.replace(/\s*xStock$/i, '')}
              value={r.price == null ? undefined : price(r.price)}
              change={r.change24hPct}
              onPress={() => market('stocks', r.symbol, 'jupiter')}
            />
          ))}
        </Group>
        <Group
          title="Perps"
          show={results.perpRows.length > 0}
          error={perps.error}
          retry={perps.reload}
        >
          {results.perpRows.map(({ row, venues }) => (
            <Line
              key={row.market}
              left={
                <AssetMark
                  gradient={assetGradient(base(row.market))}
                  {...perpLogoProps(logos, base(row.market))}
                  size={36}
                />
              }
              title={row.market}
              sub={`Up to ${row.maxLeverage}× · ${venues.length} venue${venues.length === 1 ? '' : 's'}`}
              value={row.markPrice == null ? undefined : price(row.markPrice)}
              onPress={() => market('perps', row.market, venues[0] ?? 'phoenix')}
            />
          ))}
        </Group>
        <Group
          title="Memes"
          show={results.memeRows.length > 0}
          error={feed.error}
          retry={feed.reload}
        >
          {results.memeRows.map((p) => (
            <Line
              key={p.mint}
              left={
                <AssetMark gradient={assetGradient(p.symbol)} uri={p.imageUrl ?? null} size={36} />
              }
              title={p.symbol}
              sub={p.name}
              value={p.priceUsd == null ? undefined : price(p.priceUsd)}
              change={p.change24hPct ?? null}
              onPress={() => market('memes', p.mint, 'jupiter')}
            />
          ))}
        </Group>
        <Group title="Crews" show={crewRows.length > 0} error={crews.error} retry={crews.reload}>
          {crewRows.map((c) => (
            <Line
              key={c.id}
              left={<CrewAvatar name={c.name} size={36} />}
              title={c.name}
              sub={`@${c.handle} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`}
              onPress={() => router.push(`/crew/${c.id}`)}
            />
          ))}
        </Group>
      </ScrollView>
    </Screen>
  );
}

function Group({
  title,
  show,
  error,
  retry,
  children,
}: {
  title: string;
  show: boolean;
  error?: Error;
  retry?: () => void;
  children: React.ReactNode;
}) {
  if (!show && !error) return null;
  // Sanctum's grouped card (2026-11-19): a section title over one grey card of rows, as in Settings.
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="section">{title}</Text>
      {error ? <InlineError label={title} error={error} onRetry={retry} /> : null}
      {show ? (
        <Panel padding={space.s8} style={{ paddingHorizontal: space.s14 }}>
          {children}
        </Panel>
      ) : null}
    </View>
  );
}

function Glyph({ icon }: { icon: IconName }) {
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: colors.control,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={16} color={colors.ink70} />
    </View>
  );
}

function Line({
  left,
  title,
  sub,
  value,
  change,
  onPress,
}: {
  left: React.ReactNode;
  title: string;
  sub?: string;
  value?: string;
  change?: number | null;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${title}${sub ? `, ${sub}` : ''}`}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 56 }}
    >
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text variant="meta" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {value ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="rowValue" figure="market">
            {value}
          </Text>
          {change != null ? (
            <Price variant="delta" tone={pnlTone(change, 1)}>
              {percent(change)}
            </Price>
          ) : null}
        </View>
      ) : null}
    </Press>
  );
}
