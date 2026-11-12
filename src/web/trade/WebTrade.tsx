/**
 * The desktop trade terminal (2026-11-13), laid out the way Hyperliquid and Binance lay theirs out: the markets on the
 * left, the market's header and a large chart in the middle with the account's positions, orders and history under it,
 * and the order ticket docked on the right.
 *
 * The ticket is the phone's `OrderSheet` with `docked`: the same staged flow (enter, review the prepared transaction,
 * hold to sign, wait for Solana, done) and the same server calls, in a panel instead of a sheet. The market lives in the
 * address (`/trade?kind=perps&market=SOL&venue=phoenix`), so a link or a reload opens the same one.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { prefetch, useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { useStore } from '@/state/store';
import { DEFAULT_AGENT } from '@/chat/agents';
import { useChatDrawer } from '@/chat/chatDrawer';
import { loadSnapshot, snapshotKey, type Snapshot } from '@/trade/assetData';
import type { AsyncState } from '@/data/useAsync';
import { OrderSheet } from '@/trade/OrderSheet';
import { usePositionBook, type Position } from '@/trade/Positions';
import { venueName, type Action, type Asset } from '@/trade/model';
import { AssetMark, colors, money, percent, price, setupRequired } from '@/ui';
import type { ActivityEvent } from '@/data/types';
import {
  Badge,
  Btn,
  Hoverable,
  IconBtn,
  Panel,
  SkeletonRows,
  TabStrip,
  Table,
  WEmpty,
  WError,
  WText,
  deltaColor,
  type Column,
} from '../kit';
import { perpBase, type MarketRef } from '../routes';
import { useWatchlist } from '@/watch/watchlist';
import { alertSymbol } from '@/watch/quickAlert';
import { QuickAlertSheet } from '@/watch/QuickAlertSheet';
import { wcolor, wradius, wspace } from '../theme';
import { MarketList, type ListKind } from './MarketList';
import { WebChart } from './WebChart';

const KINDS: ListKind[] = ['stocks', 'perps', 'memes'];

export function WebTrade() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; market?: string; venue?: string }>();
  const kind: ListKind = KINDS.includes(params.kind as ListKind)
    ? (params.kind as ListKind)
    : 'perps';
  // The list's tab follows the market in the address, and can also be switched on its own to browse.
  const [listKind, setListKind] = useState<ListKind>(kind);
  const [seenKind, setSeenKind] = useState<ListKind>(kind);
  if (seenKind !== kind) {
    setSeenKind(kind);
    setListKind(kind);
  }

  // No market in the address: open the first of the list, the way a terminal never opens on nothing.
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const memeFeed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  useEffect(() => {
    if (params.market) return;
    const first: MarketRef | undefined =
      kind === 'perps'
        ? (() => {
            const sol =
              perps.data?.rows.find((r) => perpBase(r.row.market) === 'SOL') ?? perps.data?.rows[0];
            return sol
              ? { kind: 'perps', market: sol.row.market, venue: sol.venues[0] ?? 'phoenix' }
              : undefined;
          })()
        : kind === 'stocks'
          ? stocks.data?.rows[0] && {
              kind: 'stocks',
              market: stocks.data.rows[0].symbol,
              venue: 'jupiter',
            }
          : memeFeed.data?.pools[0] && {
              kind: 'memes',
              market: memeFeed.data.pools[0].mint,
              venue: 'jupiter',
            };
    if (first) router.setParams({ kind: first.kind, market: first.market, venue: first.venue });
  }, [params.market, kind, perps.data, stocks.data, memeFeed.data, router]);

  const market = params.market;
  const venue = params.venue ?? (kind === 'perps' ? 'phoenix' : 'jupiter');
  const select = useCallback(
    (m: MarketRef) => {
      prefetch(snapshotKey(m.kind, m.venue, m.market), () =>
        loadSnapshot(m.kind, m.venue, m.market, undefined, false),
      );
      router.setParams({ kind: m.kind, market: m.market, venue: m.venue });
    },
    [router],
  );

  // Measured on the terminal itself, not the window: with the agent docked beside it the page is narrower than the
  // window says. Under 1000px of its own the markets list folds behind a Markets button so the chart keeps its width.
  const [width, setWidth] = useState(0);
  const listDocked = width === 0 || width >= 1000;
  const [listOpen, setListOpen] = useState(false);
  const list = (
    <MarketList
      kind={listKind}
      onKind={setListKind}
      selected={market}
      onSelect={(m) => {
        setListOpen(false);
        select(m);
      }}
    />
  );

  // The phone keeps predictions as a Trade segment; the desktop gives them their own page.
  if (params.kind === 'predict') return <Redirect href="/predict" />;
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flex: 1, flexDirection: 'row', gap: wspace.x2, padding: wspace.x2, minHeight: 0 }}
    >
      {listDocked ? (
        <Panel flush style={{ width: 272 }}>
          {list}
        </Panel>
      ) : null}
      {!listDocked && listOpen ? (
        <>
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Close markets"
            onPress={() => setListOpen(false)}
            hoverStyle={null}
            style={
              { position: 'absolute', inset: 0, zIndex: 40, backgroundColor: wcolor.scrim } as never
            }
          />
          <Panel
            flush
            style={{
              position: 'absolute',
              left: wspace.x2,
              top: wspace.x2,
              bottom: wspace.x2,
              width: 300,
              zIndex: 41,
            }}
          >
            {list}
          </Panel>
        </>
      ) : null}
      {market ? (
        <Terminal
          key={`${kind}:${market}:${venue}`}
          kind={kind}
          market={market}
          venue={venue}
          onMarkets={listDocked ? undefined : () => setListOpen(true)}
        />
      ) : (
        <Panel style={{ flex: 1 }}>
          <SkeletonRows count={10} height={40} />
        </Panel>
      )}
    </View>
  );
}

function Terminal({
  kind,
  market,
  venue,
  onMarkets,
}: {
  kind: ListKind;
  market: string;
  venue: string;
  onMarkets?: () => void;
}) {
  const snap = useCachedAsync(
    snapshotKey(kind, venue, market),
    () => loadSnapshot(kind, venue, market, undefined, false),
    [],
  );
  const s = snap.data;
  const asset: Asset = s?.asset ?? {
    kind,
    market,
    name: kind === 'memes' ? `${market.slice(0, 4)}…` : market,
    venue,
  };
  const chartSymbol = kind === 'perps' ? perpBase(market) : kind === 'memes' ? s?.pool : market;
  const sides: Action[] = kind === 'perps' ? ['long', 'short'] : ['buy', 'sell'];
  // The ticket trades this market (and takes the venue's leverage cap once the snapshot lands), or a position someone
  // chose from the table below, which carries its own asset.
  const [ticket, setTicket] = useState<{ asset?: Asset; action: Action; n: number }>({
    action: sides[0]!,
    n: 0,
  });
  const ticketAsset = ticket.asset ?? asset;
  const openTicket = (a: Asset | undefined, action: Action) =>
    setTicket((t) => ({ asset: a, action, n: t.n + 1 }));

  return (
    <>
      <View style={{ flex: 1, minWidth: 0, gap: wspace.x2 }}>
        <MarketHeader kind={kind} asset={asset} snapState={snap} onMarkets={onMarkets} />
        <Panel flush style={{ flex: 1, minHeight: 280 }}>
          {chartSymbol ? (
            <WebChart
              kind={kind}
              symbol={chartSymbol}
              caption={
                kind === 'perps'
                  ? `Spot reference for ${perpBase(market)}: perp venues publish no candle history. Fills happen at the venue's mark.`
                  : kind === 'memes'
                    ? 'Pool candles from GeckoTerminal.'
                    : 'xStock price on Solana. US market hours move the underlying; the token trades around the clock.'
              }
            />
          ) : snap.loading ? (
            <SkeletonRows count={8} height={36} />
          ) : (
            <WEmpty
              icon="candles"
              title="No chart for this token"
              body="It has no pool with candles yet. The ticket still quotes it through Jupiter."
            />
          )}
        </Panel>
        <AccountTabs kind={kind} onAct={openTicket} />
      </View>
      <Panel flush style={{ width: 324 }}>
        <View
          style={{
            padding: wspace.x3,
            gap: wspace.x2 + 2,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          {ticket.action === 'close' || ticket.action === 'tpsl' || ticket.action === 'claim' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
              <WText role="h2" style={{ flex: 1 }}>
                {ticket.action === 'close'
                  ? 'Close position'
                  : ticket.action === 'tpsl'
                    ? 'Take profit and stop loss'
                    : 'Claim'}
              </WText>
              <Btn
                size="sm"
                variant="ghost"
                label="Back to order"
                onPress={() => openTicket(undefined, sides[0]!)}
              />
            </View>
          ) : (
            <View
              style={{
                flexDirection: 'row',
                gap: wspace.x1 + 2,
                padding: 3,
                borderRadius: wradius.control,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.inputBorder,
              }}
              accessibilityRole="tablist"
              accessibilityLabel="Order side"
            >
              {sides.map((side) => {
                const on = ticket.action === side;
                const buyish = side === 'buy' || side === 'long';
                return (
                  <Hoverable
                    key={side}
                    accessibilityRole="tab"
                    accessibilityLabel={side}
                    accessibilityState={{ selected: on }}
                    onPress={() => openTicket(undefined, side)}
                    hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                    style={{
                      flex: 1,
                      height: 30,
                      borderRadius: wradius.chip,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? (buyish ? colors.upBg : colors.downBg) : 'transparent',
                    }}
                  >
                    <WText
                      role="bodyStrong"
                      color={on ? (buyish ? colors.up : colors.down) : colors.ink55}
                    >
                      {side.charAt(0).toUpperCase() + side.slice(1)}
                    </WText>
                  </Hoverable>
                );
              })}
            </View>
          )}
        </View>
        <OrderSheet
          key={`${ticketAsset.market}:${ticketAsset.maxLeverage ?? ''}:${ticket.action}:${ticketAsset.position ?? ''}:${ticket.n}`}
          docked
          asset={ticketAsset}
          action={ticket.action}
          onClose={() => openTicket(undefined, sides[0]!)}
        />
      </Panel>
    </>
  );
}

/**
 * Name and badges on the first line, the price with the venue's stats under it; the star keeps the market on Home's
 * watchlist and Ask opens the agent with a question about it drafted.
 */
