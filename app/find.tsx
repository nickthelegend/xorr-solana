/**
 * Find — one box for everything on the phone, as Cmd+K is on the desktop (2026-11-13): stocks, perps, the memes being
 * traded, crews and the app's own screens. Markets come from the same cached lists Trade reads, so results are there
 * as you type; crews are searched on the server by name and handle. A group whose read failed says so.
 *
 * `/search` is the Base build's market search and redirects on Solana; this is the Solana build's search.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useCachedAsync } from '@/data/cache';
import { useDebounced } from '@/data/useDebounced';
import { system } from '@/data/system';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon, type IconName } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { crewApi, since, type FeedCall } from '@/crew/api';
import { callMove } from '@/crew/CallCard';
import { useCallPrices } from '@/crew/useCallPrices';
import { profileApi } from '@/profile/api';
import { clearSearched, clearViewed, noteSearched, noteViewed, useRecentFinds, type Viewed } from '@/nav/recentFinds';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { findScore } from '@/nav/findScore';
import {
  ArtHero,
  AssetMark,
  CloseButton,
  InlineError,
  Press,
  Price,
  Screen,
  Text,
  TextTabs,
  WalletMark,
  colors,
  divider,
  percent,
  pnlTone,
  price,
  radius,
  space,
  typeScale,
} from '@/ui';

const SEARCH_ART = require('../assets/art/scenes/search.png');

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

/** Where Find was opened from: pulling a Trade list opens it on that market (2026-11-20). */
type FromKind = 'stocks' | 'perps' | 'memes' | 'predict';
const PLACEHOLDER: Record<FromKind | 'all', string> = {
  all: 'Markets, people, crews, calls',
  stocks: 'Search stocks',
  perps: 'Search perps',
  memes: 'Search tokens or paste a mint',
  predict: 'Search markets',
};

