/**
 * Home's lists (LAYOUT-BLUEPRINT §1 blocks 5–6, after OKX Wallet's Home): text tabs Holdings · Watchlist · Movers over
 * leader rows, so the first screen shows money and the market rather than a checklist.
 *
 * - Holdings: cash and every token held at its value, perp positions with their P&L pill, prediction positions. It took
 *   over the old Positions strip. With nothing held it says so in one line and lists today's movers under it.
 * - Watchlist: the starred markets, priced from the same reads the trade lists use.
 * - Movers: today's biggest xStock moves.
 *
 * Every figure is a real read. A change pill shows the market's 24-hour move where the venue reports one, and nothing
 * where it does not (perps have no 24h change yet; the blueprint's data gap).
 */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { logoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { useStore } from '@/state/store';
import { venueName } from '@/trade/model';
import { useWatchlist, useWatchlistRead } from '@/watch/watchlist';
import {
  AssetMark,
  EmptyLine,
  ListRow,
  LoadingRows,
  NoticeRow,
  Text,
  TextTabs,
  colors,
  compactMoney,
  money,
  percent,
  pnlTone,
  price,
  quantity,
  radius,
  size,
} from '@/ui';
import { plainText, tinyPrice } from '@/format';

type Tab = 'holdings' | 'watchlist' | 'movers';

const EMPTY_WALLET = require('../../assets/art/empty-wallet.png');

const TABS = [
  { value: 'holdings', label: 'Holdings' },
  { value: 'watchlist', label: 'Watchlist' },
  { value: 'movers', label: 'Movers' },
] as const;

export function HomeLists() {
  const [tab, setTab] = useState<Tab>('holdings');
  return (
    <View>
      <TextTabs options={TABS} value={tab} onChange={setTab} testID="home-tabs" />
      {tab === 'holdings' ? <Holdings /> : tab === 'watchlist' ? <Watchlist /> : <Movers />}
    </View>
  );
}

/** The market reads every list prices from, under the cache keys the trade lists and crew calls share. */
function useMarket() {
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const feed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  return { stocks, perps, feed };
}

function useOpenStock() {
  const router = useRouter();
  return (symbol: string) =>
    router.push({ pathname: '/venue-market', params: { kind: 'stocks', venue: 'jupiter', market: symbol } });
}

export function Holdings() {
  const router = useRouter();
  const openStock = useOpenStock();
  const address = useStore((s) => s.wallet?.address);
  const { stocks } = useMarket();
  const read = useAsync(async () => {
    if (!address) return null;
    // Each source settles on its own: an unavailable venue never hides another one's holdings.
    const venues = (await shellApi.perpVenues()).venues.map((v) => v.id);
    const results = await Promise.allSettled([
      repos.portfolio.balance(),
      ...venues.map((v) => shellApi.perpPositions(v, address)),
      shellApi.predictionPositions(address),
    ]);
    return { results, venues };
  }, [address]);
  useFreshOnReturn(read);
  const results = read.data?.results;
  const venues = read.data?.venues ?? [];
  const balance =
    results?.[0]?.status === 'fulfilled'
      ? (results[0].value as Awaited<ReturnType<typeof repos.portfolio.balance>>)
      : null;
  // SOL pays network fees and is not in the total, so it is not a holding here; Portfolio lists it.
  const held = (balance?.holdings ?? []).filter((h) => h.units > 0 && h.symbol !== 'SOL');
  const logos = useLogos(held.map((h) => h.symbol));
  const change = new Map((stocks.data?.rows ?? []).map((r) => [r.symbol, r.change24hPct]));
  const perpRows = venues.flatMap((venue, i) => {
    const r = results?.[i + 1];
    return r?.status === 'fulfilled'
      ? (r.value as Awaited<ReturnType<typeof shellApi.perpPositions>>).positions.map((p) => ({ venue, ...p }))
      : [];
  });
  const prediction = results?.[venues.length + 1];
  const predictRows =
    prediction?.status === 'fulfilled'
      ? (prediction.value as Awaited<ReturnType<typeof shellApi.predictionPositions>>).data
      : [];
  const failed = (results ?? []).flatMap((r, i) =>
    r.status !== 'rejected' ? [] : i === 0 ? ['Balance'] : i <= venues.length ? [venueName(venues[i - 1]!)] : ['Predict'],
  );

  if (read.loading) return <LoadingRows count={5} />;
  const empty = !held.length && !perpRows.length && !predictRows.length;
  return (
    <View>
      {failed.length ? (
        <NoticeRow
          text={`${failed.join(', ')} didn’t answer`}
          onAction={read.reload}
          style={{ marginTop: 8 }}
          testID="home-holdings-failed"
        />
      ) : null}
      {/* A perp venue that did not answer says so above; it does not make a person with nothing held look broken. */}
      {empty && !failed.includes('Balance') ? (
        <>
          <EmptyLine
            title="Nothing held yet"
            line="Add USDC to buy stocks, perps, memes and markets"
            action="Deposit"
            onAction={() => router.push('/deposit')}
            art={EMPTY_WALLET}
            testID="home-holdings-empty"
          />
          <Movers />
        </>
      ) : null}
      {held.map((h) => {
        const stock = h.symbol.endsWith('x');
        const pct = change.get(h.symbol);
        return (
          <ListRow
            key={h.symbol}
            mark={<AssetMark gradient={assetGradient(h.symbol)} {...logoProps(logos, h.symbol)} size={size.listMark} />}
            title={h.symbol === 'USDC' ? 'Cash' : h.symbol}
            meta={
              <Text variant="meta" figure="units" numberOfLines={1}>
                {`${quantity(h.units, h.symbol === 'USDC' ? 2 : 4)} ${h.symbol}`}
              </Text>
            }
            value={Number.isFinite(h.usd) ? money(h.usd) : '—'}
            valueFigure="own"
            change={typeof pct === 'number' ? { label: percent(pct), tone: pnlTone(pct, 1) } : null}
            onPress={stock ? () => openStock(h.symbol) : () => router.push('/portfolio')}
            testID={`home-holding-${h.symbol}`}
          />
        );
      })}
      {perpRows.map((p, i) => (
        <ListRow
          key={`${p.venue}:${p.market}:${i}`}
          mark={<AssetMark gradient={assetGradient(p.market)} size={size.listMark} />}
          title={p.market}
          meta={`${p.side.charAt(0).toUpperCase()}${p.side.slice(1)} · ${venueName(p.venue)}`}
          change={
            p.unrealizedPnlUsd === null
              ? null
              : {
                  label: money(p.unrealizedPnlUsd, { signed: true }),
                  tone: pnlTone(p.unrealizedPnlUsd),
                }
          }
          valueMeta={p.unrealizedPnlUsd === null ? <Text variant="meta">P&L unread</Text> : undefined}
          onPress={() => router.push({ pathname: '/venue-market', params: { kind: 'perps', venue: p.venue, market: p.market } })}
        />
      ))}
      {predictRows.map((p) => (
        <ListRow
          key={p.market}
          title={p.name}
          meta={BigInt(p.claimableUsdcRaw) > 0n ? 'Prediction · claimable' : 'Prediction'}
          onPress={() => router.push({ pathname: '/predict/[market]', params: { market: p.market } })}
        />
      ))}
    </View>
  );
}

function Watchlist() {
  const router = useRouter();
  const openStock = useOpenStock();
  const address = useStore((s) => s.wallet?.address);
  useWatchlistRead(address);
  const items = useWatchlist((w) => w.items);
  const loaded = useWatchlist((w) => w.loaded);
  const { stocks, perps, feed } = useMarket();
  const logos = useLogos(items.filter((i) => i.kind !== 'memes').map((i) => i.market));
  if (!loaded) return <LoadingRows count={4} />;
  if (!items.length)
    return (
      <View>
        <EmptyLine
          title="No markets starred"
          line="Star a market to keep it here"
          action="Browse markets"
          onAction={() => router.push('/trade')}
          testID="home-watchlist-empty"
        />
        <Movers />
      </View>
    );
  const stock = new Map((stocks.data?.rows ?? []).map((r) => [r.symbol, r]));
  const perp = new Map((perps.data?.rows ?? []).map(({ row, venues }) => [row.market, { row, venues }]));
  const pool = new Map((feed.data?.pools ?? []).map((p) => [p.mint, p]));
  return (
    <View>
      {items.map((it) => {
        if (it.kind === 'stocks') {
          const r = stock.get(it.market);
          return (
            <ListRow
              key={`${it.kind}:${it.market}`}
              mark={<AssetMark gradient={assetGradient(it.market)} {...logoProps(logos, it.market)} size={size.listMark} />}
              title={it.market}
              meta={(r?.name ?? it.name).replace(/\s*xStock$/i, '')}
              value={r?.price != null ? price(r.price) : '—'}
              change={r?.change24hPct != null ? { label: percent(r.change24hPct), tone: pnlTone(r.change24hPct, 1) } : null}
              onPress={() => openStock(it.market)}
            />
          );
        }
        if (it.kind === 'perps') {
          const p = perp.get(it.market);
          return (
            <ListRow
              key={`${it.kind}:${it.market}`}
              mark={<AssetMark gradient={assetGradient(it.market)} {...logoProps(logos, it.market)} size={size.listMark} />}
              title={it.market}
              meta={p ? `Perp · ${p.venues.length} ${p.venues.length === 1 ? 'venue' : 'venues'}` : 'Perp'}
              value={p?.row.markPrice != null ? price(p.row.markPrice) : '—'}
              onPress={() =>
                router.push({ pathname: '/venue-market', params: { kind: 'perps', venue: it.venue, market: it.market } })
              }
            />
          );
        }
        const m = pool.get(it.market);
        return (
          <ListRow
            key={`${it.kind}:${it.market}`}
            mark={<MemeArt uri={m?.imageUrl ?? null} name={m?.name} />}
            title={plainText(m?.name ?? it.name)}
            meta={m?.priceUsd != null ? tinyPrice(m.priceUsd) : 'Meme'}
            value={m?.marketCapUsd != null ? compactMoney(m.marketCapUsd) : '—'}
            change={m?.change24hPct != null ? { label: percent(m.change24hPct), tone: pnlTone(m.change24hPct, 1) } : null}
            onPress={() => router.push({ pathname: '/memes/[mint]', params: { mint: it.market } })}
          />
        );
      })}
    </View>
  );
}

/** Today's biggest xStock moves, live. */
export const Movers = React.memo(function Movers() {
  const openStock = useOpenStock();
  const state = useCachedAsync('xstocks', () => system.xstocks(), []);
  const rows = (state.data?.rows ?? [])
    .filter((r) => r.price !== null && r.change24hPct !== null)
    .sort((a, b) => Math.abs(b.change24hPct!) - Math.abs(a.change24hPct!))
    .slice(0, 6);
  const logos = useLogos(rows.map((r) => r.symbol));
  if (state.error) return <NoticeRow text="Movers didn’t load" onAction={state.reload} style={{ marginTop: 8 }} />;
  if (state.loading && !rows.length) return <LoadingRows count={5} />;
  return (
    <View testID="home-movers">
      {rows.map((r) => (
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
    </View>
  );
});

/**
 * A meme's art as the 44pt square mark (G4). Without art, or when the art does not load (GeckoTerminal hands some
 * tokens a malformed or dead image address), the square carries the name's first letter instead of reading as a hole.
 */
export function MemeArt({ uri, name, size: s = size.memeMark }: { uri: string | null; name?: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: s, height: s, borderRadius: radius.square, backgroundColor: colors.control } as const;
  if (uri && failed !== uri) return <Image source={{ uri }} style={box} onError={() => setFailed(uri)} />;
  const letter = plainText(name ?? '').trim().charAt(0).toUpperCase();
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      {letter ? (
        <Text variant="rowTitle" color={colors.ink55}>
          {letter}
        </Text>
      ) : null}
    </View>
  );
}
