/**
 * Discover, as a deck (2026-11-13): live stocks, perps and memes, one card at a time.
 *
 * Throw a card right to buy it (a perp: to go long), left to skip it, up to keep it on your watchlist. A right throw
 * opens the order sheet at its amount step with the card's market in it, and the sheet's own review and hold-to-confirm
 * follow: the deck never trades by itself. The three buttons under the deck do the same throws, for a screen reader or
 * a thumb that would rather tap, and the arrow in the header brings the last card back.
 *
 * Every card is a market read just now (src/deck/deckCards.ts); a market without a price is not dealt.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { useStore } from '@/state/store';
import { useWatchlist, useWatchlistRead } from '@/watch/watchlist';
import { OrderSheet } from '@/trade/OrderSheet';
import { venueName } from '@/trade/model';
import { chartKey, loadChart } from '@/trade/PriceChart';
import {
  actionFor,
  interleave,
  memeCards,
  perpCards,
  stockCards,
  type DeckCard,
  type DeckKind,
} from '@/deck/deckCards';
import {
  AssetMark,
  Button,
  EmptyState,
  Fill,
  HeaderBar,
  InlineError,
  Pill,
  Placeholder,
  Press,
  Price,
  Screen,
  Sparkline,
  SwipeDeck,
  Tag,
  Text,
  alpha,
  border,
  colors,
  compactMoney,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
  toast,
  type SwipeDirection,
} from '@/ui';

const FILTERS: { value: 'all' | DeckKind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'stocks', label: 'Stocks' },
  { value: 'perps', label: 'Perps' },
  { value: 'memes', label: 'Memes' },
];
const KIND_LABEL: Record<DeckKind, string> = { stocks: 'Stock', perps: 'Perp', memes: 'Meme' };
const LABELS = {
  right: { text: 'Buy', color: colors.accent },
  left: { text: 'Skip', color: colors.ink70 },
  up: { text: 'Watch', color: colors.accent },
} as const;
const PERP_LABELS = { ...LABELS, right: { text: 'Long', color: colors.accent } } as const;
/** Height of the button row under the deck. */
const ACTIONS_H = 76;