export default function Find() {
  const router = useRouter();
  const goBack = useGoBack();
  const params = useLocalSearchParams<{ kind?: string }>();
  const from: FromKind | 'all' = (['stocks', 'perps', 'memes', 'predict'] as const).includes(params.kind as FromKind)
    ? (params.kind as FromKind)
    : 'all';
  const [q, setQ] = useState('');
  // Clashy v2's search (2026-11-19): markets, the people and crews you can find, and the calls people posted.
  const [tab, setTab] = useState<'markets' | 'people' | 'trades'>('markets');
  const query = q.trim().toLowerCase();
  const crewQuery = useDebounced(q.trim());
  const people = useCachedAsync(`people:${crewQuery}`, () => (crewQuery ? profileApi.people(crewQuery) : Promise.resolve({ people: [] })), [crewQuery]);
  const feedCalls = useCachedAsync('crews:feed', () => crewApi.feed(), []);
  const nowOf = useCallPrices();
  const recent = useRecentFinds();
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
      .slice(0, query ? 4 : from === 'all' ? 6 : 0)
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
  }, [query, stocks.data, perps.data, feed.data, from]);

  const logos = useLogos([
    ...results.stockRows.map((r) => r.symbol),
    ...results.perpRows.map(({ row }) => base(row.market)),
  ]);
  const crewRows = (crews.data?.crews ?? []).slice(0, query ? 6 : 3);
  const leaders = useCachedAsync('crews:leaderboard', () => crewApi.leaderboard(), []);
  // Clashy's hot cards (2026-11-20): the biggest 24h movers from the lists Trade already reads, the market Find was
  // opened from first. Live figures only; a list that hasn't answered adds nothing.
  const movers = useMemo(() => {
    const stockCards: Mover[] = (stocks.data?.rows ?? [])
      .filter((r) => r.price != null && r.change24hPct != null)
      .map((r) => ({ key: `stocks:${r.symbol}`, kind: 'stocks', market: r.symbol, venue: 'jupiter', title: r.symbol, price: r.price!, change: r.change24hPct! }));
    const memeCards: Mover[] = (feed.data?.pools ?? [])
      .filter((p) => p.priceUsd != null && p.change24hPct != null)
      .map((p) => ({ key: `memes:${p.mint}`, kind: 'memes', market: p.mint, venue: 'jupiter', title: p.symbol, price: p.priceUsd!, change: p.change24hPct!, image: p.imageUrl ?? null }));
    const byMove = (a: Mover, b: Mover) => Math.abs(b.change) - Math.abs(a.change);
    if (from === 'memes') return memeCards.sort(byMove).slice(0, 8);
    if (from === 'stocks') return stockCards.sort(byMove).slice(0, 8);
    return [...stockCards.sort(byMove).slice(0, 4), ...memeCards.sort(byMove).slice(0, 4)].sort(byMove);
  }, [stocks.data, feed.data, from]);
  const moverLogos = useLogos(movers.filter((m) => m.kind === 'stocks').map((m) => m.title));
  const nothing =
    query &&
    !results.pages.length &&
    !results.stockRows.length &&
    !results.perpRows.length &&
    !results.memeRows.length &&
    !crewRows.length &&
    !stocks.loading &&
    !perps.loading;

  /** Open a result, keeping what was searched and what was opened for next time (on this phone only). */
  const open = (v: Viewed) => {
    noteSearched(q);
    noteViewed(v);
    router.push((v.params ? { pathname: v.href, params: v.params } : v.href) as never);
  };
  const market = (kind: 'stocks' | 'perps' | 'memes', m: string, venue: string, title = m, sub?: string) =>
    open({ key: `${kind}:${m}`, title, sub, href: '/venue-market', params: { kind, venue, market: m } });
  const calls = (feedCalls.data?.calls ?? [])
    .filter((m) => m.call && (!query || findScore(`${m.call.market} ${m.author.walletShort} ${m.crew.name} ${m.call.side}`, query) > 0))
    .slice(0, query ? 12 : 8);
  const openCall = (m: FeedCall) => {
    const c = m.call!;
    if (c.kind === 'predict')
      return open({ key: `predict:${c.market}`, title: c.market, sub: 'Prediction', href: '/predict/[market]', params: { market: c.market, venue: c.venue } });
    market(c.kind as 'stocks' | 'perps' | 'memes', c.market, c.venue, c.market, `${c.side} · ${m.crew.name}`);
  };

  return (
    <Screen sheet>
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
            placeholder={PLACEHOLDER[from]}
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
      <TextTabs
        options={[
          { value: 'markets', label: 'Markets' },
          { value: 'people', label: 'People' },
          { value: 'trades', label: 'Trades' },
        ]}
        value={tab}
        onChange={setTab}
        style={{ marginTop: space.s10 }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s20, paddingTop: space.s18, paddingBottom: space.s30 }}
      >
        {!query && tab === 'markets' && movers.length ? (
          <View style={{ gap: space.s10 }}>
            <Text variant="section">Top movers</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: space.s10, paddingRight: space.s20 }}
              style={{ marginHorizontal: -space.gutter }}
              contentInset={{ left: space.gutter }}
              contentOffset={{ x: -space.gutter, y: 0 }}
            >
              {movers.map((m) => (
                <MoverCard
                  key={m.key}
                  m={m}
                  logo={m.kind === 'stocks' ? logoProps(moverLogos, m.title) : { uri: m.image ?? null }}
                  onPress={() => market(m.kind, m.market, m.venue, m.title)}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {!query && tab === 'people' && (leaders.data?.leaders.length ?? 0) > 0 ? (
          <Group title="Top traders" show error={leaders.error} retry={leaders.reload}>
            {(leaders.data?.leaders ?? []).slice(0, 8).map((l) => (
              <Line
                key={l.wallet}
                left={<WalletMark address={l.wallet} size={36} />}
                title={l.walletShort}
                sub={`#${l.rank} · ${l.calls} call${l.calls === 1 ? '' : 's'} · ${l.copies} cop${l.copies === 1 ? 'y' : 'ies'}`}
                onPress={() =>
                  open({ key: `person:${l.wallet}`, title: l.walletShort, sub: `#${l.rank} trader`, href: '/u/[wallet]', params: { wallet: l.wallet } })
                }
              />
            ))}
          </Group>
        ) : null}
        {!query && !recent.searched.length && !recent.viewed.length && !movers.length && tab === 'markets' ? (
          // Nothing typed, nothing recent and no movers yet (2026-11-19): the agent with its magnifier.
          <ArtHero art={SEARCH_ART} title="Find anything" line="Markets, people and crews" />
        ) : null}
        {!query && (recent.searched.length || recent.viewed.length) ? (
          <View style={{ gap: space.s14 }}>
            {recent.searched.length ? (
              <View style={{ gap: space.s8 }}>
                <Heading title="Recently searched" onClear={clearSearched} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 }}>
                  {recent.searched.map((w) => (
                    <Press
                      key={w}
                      accessibilityRole="button"
                      accessibilityLabel={`Search ${w} again`}
                      onPress={() => setQ(w)}
                      style={{ height: 34, paddingHorizontal: space.s14, borderRadius: radius.full, backgroundColor: colors.control, justifyContent: 'center' }}
                    >
                      <Text variant="pill">{w}</Text>
                    </Press>
                  ))}
                </View>
              </View>
            ) : null}
            {recent.viewed.length ? (
              <View style={{ gap: space.s8 }}>
                <Heading title="Recently viewed" onClear={clearViewed} />
                <View>
                  {recent.viewed.map((v) => (
                    <Line key={v.key} left={<Glyph icon="history" />} title={v.title} sub={v.sub} onPress={() => open(v)} />
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
        {tab === 'markets' ? (
          <>
            {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q.trim()) ? (
              // A pasted mint opens that token's page, whether or not it is in a feed (2026-11-20).
              <Line
                left={<Glyph icon="search" />}
                title="Open this token"
                sub={`${q.trim().slice(0, 6)}…${q.trim().slice(-6)}`}
                onPress={() => market('memes', q.trim(), 'jupiter', `${q.trim().slice(0, 4)}…`)}
              />
            ) : null}
            {nothing ? (
              <Text variant="meta" align="center" style={{ paddingHorizontal: space.s8 }}>
                {`Nothing matches “${q.trim()}”`}
              </Text>
            ) : null}
            {/* A screen's few words still match a search (`findScore` above), but the row shows only its name. */}
            <Group title="Screens" show={results.pages.length > 0}>
              {results.pages.map((p) => (
                <Line key={p.href} left={<Glyph icon={p.icon} />} title={p.title} onPress={() => router.push(p.href as never)} />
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
          </>
        ) : tab === 'people' ? (
          <>
            <Group title="People" show={(people.data?.people.length ?? 0) > 0} error={people.error} retry={people.reload}>
              {(people.data?.people ?? []).map((p) =>
                p.wallet ? (
                  <Line
                    key={p.wallet}
                    left={<WalletMark address={p.wallet} size={36} />}
                    title={p.displayName ?? (p.handle ? `@${p.handle}` : `${p.wallet.slice(0, 4)}…${p.wallet.slice(-4)}`)}
                    sub={[p.handle ? `@${p.handle}` : null, `${p.wallet.slice(0, 4)}…${p.wallet.slice(-4)}`].filter(Boolean).join(' · ')}
                    onPress={() =>
                      open({
                        key: `person:${p.wallet}`,
                        title: p.displayName ?? (p.handle ? `@${p.handle}` : 'Profile'),
                        sub: p.handle ? `@${p.handle}` : undefined,
                        href: '/u/[wallet]',
                        params: { wallet: p.wallet! },
                      })
                    }
                  />
                ) : null,
              )}
            </Group>
            {query && !people.loading && !people.error && !(people.data?.people.length ?? 0) && !crewRows.length ? (
              <Text variant="meta" align="center">{`Nobody goes by “${q.trim()}” yet.`}</Text>
            ) : null}
            <Group title="Crews" show={crewRows.length > 0} error={crews.error} retry={crews.reload}>
              {crewRows.map((c) => (
                <Line
                  key={c.id}
                  left={<CrewAvatar name={c.name} size={36} />}
                  title={c.name}
                  sub={`@${c.handle} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`}
                  onPress={() => open({ key: `crew:${c.id}`, title: c.name, sub: `@${c.handle}`, href: `/crew/${c.id}` })}
                />
              ))}
            </Group>
          </>
        ) : (
          <>
            <Group title={query ? 'Calls' : 'Latest calls'} show={calls.length > 0} error={feedCalls.error} retry={feedCalls.reload}>
              {calls.map((m) => (
                <CallLine key={m.id} m={m} now={nowOf(m.call!)} onPress={() => openCall(m)} />
              ))}
            </Group>
            {!feedCalls.loading && !feedCalls.error && !calls.length ? (
              <Text variant="meta" align="center" style={{ paddingHorizontal: space.s8 }}>
                {query ? `No calls on “${q.trim()}”` : 'No calls yet'}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

type Mover = {
  key: string;
  kind: 'stocks' | 'memes';
  market: string;
  venue: string;
  title: string;
  price: number;
  change: number;
  image?: string | null;
};

/** One hot market (Clashy's search cards): the logo, the symbol, the price and its 24h move. */
function MoverCard({ m, logo, onPress }: { m: Mover; logo: { uri?: string | null }; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${m.title}, ${price(m.price)}, ${percent(m.change)} today`}
      onPress={onPress}
      style={{
        width: 132,
        padding: space.s12,
        gap: space.s10,
        borderRadius: radius.card,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <AssetMark gradient={assetGradient(m.title)} {...logo} size={34} />
      <View style={{ gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {m.title}
        </Text>
        <Text variant="meta" figure="market" numberOfLines={1}>
          {price(m.price)}
        </Text>
      </View>
      <Price variant="delta" tone={pnlTone(m.change, 1)}>
        {percent(m.change)}
      </Price>
    </Press>
  );
}

function Heading({ title, onClear }: { title: string; onClear: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="section">{title}</Text>
      <Press accessibilityRole="button" accessibilityLabel={`Clear ${title.toLowerCase()}`} hitHeight={44} onPress={onClear}>
        <Text variant="meta">Clear</Text>
      </Press>
    </View>
  );
}

const BUYS = ['long', 'buy', 'yes'];

/** A call someone posted in a crew: the side, the market, who and where, and its move since at today's price. */
function CallLine({ m, now, onPress }: { m: FeedCall; now: number | null; onPress: () => void }) {
  const c = m.call!;
  const move = callMove(c, now);
  const market = c.kind === 'memes' ? `${c.market.slice(0, 4)}…` : c.market;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${c.side} ${market} by ${m.author.walletShort} in ${m.crew.name}`}
      onPress={onPress}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }, divider]}
    >
      <WalletMark address={m.author.wallet} size={36} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="pill" color={BUYS.includes(c.side) ? colors.up : colors.down}>
            {c.side.toUpperCase()}
          </Text>
          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
            {`${market}${c.leverage ? ` ${c.leverage}×` : ''}`}
          </Text>
        </View>
        <Text variant="meta" numberOfLines={1}>
          {`${m.author.walletShort} · ${m.crew.name} · ${since(m.createdAt)}`}
        </Text>
      </View>
      {move == null ? null : (
        <Price variant="delta" tone={pnlTone(move, 1)}>
          {percent(move)}
        </Price>
      )}
    </Press>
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
  // A section heading over roomy rows on black (2026-11-20, as Settings and Home have them), no grey card.
  return (
    <View style={{ gap: space.s4 }}>
      <Text variant="section">{title}</Text>
      {error ? <InlineError label={title} error={error} onRetry={retry} /> : null}
      {show ? <View>{children}</View> : null}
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
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60 }, divider]}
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