function MarketHeader({
  kind,
  asset,
  snapState,
  onMarkets,
}: {
  kind: ListKind;
  asset: Asset;
  snapState: AsyncState<Snapshot>;
  onMarkets?: () => void;
}) {
  const s = snapState.data;
  const base = kind === 'perps' ? perpBase(asset.market) : asset.name;
  const logos = useLogos(kind === 'memes' ? [] : [base]);
  const starred = useWatchlist((st) => st.items.some((w) => w.kind === kind && w.market === asset.market));
  const watchReady = useWatchlist((st) => st.loaded);
  const [alerting, setAlerting] = useState(false);
  const alertOn = alertSymbol({ kind, market: asset.market });
  const ask = useChatDrawer((st) => st.ask);
  const mark =
    kind === 'perps'
      ? perpLogoProps(logos, base)
      : kind === 'stocks'
        ? logoProps(logos, base)
        : { uri: null, pending: false };
  return (
    <Panel bodyStyle={{ paddingVertical: wspace.x3, gap: wspace.x3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
        {onMarkets ? <IconBtn icon="grid" label="Markets" onPress={onMarkets} /> : null}
        <AssetMark gradient={assetGradient(base)} {...mark} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <WText role="title" numberOfLines={1} style={{ flexShrink: 1 }}>
              {asset.name}
            </WText>
            <Badge
              label={kind === 'perps' ? 'Perp' : kind === 'stocks' ? 'xStock' : 'Meme'}
              tone="neutral"
            />
            {kind === 'perps' ? <Badge label={venueName(asset.venue)} tone="brand" /> : null}
            {s?.safety ? (
              <Badge
                label={s.safety.badge}
                tone={/danger|risk|high|warn|fail/i.test(s.safety.badge) ? 'warn' : 'neutral'}
              />
            ) : null}
          </View>
          <WText role="micro" color={colors.ink50} numberOfLines={1}>
            {s?.stat ?? ' '}
          </WText>
        </View>
        <IconBtn
          icon={starred ? 'starFilled' : 'star'}
          label={starred ? 'Remove from watchlist' : 'Add to watchlist'}
          active={starred}
          disabled={!watchReady}
          onPress={() =>
            void useWatchlist
              .getState()
              .toggle({ kind, market: asset.market, venue: asset.venue, name: asset.name.slice(0, 80) })
              .catch(() => undefined)
          }
        />
        {alertOn ? (
          <IconBtn icon="bell" label="Set a price alert" onPress={() => setAlerting(true)} />
        ) : null}
        {alerting && alertOn ? (
          <QuickAlertSheet symbol={alertOn} name={asset.name} onClose={() => setAlerting(false)} />
        ) : null}
        <Btn
          size="sm"
          icon="sparkle"
          label="Ask agent"
          tooltip="Opens the agent with a question drafted"
          onPress={() =>
            ask(
              DEFAULT_AGENT.name,
              `What do you make of ${kind === 'perps' ? `${base} perps` : asset.name} right now?`,
            )
          }
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: wspace.x2 }}>
          <WText role="price" figure="market">
            {s?.price == null ? (snapState.loading ? ' ' : '—') : price(s.price)}
          </WText>
          <WText role="num" figure="market" color={deltaColor(s?.change)}>
            {s?.change == null ? (kind === 'perps' ? 'mark' : '') : `${percent(s.change)} 24h`}
          </WText>
        </View>
        {(s?.rows ?? []).map(([k, v]) => (
          <View
            key={k}
            style={{
              gap: 1,
              paddingLeft: wspace.x4,
              borderLeftWidth: 1,
              borderLeftColor: colors.hairline,
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            <WText role="label" color={colors.ink40} numberOfLines={1}>
              {k}
            </WText>
            <WText role="num" figure="market" color={colors.ink70} numberOfLines={1}>
              {v}
            </WText>
          </View>
        ))}
      </View>
      {snapState.error ? (
        <WError compact error={snapState.error} onRetry={snapState.reload} label="Market" />
      ) : null}
    </Panel>
  );
}

type BookRow =
  | { type: 'perp'; key: string; p: Position }
  | { type: 'spot'; key: string; symbol: string; units: number; usd: number | null };

/** Positions, open orders and history, the three tabs every terminal keeps under the chart. */
function AccountTabs({
  kind,
  onAct,
}: {
  kind: ListKind;
  onAct: (a: Asset, action: Action) => void;
}) {
  const [tab, setTab] = useState<'positions' | 'orders' | 'history'>('positions');
  const address = useStore((st) => st.wallet?.address);
  const { state: book } = usePositionBook({ kind: 'perps' });
  const balance = useAsync(() => repos.portfolio.balance(), [address]);
  const history = useAsync(
    () => (tab === 'history' ? repos.activity.list() : Promise.resolve(null)),
    [tab, address],
  );
  const perpRows = useMemo(
    () => (book.loading ? [] : (book.data?.flatMap((v) => v.positions) ?? [])),
    [book.loading, book.data],
  );
  const failedVenues = book.loading
    ? []
    : (book.data?.filter((v) => v.error && !setupRequired(v.error)) ?? []);
  const spot = useMemo(
    () =>
      (balance.data?.holdings ?? []).filter(
        (h) => h.units > 0 && !['USDC', 'SOL'].includes(h.symbol),
      ),
    [balance.data],
  );
  const rows: BookRow[] = useMemo(
    () => [
      ...perpRows.map((p, i) => ({
        type: 'perp' as const,
        key: `perp:${p.asset.venue}:${p.asset.market}:${i}`,
        p,
      })),
      ...spot.map((h) => ({
        type: 'spot' as const,
        key: `spot:${h.symbol}`,
        symbol: h.symbol,
        units: h.units,
        usd: Number.isFinite(h.usd) ? h.usd : null,
      })),
    ],
    [perpRows, spot],
  );
  const name = (r: BookRow) => (r.type === 'perp' ? r.p.asset.name : r.symbol);
  const value = (r: BookRow) => (r.type === 'perp' ? (r.p.pnl ?? null) : r.usd);
  const columns: Column<BookRow>[] = [
    {
      key: 'market',
      label: 'Market',
      flex: 1,
      sort: (a, b) => name(a).localeCompare(name(b)),
      render: (r) => (
        <View style={{ minWidth: 0 }}>
          <WText role="bodyStrong" numberOfLines={1}>
            {name(r)}
          </WText>
          <WText role="micro" color={colors.ink45} numberOfLines={1}>
            {r.type === 'perp' ? r.p.detail : 'Wallet'}
          </WText>
        </View>
      ),
    },
    {
      key: 'side',
      label: 'Side',
      width: 64,
      render: (r) =>
        r.type === 'perp' ? (
          <Badge
            label={(r.p.side ?? '').toUpperCase() || 'OPEN'}
            tone={
              /long|buy|yes/i.test(r.p.side ?? '')
                ? 'up'
                : /short|sell|no/i.test(r.p.side ?? '')
                  ? 'down'
                  : 'neutral'
            }
          />
        ) : (
          <Badge label="SPOT" />
        ),
    },
    {
      key: 'size',
      label: 'Size',
      width: 92,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="units" color={colors.ink70}>
          {r.type === 'spot' ? r.units.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'}
        </WText>
      ),
    },
    {
      key: 'value',
      label: 'Value / P&L',
      width: 104,
      align: 'right',
      sort: (a, b) => (value(a) ?? -Infinity) - (value(b) ?? -Infinity),
      render: (r) =>
        r.type === 'perp' ? (
          r.p.pnl == null ? (
            <WText role="small" color={colors.ink45}>
              Unavailable
            </WText>
          ) : (
            <WText
              role="num"
              figure="own"
              color={deltaColor(r.p.pnl)}
            >{`${r.p.pnl > 0 ? '+' : ''}${money(r.p.pnl)}`}</WText>
          )
        ) : (
          <WText role="num" figure="own">
            {r.usd == null ? '—' : money(r.usd)}
          </WText>
        ),
    },
    {
      key: 'act',
      label: '',
      width: 128,
      align: 'right',
      render: (r) =>
        r.type === 'perp' ? (
          <View style={{ flexDirection: 'row', gap: wspace.x1 + 2 }}>
            <Btn size="sm" label="TP / SL" onPress={() => onAct(r.p.asset, 'tpsl')} />
            <Btn size="sm" label="Close" onPress={() => onAct(r.p.asset, 'close')} />
          </View>
        ) : (
          <Btn
            size="sm"
            label="Sell"
            onPress={() =>
              onAct(
                {
                  kind: r.symbol.endsWith('x') ? 'stocks' : 'memes',
                  market: r.symbol,
                  name: r.symbol,
                  venue: 'jupiter',
                },
                'sell',
              )
            }
          />
        ),
    },
  ];
  const loading = book.loading || balance.loading;
  return (
    <Panel
      flush
      style={{ height: 248 }}
      title={
        <TabStrip
          label="Account"
          tabs={[
            { value: 'positions', label: 'Positions', count: rows.length },
            { value: 'orders', label: 'Open orders' },
            { value: 'history', label: 'History' },
          ]}
          value={tab}
          onChange={setTab}
        />
      }
      right={
        tab === 'positions' && failedVenues.length ? (
          <WText role="small" color={colors.warn} numberOfLines={1}>
            {`${failedVenues.map((v) => venueName(v.venue)).join(', ')} did not answer`}
          </WText>
        ) : null
      }
    >
      {tab === 'positions' ? (
        book.error ? (
          <WError error={book.error} onRetry={book.reload} label="Positions" />
        ) : loading ? (
          <SkeletonRows count={4} />
        ) : (
          <Table
            columns={columns}
            rows={rows}
            rowKey={(r) => r.key}
            empty={
              <WEmpty
                compact
                icon="candles"
                title="No open positions"
                body={
                  kind === 'perps'
                    ? 'Open a long or short from the ticket; it shows here with its live P&L.'
                    : 'Buy from the ticket; holdings show here at their value.'
                }
              />
            }
          />
        )
      ) : tab === 'orders' ? (
        <WEmpty
          compact
          icon="sort"
          title="No resting orders"
          body="xorr fills at market through the venue, so nothing waits on a book. Take profit and stop loss are set on an open position from Positions."
        />
      ) : history.error ? (
        <WError error={history.error} onRetry={history.reload} label="History" />
      ) : history.loading ? (
        <SkeletonRows count={4} />
      ) : (
        <HistoryTable items={history.data ?? []} />
      )}
    </Panel>
  );
}

function HistoryTable({ items }: { items: ActivityEvent[] }) {
  const columns: Column<ActivityEvent>[] = [
    {
      key: 'at',
      label: 'Time',
      width: 130,
      sort: (a, b) => (a.at ?? 0) - (b.at ?? 0),
      render: (e) => (
        <WText role="small" color={colors.ink55} figure="market">
          {e.at
            ? new Date(e.at).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : e.t}
        </WText>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      flex: 1,
      render: (e) => (
        <WText role="bodyStrong" numberOfLines={1}>
          {e.action}
        </WText>
      ),
    },
    {
      key: 'detail',
      label: 'Detail',
      flex: 2,
      render: (e) => (
        <WText role="small" color={colors.ink55} numberOfLines={1}>
          {e.detail}
        </WText>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      width: 120,
      align: 'right',
      render: (e) => (
        <WText role="num" figure="own">
          {e.amount || '—'}
        </WText>
      ),
    },
    {
      key: 'tx',
      label: 'Tx',
      width: 60,
      align: 'right',
      render: (e) =>
        e.explorer && /^https?:/.test(e.explorer) ? (
          <Hoverable
            accessibilityRole="link"
            accessibilityLabel="Open transaction"
            tooltip="Open in explorer"
            tooltipSide="left"
            onPress={() => void Linking.openURL(e.explorer!)}
            style={{
              width: 24,
              height: 24,
              borderRadius: 4,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="external" size={13} color={colors.ink55} />
          </Hoverable>
        ) : (
          <WText role="small" color={colors.ink38}>
            —
          </WText>
        ),
    },
  ];
  return (
    <Table
      columns={columns}
      rows={items}
      rowKey={(e) => e.id}
      initialSort={{ key: 'at', dir: 'desc' }}
      empty={
        <WEmpty
          compact
          icon="activity"
          title="Nothing traded yet"
          body="Every fill, with its transaction, lands here as it confirms."
        />
      }
    />
  );
}
