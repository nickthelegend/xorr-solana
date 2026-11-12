/**
 * The watchlist on the desktop (2026-11-13): every starred market in one table, in the person's order, with the live
 * price, the day's change and the day's line. Each row opens the market in the terminal; the row's own controls set a
 * price alert, move it up or down, or take it off the list. The list is the account's (`src/watch/watchlist.ts`), so it
 * is the phone's list too.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { AssetMark, Sparkline, colors, percent, price } from '@/ui';
import { useWatchlist, useWatchlistRead, watchKey, type WatchItem } from '@/watch/watchlist';
import { useStore } from '@/state/store';
import { useWatchPrices } from '@/watch/useWatchPrices';
import { alertSymbol } from '@/watch/quickAlert';
import { QuickAlertSheet } from '@/watch/QuickAlertSheet';
import {
  Badge,
  Hoverable,
  IconBtn,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  Table,
  WEmpty,
  WError,
  WText,
  deltaColor,
  type Column,
} from '../kit';
import { perpBase, tradeHref } from '../routes';
import { wspace } from '../theme';

const KIND = { stocks: 'xStock', perps: 'Perp', memes: 'Meme' } as const;

export function WebWatchlist() {
  const router = useRouter();
  const items = useWatchlist((s) => s.items);
  const loaded = useWatchlist((s) => s.loaded);
  const error = useWatchlist((s) => s.error);
  const owner = useWatchlist((s) => s.owner);
  useWatchlistRead(useStore((s) => s.wallet?.address));
  const [alertFor, setAlertFor] = useState<WatchItem>();
  const { prices, loading, failed } = useWatchPrices(items);
  const logos = useLogos(
    items.filter((w) => w.kind !== 'memes').map((w) => (w.kind === 'perps' ? perpBase(w.market) : w.market)),
  );
  const rows = items.map((w, i) => ({ w, i, p: prices.get(watchKey(w)) }));
  type R = (typeof rows)[number];

  const columns: Column<R>[] = [
    {
      key: 'n',
      label: '#',
      width: 28,
      render: (r) => (
        <WText role="small" color={colors.ink38} figure="market">
          {r.i + 1}
        </WText>
      ),
    },
    {
      key: 'name',
      label: 'Market',
      flex: 2,
      render: ({ w, p }) => {
        const mark =
          w.kind === 'perps'
            ? perpLogoProps(logos, perpBase(w.market))
            : w.kind === 'stocks'
              ? logoProps(logos, w.market)
              : { uri: null, pending: false };
        // The name is the row's link; the row's own controls sit beside it, never inside another button.
        return (
          <Hoverable
            accessibilityRole="link"
            accessibilityLabel={`${p?.name ?? w.name}, open in the terminal`}
            onPress={() => router.push(tradeHref(w))}
            hoverStyle={{ opacity: 0.8 }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2, minWidth: 0, borderRadius: 4 }}
          >
            <AssetMark
              gradient={assetGradient(w.kind === 'perps' ? perpBase(w.market) : (p?.name ?? w.name))}
              {...mark}
              size={24}
            />
            <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {p?.name ?? w.name}
            </WText>
            <Badge label={KIND[w.kind]} />
          </Hoverable>
        );
      },
    },
    {
      key: 'line',
      label: 'Today',
      width: 120,
      render: ({ p, w }) =>
        p?.spark && p.spark.length > 1 ? (
          <Sparkline data={p.spark} width={96} height={24} />
        ) : (
          <WText role="micro" color={colors.ink38}>
            {w.kind === 'memes' ? 'No day line' : loading ? ' ' : 'No line yet'}
          </WText>
        ),
    },
    {
      key: 'price',
      label: 'Price',
      width: 120,
      align: 'right',
      render: ({ p }) => (
        <WText role="num" figure="market">
          {p?.price == null ? (loading ? ' ' : '—') : price(p.price)}
        </WText>
      ),
    },
    {
      key: 'change',
      label: '24h',
      width: 90,
      align: 'right',
      render: ({ p }) => (
        <WText role="num" figure="market" color={deltaColor(p?.change)}>
          {p?.change == null ? '—' : percent(p.change)}
        </WText>
      ),
    },
    {
      key: 'act',
      label: '',
      width: 132,
      align: 'right',
      render: ({ w, i }) => (
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {alertSymbol(w) ? (
            <IconBtn icon="bell" label={`Set a price alert on ${w.name}`} size={28} onPress={() => setAlertFor(w)} />
          ) : null}
          <IconBtn
            icon="chevronUp"
            label={`Move ${w.name} up`}
            size={28}
            disabled={i === 0}
            onPress={() => void useWatchlist.getState().move(w, -1).catch(() => undefined)}
          />
          <IconBtn
            icon="chevronDown"
            label={`Move ${w.name} down`}
            size={28}
            disabled={i === items.length - 1}
            onPress={() => void useWatchlist.getState().move(w, 1).catch(() => undefined)}
          />
          <IconBtn
            icon="close"
            label={`Remove ${w.name}`}
            size={28}
            onPress={() => void useWatchlist.getState().remove(w).catch(() => undefined)}
          />
        </View>
      ),
    },
  ];

  return (
    <Page maxWidth={1100}>
      <PageHead
        title="Watchlist"
        sub="Markets you starred, in your order, on every device you sign in on."
      />
      <Panel
        flush
        title={items.length ? `${items.length} ${items.length === 1 ? 'market' : 'markets'}` : 'Markets'}
        right={
          failed.length ? (
            <WText role="small" color={colors.warn}>{`${failed.join(', ')} prices could not be read`}</WText>
          ) : null
        }
      >
        {error ? (
          <WError error={error} label="Watchlist" onRetry={() => void useWatchlist.getState().load(owner, true)} />
        ) : !loaded ? (
          <SkeletonRows count={5} />
        ) : (
          <Table
            scroll={false}
            columns={columns}
            rows={rows}
            rowKey={(r) => watchKey(r.w)}
            rowHeight={48}
            empty={
              <WEmpty
                icon="star"
                title="Nothing starred yet"
                body="Star any stock, perp or meme in the terminal and it shows here with its price and the day's line."
                action={{ label: 'Open the terminal', icon: 'candles', onPress: () => router.push('/trade') }}
              />
            }
          />
        )}
      </Panel>
      {alertFor ? (
        <QuickAlertSheet symbol={alertSymbol(alertFor)!} name={alertFor.name} onClose={() => setAlertFor(undefined)} />
      ) : null}
    </Page>
  );
}
