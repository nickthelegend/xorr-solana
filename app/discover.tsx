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
  BackButton,
  IconButton,
  InlineError,
  Placeholder,
  Press,
  Price,
  Screen,
  SheetCard,
  Text,
  colors,
  compactMoney,
  percent,
  pnlTone,
  price,
  space,
} from '@/ui';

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

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={back} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Discover
        </Text>
        <IconButton
          name="search"
          accessibilityLabel="Search markets"
          onPress={() => router.push('/trade')}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        // Edge to edge, with the gutter put back inside, so the rails below can run out past it.
        style={{ marginHorizontal: -space.gutter }}
        contentContainerStyle={{
          gap: space.s26,
          paddingTop: space.s18,
          paddingBottom: space.s30,
          paddingHorizontal: space.gutter,
        }}
      >
        <Section title="Strategy Market" onAll={() => router.push('/market')}>
          <Text variant="secondarySm" color={colors.ink45}>
            Strategies with a sealed live record on Solana and an honest luck score. Follow one, or sell your own.
          </Text>
          {listings.error ? <InlineError error={listings.error} onRetry={listings.reload} /> : null}
          {listings.loading && !listings.data ? (
            <Placeholder height={88} />
          ) : topListings.length === 0 && listings.data ? (
            <Text variant="secondary" color={colors.ink45}>
              Nothing listed yet.
            </Text>
          ) : (
            <View>
              {topListings.map((s, i) => (
                <MarketRow
                  key={s.id}
                  s={s}
                  logos={listingLogos}
                  last={i === topListings.length - 1}
                  onPress={() => router.push(`/market/${s.id}`)}
                />
              ))}
            </View>
          )}
        </Section>
        <Section title="Top gainers" onAll={() => router.push('/trade?kind=stocks')}>
          {stocks.error ? <InlineError error={stocks.error} onRetry={stocks.reload} /> : null}
          <Rail loading={stocks.loading}>
            {gainers.map((r) => (
              <MoverCard
                key={r.address}
                mark={
                  <AssetMark
                    gradient={assetGradient(r.symbol)}
                    {...logoProps(logos, r.symbol)}
                    size={36}
                  />
                }
                title={r.symbol}
                value={price(r.price!)}
                change={r.change24hPct!}
                onPress={() => openStock(r.symbol)}
              />
            ))}
          </Rail>
        </Section>
        <Section title="Top losers" onAll={() => router.push('/trade?kind=stocks')}>
          <Rail loading={stocks.loading}>
            {losers.map((r) => (
              <MoverCard
                key={r.address}
                mark={
                  <AssetMark
                    gradient={assetGradient(r.symbol)}
                    {...logoProps(logos, r.symbol)}
                    size={36}
                  />
                }
                title={r.symbol}
                value={price(r.price!)}
                change={r.change24hPct!}
                onPress={() => openStock(r.symbol)}
              />
            ))}
          </Rail>
        </Section>
        <Section title="Perps majors" onAll={() => router.push('/trade?kind=perps')}>
          {perps.error ? <InlineError error={perps.error} onRetry={perps.reload} /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s10 }}>
            {perps.loading
              ? [0, 1, 2, 3].map((i) => <Placeholder key={i} width="47%" height={92} />)
              : majors.map(({ row, venues }) => {
                  const base = row.market.replace(/[-/].*$/, '');
                  return (
                    <Press
                      key={row.market}
                      style={{ width: '48%' }}
                      accessibilityRole="button"
                      accessibilityLabel={`${row.market} perpetual`}
                      onPress={() =>
                        router.push({
                          pathname: '/venue-market',
                          params: { kind: 'perps', venue: venues[0]!, market: row.market },
                        })
                      }
                    >
                      <SheetCard padding={space.s14} style={{ gap: space.s8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                          <AssetMark
                            gradient={assetGradient(base)}
                            {...perpLogoProps(logos, base)}
                            size={28}
                          />
                          <Text variant="rowPrimary">{base}</Text>
                        </View>
                        <Text variant="cardTitleLg" figure="market">
                          {row.markPrice == null ? '—' : price(row.markPrice)}
                        </Text>
                        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                          {venues.length > 1 ? `${venues.length} venues` : venueName(venues[0]!)} ·{' '}
                          {row.maxLeverage}×
                        </Text>
                      </SheetCard>
                    </Press>
                  );
                })}
          </View>
        </Section>
        <Section title="Hot memes" onAll={() => router.push('/trade?kind=memes')}>
          {hot.error ? <InlineError error={hot.error} onRetry={hot.reload} /> : null}
          <Rail loading={hot.loading}>
            {pools.map((p) => (
              <MoverCard
                key={p.pool}
                mark={
                  <AssetMark
                    gradient={assetGradient(p.symbol)}
                    uri={p.imageUrl ?? null}
                    size={36}
                  />
                }
                title={p.symbol}
                value={p.priceUsd == null ? '—' : price(p.priceUsd)}
                change={p.change24hPct ?? null}
                sub={`Vol ${compactMoney(p.volume24hUsd)}`}
                onPress={() =>
                  router.push({
                    pathname: '/venue-market',
                    params: {
                      kind: 'memes',
                      venue: 'jupiter',
                      market: p.mint,
                      ...(p.imageUrl ? { seedImage: p.imageUrl } : {}),
                    },
                  })
                }
              />
            ))}
          </Rail>
        </Section>
        <Section title="Crews to join" onAll={() => router.push('/crew/leaderboard')}>
          {crews.error ? <InlineError error={crews.error} onRetry={crews.reload} /> : null}
          {(crews.data?.crews ?? []).slice(0, 4).map((c) => (
            <Press
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${c.name}`}
              onPress={() => router.push(`/crew/${c.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }}
            >
              <CrewAvatar name={c.name} size={42} />
              <View style={{ flex: 1 }}>
                <Text variant="rowPrimary">{c.name}</Text>
                <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                  {c.memberCount} member{c.memberCount === 1 ? '' : 's'} · {c.callCount} call
                  {c.callCount === 1 ? '' : 's'}
                </Text>
              </View>
              <Text variant="control" color={c.myRole ? colors.ink45 : colors.accent}>
                {c.myRole ? 'Joined' : 'View'}
              </Text>
            </Press>
          ))}
          {crews.data && !crews.data.crews.length ? (
            <Text variant="secondary" color={colors.ink45}>
              No public crews yet.
            </Text>
          ) : null}
        </Section>
      </ScrollView>
    </Screen>
  );
}