export default function Deck() {
  const router = useRouter();
  const goBack = useGoBack('/trade');
  const wallet = useStore((s) => s.wallet);
  useWatchlistRead(wallet?.address);
  const [filter, setFilter] = useState<'all' | DeckKind>('all');
  // The cards already thrown, newest last, so the header's arrow can bring one back.
  const [thrown, setThrown] = useState<string[]>([]);
  const [order, setOrder] = useState<DeckCard>();
  const [command, setCommand] = useState<{ direction: SwipeDirection; id: number } | null>(null);
  const [deckH, setDeckH] = useState(0);

  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync(
    'perps:all',
    async () => {
      const result = await shellApi.allPerps();
      return { ...result, errors: result.errors.map((e) => ({ ...e, error: new Error(e.error) })) };
    },
    [],
  );
  const feed = useCachedAsync('memes:trending:', async () => ({ ...(await memes.feed('trending')), errors: [] }), []);

  const all = useMemo(() => {
    const s = filter === 'all' || filter === 'stocks' ? stockCards(stocks.data?.rows ?? []) : [];
    const p = filter === 'all' || filter === 'perps' ? perpCards(perps.data?.rows ?? []) : [];
    const m = filter === 'all' || filter === 'memes' ? memeCards(feed.data?.pools ?? []) : [];
    return interleave(s, p, m);
  }, [filter, stocks.data, perps.data, feed.data]);
  const gone = useMemo(() => new Set(thrown), [thrown]);
  const left = useMemo(() => all.filter((c) => !gone.has(c.key)), [all, gone]);

  // The day's line for the next few cards, in one request.
  const sparkKey = left
    .slice(0, 4)
    .map((c) => c.sparkSymbol)
    .filter((s): s is string => !!s)
    .join(',');
  const sparks = useAsync(
    () => (sparkKey ? repos.markets.sparklines(sparkKey.split(',')) : Promise.resolve({})),
    [sparkKey],
  );
  // A meme has no line in `/market/sparklines`; the top card's own pool chart stands in, read once and cached.
  const top = left[0];
  const memePool = top?.kind === 'memes' ? top.pool : undefined;
  const memeLine = useCachedAsync(
    memePool ? chartKey('memes', memePool, '1D') : 'deck:no-meme',
    async () => (memePool ? await loadChart('memes', memePool, '1D') : []),
    [memePool],
  );
  const lineFor = (card: DeckCard): number[] | null =>
    card.sparkSymbol
      ? ((sparks.data as Record<string, number[]> | undefined)?.[card.sparkSymbol] ?? null)
      : card.pool && card.pool === memePool && Array.isArray(memeLine.data) && memeLine.data.length > 1
        ? memeLine.data.map((r) => r[4])
        : null;
  const logoSymbols = left.slice(0, 4).map((c) => (c.kind === 'perps' ? base(c.symbol) : c.symbol));
  const logos = useLogos(logoSymbols);

  const loading =
    (filter === 'all' || filter === 'stocks' ? stocks.loading : false) ||
    (filter === 'all' || filter === 'perps' ? perps.loading : false) ||
    (filter === 'all' || filter === 'memes' ? feed.loading : false);
  const failures = [
    (filter === 'all' || filter === 'stocks') && stocks.error ? { label: 'Stocks', state: stocks } : null,
    (filter === 'all' || filter === 'perps') && perps.error ? { label: 'Perps', state: perps } : null,
    (filter === 'all' || filter === 'memes') && feed.error ? { label: 'Memes', state: feed } : null,
  ].filter((f) => f !== null);

  const onSwipe = useCallback(
    (card: DeckCard, direction: SwipeDirection) => {
      setThrown((t) => [...t, card.key]);
      if (direction === 'right') setOrder(card);
      else if (direction === 'up') void watch(card, !!wallet);
    },
    [wallet],
  );
  const press = (direction: SwipeDirection) => setCommand((c) => ({ direction, id: (c?.id ?? 0) + 1 }));

  return (
    <Screen>
      <HeaderBar
        onBack={goBack}
        title={<Text variant="screenTitle">Discover</Text>}
        right={
          thrown.length ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel="Bring back the last card"
              hitHeight={size.hit}
              hitWidth={size.hit}
              onPress={() => setThrown((t) => t.slice(0, -1))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}
            >
              <Icon name="back" size={16} color={colors.ink65} />
              <Text variant="control" color={colors.ink65}>
                Undo
              </Text>
            </Press>
          ) : undefined
        }
      />
      <View style={{ flexDirection: 'row', gap: space.s8, marginTop: space.s12, marginBottom: space.s14 }}>
        {FILTERS.map((f) => (
          <Pill
            key={f.value}
            label={f.label}
            selected={filter === f.value}
            onPress={() => {
              setFilter(f.value);
              setThrown([]);
            }}
          />
        ))}
      </View>
      {failures.map((f) => (
        <InlineError key={f.label} label={f.label} error={f.state.error!} onRetry={f.state.reload} />
      ))}
      <Fill>
        <View style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setDeckH(e.nativeEvent.layout.height)}>
          {loading && !left.length ? (
            <Placeholder height={Math.max(0, deckH - space.s20)} />
          ) : left.length ? (
            deckH > 0 ? (
              <SwipeDeck
                items={left}
                keyOf={(c) => c.key}
                height={deckH - space.s20}
                labels={top?.kind === 'perps' ? PERP_LABELS : LABELS}
                command={command}
                onSwipe={onSwipe}
                renderCard={(card) => (
                  <Card
                    card={card}
                    spark={lineFor(card)}
                    logo={
                      card.kind === 'memes'
                        ? { uri: card.image ?? null, pending: false }
                        : card.kind === 'perps'
                          ? perpLogoProps(logos, base(card.symbol))
                          : logoProps(logos, card.symbol)
                    }
                  />
                )}
              />
            ) : null
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', gap: space.s12 }}>
              <EmptyState text={all.length ? 'That was every card.' : 'No markets to deal right now.'} />
              {all.length ? (
                <Button label="Deal again" variant="secondary" onPress={() => setThrown([])} />
              ) : null}
              <Button label="Browse the lists" variant="ghost" onPress={() => router.push('/trade')} />
            </View>
          )}
        </View>
      </Fill>
      <View
        style={{
          height: ACTIONS_H,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.s26,
        }}
      >
        <RoundAction
          icon="close"
          label={top ? `Skip ${top.symbol}` : 'Skip'}
          disabled={!top}
          onPress={() => press('left')}
        />
        <RoundAction
          icon="star"
          label={top ? `Watch ${top.symbol}` : 'Watch'}
          disabled={!top}
          onPress={() => press('up')}
        />
        <RoundAction
          icon="plus"
          primary
          label={top ? `${top.kind === 'perps' ? 'Long' : 'Buy'} ${top.symbol}` : 'Buy'}
          disabled={!top}
          onPress={() => press('right')}
        />
      </View>
      {order ? (
        <OrderSheet asset={order.asset} action={actionFor(order.kind)} onClose={() => setOrder(undefined)} />
      ) : null}
    </Screen>
  );
}

