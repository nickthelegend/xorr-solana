/**
 * Discover — the whole market at a glance: today's biggest stock moves both ways, the memes people are trading, the perps
 * majors and crews worth joining. Every number is live from the same lists the Trade tab reads (and shares their
 * cache, so this opens instantly once Trade has been seen). Tapping anything opens its page.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDesktop } from '@/desktop/useDesktop';
import { WebDiscover } from '@/web/discover/WebDiscover';
import { useCachedAsync } from '@/data/cache';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { system } from '@/data/system';
import { assetGradient } from '@/design/gradients';
import { useGoBack } from '@/nav/useGoBack';
import type { IconName } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { crewApi } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { venueName } from '@/trade/model';
import { strategyMarket } from '@/strategyMarket/api';
import { instrumentSymbol } from '@/strategyMarket/format';
import { MarketRow } from '@/strategyMarket/parts';
import {
  AssetMark,
  EmptyLine,
  ListRow,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  PanelIcon,
  Press,
  Price,
  Screen,
  SearchField,
  SectionHeader,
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
import { HeaderIcon } from '@/trade/AssetDetail';
import { MemeArt } from '@/home/HomeLists';
import { plainText } from '@/format';

const MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE'];

function PhoneDiscover() {
  const router = useRouter();
  const back = useGoBack();
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const hot = useCachedAsync('memes:trending:', () => memes.feed('trending'), []);
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const crews = useCachedAsync('crews:discover:', () => crewApi.list('discover'), []);
  const listings = useCachedAsync('market:strategies:discover', () => strategyMarket.list({ sort: 'forward_return' }), []);
  const topListings = (listings.data?.strategies ?? []).slice(0, 3);
  const listingLogos = useLogos(topListings.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)));
  const priced = (stocks.data?.rows ?? []).filter(
    (r) => r.price !== null && r.change24hPct !== null,
  );
  const gainers = [...priced].sort((a, b) => b.change24hPct! - a.change24hPct!).slice(0, 6);
  const losers = [...priced].sort((a, b) => a.change24hPct! - b.change24hPct!).slice(0, 6);
  const logos = useLogos([...gainers, ...losers].map((r) => r.symbol).concat(MAJORS));
  const pools = ((hot.data as { pools?: import('@/memes/api').MemePool[] })?.pools ?? []).slice(
    0,
    8,
  );
  const majors = MAJORS.map((m) =>
    perps.data?.rows.find(({ row }) => row.market.replace(/[-/].*$/, '') === m),
  ).filter(Boolean) as NonNullable<typeof perps.data>['rows'];

  const openStock = (symbol: string) =>
    router.push({
      pathname: '/venue-market',
      params: { kind: 'stocks', venue: 'jupiter', market: symbol },
    });
  const sol = perps.data?.rows.find(({ row }) => row.market.replace(/[-/].*$/, '') === 'SOL')?.row;
  const allPools = (hot.data as { pools?: import('@/memes/api').MemePool[] })?.pools ?? [];
  const top = gainers[0];
  // §18 block 3: six tiles, each with one live stat where one is read here. Predict has no cheap count, so none.
  const tiles: { key: string; name: string; icon: IconName; stat: string | null; tone?: 'up' | 'down' | 'neutral'; href: string }[] = [
    {
      key: 'stocks',
      name: 'Stocks',
      icon: 'pie',
      stat: top ? `${top.symbol} ${percent(top.change24hPct!)}` : null,
      tone: top ? pnlTone(top.change24hPct!, 1) : undefined,
      href: '/trade?kind=stocks',
    },
    { key: 'perps', name: 'Perps', icon: 'candles', stat: sol?.markPrice != null ? `SOL ${price(sol.markPrice)}` : null, href: '/trade?kind=perps' },
    { key: 'memes', name: 'Memes', icon: 'sparkle', stat: allPools.length ? `${allPools.length} hot` : null, href: '/trade?kind=memes' },
    { key: 'predict', name: 'Predict', icon: 'target', stat: null, href: '/trade?kind=predict' },
    {
      key: 'market',
      name: 'Strategies',
      icon: 'strategies',
      stat: listings.data ? `${listings.data.total ?? listings.data.strategies.length} listed` : null,
      href: '/market',
    },
    { key: 'crews', name: 'Crews', icon: 'users', stat: crews.data ? `${crews.data.crews.length} public` : null, href: '/crew' },
  ];

  return (
    <Screen>
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <HeaderIcon name="back" label="Back" onPress={back} />
        <Text variant="title" style={{ flex: 1 }}>
          Discover
        </Text>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s24, paddingTop: space.s8, paddingBottom: space.s30 }}
      >
        <SearchField placeholder="Stocks, perps, memes, markets" onPress={() => router.push('/find')} testID="discover-search" />
        {/* OKX Explore's hot categories: a 3×2 grid of tiles, each a door to its list. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 }}>
          {tiles.map((t) => (
            <Press
              key={t.key}
              testID={`discover-tile-${t.key}`}
              accessibilityRole="button"
              accessibilityLabel={`${t.name}${t.stat ? `, ${t.stat}` : ''}`}
              onPress={() => router.push(t.href as never)}
              style={{
                flexGrow: 1,
                flexBasis: '30%',
                height: 104,
                borderRadius: radius.panel,
                backgroundColor: colors.surfaceAlt,
                padding: space.s12,
                justifyContent: 'space-between',
              }}
            >
              {/* Sanctum's tiles (2026-11-19): a round mark, the name, one live stat under it. */}
              <PanelIcon name={t.icon} size={32} tone="accent" />
              <Text variant="rowTitle">{t.name}</Text>
              {t.stat ? (
                <Price variant="pill" figure="market" tone={t.tone ?? 'neutral'} color={t.tone ? undefined : colors.ink55} numberOfLines={1}>
                  {t.stat}
                </Price>
              ) : null}
            </Press>
          ))}
        </View>

        <Section title="Top gainers" onAll={() => router.push('/trade?kind=stocks')}>
          {stocks.error ? <NoticeRow text="Stocks didn\u2019t load" onAction={stocks.reload} /> : null}
          {stocks.loading ? <LoadingRows count={3} /> : null}
          {gainers.slice(0, 4).map((r) => (
            <ListRow
              key={r.address}
              mark={<AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={size.listMark} />}
              title={r.symbol}
              meta={r.name.replace(/\s*xStock$/i, '')}
              value={price(r.price!)}
              change={{ label: percent(r.change24hPct!), tone: pnlTone(r.change24hPct!, 1) }}
              onPress={() => openStock(r.symbol)}
            />
          ))}
        </Section>
        <Section title="Top losers" onAll={() => router.push('/trade?kind=stocks')}>
          {losers.slice(0, 4).map((r) => (
            <ListRow
              key={r.address}
              mark={<AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={size.listMark} />}
              title={r.symbol}
              meta={r.name.replace(/\s*xStock$/i, '')}
              value={price(r.price!)}
              change={{ label: percent(r.change24hPct!), tone: pnlTone(r.change24hPct!, 1) }}
              onPress={() => openStock(r.symbol)}
            />
          ))}
        </Section>
        <Section title="Perps majors" onAll={() => router.push('/trade?kind=perps')}>
          {perps.error ? <NoticeRow text="Perps didn\u2019t load" onAction={perps.reload} /> : null}
          {perps.loading ? <LoadingRows count={3} /> : null}
          {majors.map(({ row, venues }) => {
            const base = row.market.replace(/[-/].*$/, '');
            return (
              <ListRow
                key={row.market}
                mark={<AssetMark gradient={assetGradient(base)} {...perpLogoProps(logos, base)} size={size.listMark} />}
                title={base}
                badge={<MiniBadge label={`${row.maxLeverage}\u00D7`} />}
                meta={venues.length > 1 ? `${venues.length} venues` : venueName(venues[0]!)}
                value={row.markPrice == null ? '\u2014' : price(row.markPrice)}
                onPress={() =>
                  router.push({ pathname: '/venue-market', params: { kind: 'perps', venue: venues[0]!, market: row.market } })
                }
              />
            );
          })}
        </Section>
        <Section title="Hot memes" onAll={() => router.push('/trade?kind=memes')}>
          {hot.error ? <NoticeRow text="Memes didn\u2019t load" onAction={hot.reload} /> : null}
          {hot.loading ? <LoadingRows count={3} /> : null}
          {pools.slice(0, 4).map((p) => (
            <ListRow
              key={p.pool}
              mark={<MemeArt uri={p.imageUrl ?? null} name={p.name} />}
              title={plainText(p.name)}
              meta={p.volume24hUsd != null ? `Vol ${compactMoney(p.volume24hUsd)}` : p.symbol}
              // GeckoTerminal gives no market cap for unverified tokens; their FDV stands in, marked, as on Markets.
              value={
                p.marketCapUsd != null
                  ? compactMoney(p.marketCapUsd)
                  : p.fdvUsd != null
                    ? `${compactMoney(p.fdvUsd)} FDV`
                    : '\u2014'
              }
              change={p.change24hPct != null ? { label: percent(p.change24hPct), tone: pnlTone(p.change24hPct, 1) } : null}
              onPress={() =>
                router.push({
                  pathname: '/venue-market',
                  params: { kind: 'memes', venue: 'jupiter', market: p.mint, ...(p.imageUrl ? { seedImage: p.imageUrl } : {}) },
                })
              }
            />
          ))}
        </Section>
        <Section title="Strategy Market" onAll={() => router.push('/market')}>
          {listings.error ? <NoticeRow text="Strategies didn\u2019t load" onAction={listings.reload} /> : null}
          {listings.loading && !listings.data ? <LoadingRows count={2} /> : null}
          {topListings.map((s, i) => (
            <MarketRow
              key={s.id}
              s={s}
              logos={listingLogos}
              last={i === topListings.length - 1}
              onPress={() => router.push(`/market/${s.id}`)}
            />
          ))}
          {listings.data && !topListings.length ? <EmptyLine title="Nothing listed yet" /> : null}
        </Section>
        <Section title="Crews to join" onAll={() => router.push('/crew')}>
          {crews.error ? <NoticeRow text="Crews didn\u2019t load" onAction={crews.reload} /> : null}
          {(crews.data?.crews ?? []).slice(0, 4).map((c) => (
            <ListRow
              key={c.id}
              mark={<CrewAvatar name={c.name} size={size.listMark} />}
              title={c.name}
              meta={`${c.memberCount} member${c.memberCount === 1 ? '' : 's'} \u00B7 ${c.callCount} call${c.callCount === 1 ? '' : 's'}`}
              valueMeta={<Text variant="pill" color={c.myRole ? colors.ink55 : colors.accent}>{c.myRole ? 'Joined' : 'View'}</Text>}
              onPress={() => router.push(`/crew/${c.id}`)}
            />
          ))}
          {crews.data && !crews.data.crews.length ? <EmptyLine title="No public crews yet" /> : null}
        </Section>
      </ScrollView>
    </Screen>
  );
}

/** A section: its sentence-case title with "See all" (§18 block 4), then its rows. */
function Section({ title, onAll, children }: { title: string; onAll: () => void; children: React.ReactNode }) {
  return (
    <View>
      <SectionHeader title={title} action="See all" onAction={onAll} />
      {children}
    </View>
  );
}

export default function Discover() {
  const desktop = useDesktop();
  return desktop ? <WebDiscover /> : <PhoneDiscover />;
}