function Section({
  title,
  onAll,
  children,
}: {
  title: string;
  onAll: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: space.s12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text variant="cardTitleLg" style={{ flex: 1 }}>
          {title}
        </Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`See all ${title}`}
          hitHeight={44}
          onPress={onAll}
        >
          <Text variant="control" color={colors.ink55}>
            See all
          </Text>
        </Press>
      </View>
      {children}
    </View>
  );
}

function Rail({ loading, children }: { loading: boolean; children: React.ReactNode }) {
  return (
    // Out to the screen's edges, so the next card peeks from under the edge rather than stopping at the gutter as if cut.
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -space.gutter }}
      contentContainerStyle={{ gap: space.s10, paddingHorizontal: space.gutter }}
    >
      {loading ? [0, 1, 2].map((i) => <Placeholder key={i} width={132} height={124} />) : children}
    </ScrollView>
  );
}

function MoverCard({
  mark,
  title,
  value,
  change,
  sub,
  onPress,
}: {
  mark: React.ReactNode;
  title: string;
  value: string;
  change: number | null;
  sub?: string;
  onPress: () => void;
}) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${title} ${value}`} onPress={onPress}>
      <SheetCard padding={space.s14} style={{ width: 132, gap: space.s6 }}>
        {mark}
        <Text variant="rowPrimary" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="value" figure="market" numberOfLines={1}>
          {value}
        </Text>
        {change != null ? (
          <Price variant="delta" tone={pnlTone(change, 1)}>
            {percent(change)}
          </Price>
        ) : (
          <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
            {sub ?? ' '}
          </Text>
        )}
      </SheetCard>
    </Press>
  );
}

/** On a desktop window, the markets overview (`src/web/discover`). */
export default function Discover() {
  const desktop = useDesktop();
  return desktop ? <WebDiscover /> : <PhoneDiscover />;
}