const base = (market: string) => market.replace(/[-/].*$/, '').toUpperCase();

async function watch(card: DeckCard, signedIn: boolean) {
  if (!signedIn) {
    toast.error('Sign in to keep a watchlist');
    return;
  }
  const list = useWatchlist.getState();
  const item = { kind: card.kind, market: card.asset.market, venue: card.asset.venue, name: card.symbol };
  if (list.has(item)) {
    toast.success(`Already watching ${card.symbol}`);
    return;
  }
  try {
    await list.toggle(item);
    toast.success(`Watching ${card.symbol}`);
  } catch {
    // The watchlist's own save already said why.
  }
}

function RoundAction({
  icon,
  label,
  onPress,
  primary = false,
  disabled = false,
}: {
  icon: 'close' | 'star' | 'plus';
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const d = primary ? 64 : 54;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        primary ? null : border.input,
        {
          width: d,
          height: d,
          borderRadius: d / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: primary ? colors.accent : colors.control,
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      <Icon name={icon} size={primary ? 26 : 22} color={primary ? colors.bg : colors.ink} strokeWidth={2.4} />
    </Press>
  );
}

/** One market, as a card: what it is, its price now, the day, and two or three facts. */
const Card = React.memo(function Card({
  card,
  spark,
  logo,
}: {
  card: DeckCard;
  spark: number[] | null;
  logo: { uri: string | null; pending: boolean };
}) {
  const gradient = assetGradient(card.kind === 'perps' ? base(card.symbol) : card.symbol);
  const [w, setW] = useState(0);
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[
        border.card,
        {
          flex: 1,
          borderRadius: radius.panelXl,
          // A card you swipe is a physical card: the one raised plane, like the sheet (2026-11-18).
          backgroundColor: colors.sheetBg,
          padding: space.s20,
          gap: space.s14,
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[alpha(gradient.c1, 0.32), alpha(gradient.c2, 0)]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '60%' }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Tag label={KIND_LABEL[card.kind]} />
        <Text variant="secondarySm" color={colors.ink55}>
          {card.kind === 'perps' ? `From ${venueName(card.asset.venue)}` : card.kind === 'memes' ? 'Solana token' : 'Tokenized on Solana'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s14, marginTop: space.s8 }}>
        <AssetMark gradient={gradient} {...logo} size={56} />
        <View style={{ flex: 1 }}>
          <Text variant="titleLg" numberOfLines={1} adjustsFontSizeToFit>
            {card.symbol}
          </Text>
          <Text variant="secondary" color={colors.ink55} numberOfLines={1}>
            {card.name}
          </Text>
        </View>
      </View>
      <View>
        <Price variant="priceLg" figure="market" numberOfLines={1} adjustsFontSizeToFit>
          {price(card.price)}
        </Price>
        {card.change !== null ? (
          <Price variant="secondary" figure="market" tone={pnlTone(card.change, 1)}>
            {`${percent(card.change)} today`}
          </Price>
        ) : spark && spark.length > 1 ? (
          <Price variant="secondary" figure="market" tone={pnlTone(spark.at(-1)! - spark[0]!)}>
            {`${percent(((spark.at(-1)! - spark[0]!) / spark[0]!) * 100)} today`}
          </Price>
        ) : null}
      </View>
      <View style={{ flex: 1, justifyContent: 'center', minHeight: space.s44 }}>
        {spark && spark.length > 1 && w > 0 ? (
          <Sparkline data={spark} width={w - space.s20 * 2} height={Math.min(110, Math.max(44, w * 0.28))} />
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: space.s10 }}>
        {card.facts.slice(0, 3).map((f) => (
          <View
            key={f.kind}
            style={{ flex: 1, backgroundColor: colors.control, borderRadius: radius.tile, padding: space.s10, gap: space.s2 }}
          >
            <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
              {FACT_LABEL[f.kind]}
            </Text>
            <Text variant="rowPrimary" figure="market" numberOfLines={1} adjustsFontSizeToFit>
              {factValue(f)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
});

const FACT_LABEL: Record<DeckCard['facts'][number]['kind'], string> = {
  mcap: 'Market cap',
  volume: 'Volume 24h',
  liquidity: 'Liquidity',
  leverage: 'Up to',
  venues: 'Venues',
  sector: 'Sector',
  safety: 'Safety',
};

function factValue(f: DeckCard['facts'][number]): string {
  if (typeof f.value === 'string') return f.value;
  if (f.kind === 'leverage') return `${f.value}×`;
  if (f.kind === 'venues') return `${f.value} compared`;
  return compactMoney(f.value);
}
