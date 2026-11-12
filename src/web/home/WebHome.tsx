/**
 * Home on the desktop (2026-11-13): the account at a glance, the way Robinhood's web portfolio reads. A ticker of the
 * majors across the top; the balance with today's change beside the account's value over time; then every position in
 * one sortable table, the watchlist, the day's movers and the calls your crews are posting.
 *
 * Every figure is read live: the balance from the chain, the history from the server's snapshots, positions venue by
 * venue, prices from the same lists the terminal reads. Where a read fails, the panel says which one.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { system } from '@/data/system';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { useAgentStatus } from '@/shell/AgentStatus';
import { useHasHydrated, useStore } from '@/state/store';
import { useMemePreferences } from '@/trade/storage';
import { usePositionBook } from '@/trade/Positions';
import { crewApi, since, type FeedCall } from '@/crew/api';
import { callMove } from '@/crew/CallCard';
import { todayChange } from '@/nav/home';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { AssetMark, alpha, colors, money, percent, price, setupRequired } from '@/ui';
import { venueName } from '@/trade/model';
import {
  Badge,
  Btn,
  Hoverable,
  Page,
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
import { LineChart } from '../LineChart';
import { marketHref, perpBase, tradeHref, type MarketRef } from '../routes';
import { useWebUi, watchId } from '../state';
import { wcolor, wradius, wspace } from '../theme';

type Range = '1D' | '1W' | '1M' | 'ALL';
const MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE'];

export function WebHome() {
  const hydrated = useHasHydrated();
  const wallet = useStore((s) => s.wallet);
  const walletChecked = useStore((s) => s.walletChecked);
  if (hydrated && walletChecked && !wallet) return <Redirect href="/welcome" />;
  return (
    <Page>
      <Ticker />
      <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
        <BalanceCard />
        <ValueChart />
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
        <View style={{ flex: 2, minWidth: 0 }}>
          <PositionsPanel />
        </View>
        <View style={{ flex: 1, minWidth: 300 }}>
          <Watchlist />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Movers />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <CrewFeed />
        </View>
      </View>
    </Page>
  );
}

/** Prices by market, from the lists the terminal keeps warm: `stocks:NVDAx`, `perps:SOL`, `memes:<mint>`. */
function usePriceBook() {
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const feed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  return useMemo(() => {
    const m = new Map<
      string,
      { price: number | null; change: number | null; name?: string; venue?: string }
    >();
    for (const r of stocks.data?.rows ?? [])
      m.set(`stocks:${r.symbol}`, {
        price: r.price,
        change: r.change24hPct,
        name: r.name.replace(/\s*xStock$/i, ''),
      });
    for (const { row, venues } of perps.data?.rows ?? [])
      m.set(`perps:${row.market}`, {
        price: row.markPrice,
        change: null,
        name: row.name,
        venue: venues[0],
      });
    for (const p of feed.data?.pools ?? [])
      m.set(`memes:${p.mint}`, {
        price: p.priceUsd,
        change: p.change24hPct ?? null,
        name: p.symbol,
      });
    return { map: m, stocks, perps, feed };
  }, [stocks, perps, feed]);
}

/* ------------------------------------------------------------------ ticker */

function Ticker() {
  const router = useRouter();
  const { stocks, perps } = usePriceBook();
  const items: (MarketRef & { label: string; price: number | null; change: number | null })[] = [
    ...MAJORS.flatMap((b) => {
      const r = perps.data?.rows.find((x) => perpBase(x.row.market) === b);
      return r
        ? [
            {
              kind: 'perps' as const,
              market: r.row.market,
              venue: r.venues[0] ?? 'phoenix',
              label: `${b}-PERP`,
              price: r.row.markPrice,
              change: null,
            },
          ]
        : [];
    }),
    ...(stocks.data?.rows ?? [])
      .filter((r) => r.price != null)
      .slice(0, 6)
      .map((r) => ({
        kind: 'stocks' as const,
        market: r.symbol,
        venue: 'jupiter',
        label: r.symbol,
        price: r.price,
        change: r.change24hPct,
      })),
  ];
  if (!items.length) return <View style={{ height: 36 }} />;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 36,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: wcolor.panel,
        overflow: 'hidden',
      }}
      accessibilityLabel="Market ticker"
    >
      {items.map((t, i) => (
        <Hoverable
          key={`${t.kind}:${t.market}`}
          accessibilityRole="link"
          accessibilityLabel={`${t.label} ${t.price == null ? '' : price(t.price)}`}
          onPress={() => router.push(tradeHref(t))}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 36,
            paddingHorizontal: wspace.x3,
            borderLeftWidth: i ? 1 : 0,
            borderLeftColor: colors.hairline,
          }}
        >
          <WText role="smallStrong">{t.label}</WText>
          <WText role="num" figure="market" color={colors.ink70}>
            {t.price == null ? '—' : price(t.price)}
          </WText>
          {t.change != null ? (
            <WText role="num" figure="market" color={deltaColor(t.change)}>
              {percent(t.change)}
            </WText>
          ) : null}
        </Hoverable>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ balance and value */

function BalanceCard() {
  const router = useRouter();
  const address = useStore((s) => s.wallet?.address);
  const hidden = useStore((s) => s.balancesHidden);
  const toggle = useStore((s) => s.toggleBalancesHidden);
  const balance = useAsync(() => repos.portfolio.balance(), [address]);
  const today = useAsync(() => system.portfolioHistory('1D'), [address]);
  const agent = useAgentStatus();
  useFreshOnReturn(balance);
  const change =
    !today.loading && !today.error ? todayChange(today.data?.points, new Date()) : null;
  const b = balance.data;
  const invested = b ? Math.max(0, b.total - b.cash - b.agents) : null;
  return (
    <Panel style={{ width: 360 }} bodyStyle={{ gap: wspace.x4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <WText role="label" color={colors.ink45} style={{ flex: 1 }}>
          Total balance
        </WText>
        <Btn
          size="sm"
          variant="ghost"
          label={hidden ? 'Show' : 'Hide'}
          accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
          onPress={toggle}
        />
      </View>
      <View style={{ gap: wspace.x1 }}>
        {balance.loading ? (
          <SkeletonRows count={1} height={44} />
        ) : (
          <WText role="display" figure="own">
            {!balance.error && b ? money(b.total) : '—'}
          </WText>
        )}
        {change !== null ? (
          <WText role="num" figure="own" color={deltaColor(change)}>
            {`${change > 0 ? '+' : ''}${money(change)} today`}
          </WText>
        ) : (
          <WText role="small" color={colors.ink40}>
            {today.error ? 'Today’s change could not be read.' : 'No change recorded today yet.'}
          </WText>
        )}
        {balance.error ? (
          <WError compact error={balance.error} onRetry={balance.reload} label="Balance" />
        ) : null}
      </View>
      {b ? (
        <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
          {(
            [
              ['Cash', b.cash],
              ['Invested', invested],
              ['Agent wallets', b.agents],
            ] as const
          ).map(([k, v]) => (
            <View
              key={k}
              style={{
                flex: 1,
                gap: 2,
                padding: wspace.x2 + 2,
                borderRadius: wradius.control,
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <WText role="micro" color={colors.ink45}>
                {k}
              </WText>
              <WText role="num" figure="own" numberOfLines={1}>
                {v == null ? '—' : money(v)}
              </WText>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        <Btn
          variant="primary"
          icon="plus"
          label="Deposit"
          onPress={() => router.push('/deposit')}
          style={{ flex: 1 }}
        />
        <Btn
          icon="candles"
          label="Trade"
          onPress={() => router.push('/trade')}
          style={{ flex: 1 }}
        />
        <Btn icon="send" label="Send" onPress={() => router.push('/send')} style={{ flex: 1 }} />
      </View>
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={`Agent ${agent.label}. Open agent`}
        onPress={() => router.push('/agent-home')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x2 + 2,
          height: 40,
          paddingHorizontal: wspace.x3,
          borderRadius: wradius.control,
          borderWidth: 1,
          borderColor: wcolor.border,
        }}
      >
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor:
              agent.label === 'Running'
                ? colors.brandMint
                : agent.label === 'Paused'
                  ? colors.warn
                  : colors.ink38,
          }}
        />
        <WText role="bodyStrong" style={{ flex: 1 }}>{`Agent ${agent.label.toLowerCase()}`}</WText>
        <WText role="small" color={colors.ink45}>
          {agent.data?.standing === 'none' ? 'Set its limits' : 'Open'}
        </WText>
        <Icon name="chevron" size={12} color={colors.ink38} />
      </Hoverable>
      {b?.cash === 0 ? (
        <View
          style={{
            padding: wspace.x3,
            borderRadius: wradius.control,
            backgroundColor: alpha(colors.accent, 0.08),
            borderWidth: 1,
            borderColor: alpha(colors.accent, 0.25),
            gap: wspace.x1,
          }}
        >
          <WText role="bodyStrong">Add funds to start trading</WText>
          <WText role="small" color={colors.ink55}>
            Send USDC or SOL to your wallet on Solana. It shows here the moment it lands.
          </WText>
        </View>
      ) : null}
    </Panel>
  );
}

function ValueChart() {
  const address = useStore((s) => s.wallet?.address);
  const [range, setRange] = useState<Range>('1W');
  const history = useAsync(() => system.portfolioHistory(range), [range, address]);
  const points = (history.data?.points ?? [])
    .filter((p) => Number.isFinite(p.totalUsd))
    .map((p) => ({ at: p.at, value: p.totalUsd }));
  const first = points[0]?.value;
  const last = points.at(-1)?.value;
  const pnl = first != null && last != null && points.length >= 2 ? last - first : null;
  const pct = pnl != null && first ? (pnl / first) * 100 : null;
  return (
    <Panel
      style={{ flex: 1, minWidth: 0 }}
      title={
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: wspace.x3 }}>
          <WText role="h2">Account value</WText>
          {pnl != null ? (
            <WText role="num" figure="own" color={deltaColor(pnl)}>
              {`${pnl > 0 ? '+' : ''}${money(pnl)}${pct != null ? ` (${percent(pct)})` : ''}`}
            </WText>
          ) : null}
        </View>
      }
      right={
        <TabStrip
          boxed
          label="Range"
          tabs={[
            { value: '1D', label: '1D' },
            { value: '1W', label: '1W' },
            { value: '1M', label: '1M' },
            { value: 'ALL', label: 'All' },
          ]}
          value={range}
          onChange={setRange}
        />
      }
    >
      {history.error ? (
        <WError error={history.error} onRetry={history.reload} label="History" />
      ) : history.loading ? (
        <SkeletonRows count={5} height={40} />
      ) : (
        <LineChart
          points={points}
          height={248}
          tone={pnl != null && pnl < 0 ? colors.down : colors.up}
          format={(v) => money(v)}
          formatTime={(at) =>
            new Date(at).toLocaleString(
              'en-US',
              range === '1D'
                ? { hour: '2-digit', minute: '2-digit' }
                : { month: 'short', day: 'numeric' },
            )
          }
          emptyText="Not enough snapshots in this range yet. The value is recorded as you trade and every few minutes."
        />
      )}
      <WText role="micro" color={colors.ink38} style={{ marginTop: wspace.x2 }}>
        Read from the chain at each snapshot; deposits and withdrawals move it too.
      </WText>
    </Panel>
  );
}

/* ------------------------------------------------------------------ positions */

type Holding = {
  key: string;
  name: string;
  type: 'Stock' | 'Token' | 'Perp' | 'Predict';
  detail: string;
  value: number | null;
  pnl: number | null;
  href?: ReturnType<typeof marketHref>;
  side?: string;
};

function PositionsPanel() {
  const router = useRouter();
  const address = useStore((s) => s.wallet?.address);
  const balance = useAsync(() => repos.portfolio.balance(), [address]);
  const { state: perps } = usePositionBook({ kind: 'perps' });
  const { state: preds } = usePositionBook({ kind: 'predict', source: 'pmamm' });
  const rows: Holding[] = useMemo(() => {
    const out: Holding[] = [];
    for (const h of (balance.data?.holdings ?? []).filter(
      (x) => x.units > 0 && !['USDC', 'SOL'].includes(x.symbol),
    ))
      out.push({
        key: `h:${h.symbol}`,
        name: h.symbol,
        type: h.symbol.endsWith('x') ? 'Stock' : 'Token',
        detail: `${h.units.toLocaleString('en-US', { maximumFractionDigits: 6 })} held`,
        value: Number.isFinite(h.usd) ? h.usd : null,
        pnl: null,
        href: h.symbol.endsWith('x')
          ? tradeHref({ kind: 'stocks', market: h.symbol, venue: 'jupiter' })
          : undefined,
      });
    for (const v of perps.loading ? [] : (perps.data ?? []))
      for (const p of v.positions)
        out.push({
          key: `p:${v.venue}:${p.asset.market}`,
          name: p.asset.name,
          type: 'Perp',
          detail: p.detail,
          value: null,
          pnl: p.pnl ?? null,
          side: p.side,
          href: tradeHref({ kind: 'perps', market: p.asset.market, venue: p.asset.venue }),
        });
    for (const v of preds.loading ? [] : (preds.data ?? []))
      for (const p of v.positions)
        out.push({
          key: `q:${p.asset.market}`,
          name: p.asset.name,
          type: 'Predict',
          detail: p.detail,
          value: null,
          pnl: null,
          side: p.side,
          href: marketHref({ kind: 'predict', market: p.asset.market, venue: p.asset.venue }),
        });
    return out;
  }, [balance.data, perps.loading, perps.data, preds.loading, preds.data]);
  const failed = [
    balance.error && 'Balance',
    perps.error && 'Perps',
    ...(perps.data ?? [])
      .filter((v) => v.error && !setupRequired(v.error))
      .map((v) => venueName(v.venue)),
    preds.error && 'Predict',
  ].filter(Boolean) as string[];
  const cols: Column<Holding>[] = [
    {
      key: 'name',
      label: 'Asset',
      flex: 2,
      sort: (a, b) => a.name.localeCompare(b.name),
      render: (r) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2, minWidth: 0 }}>
          <AssetMark
            gradient={assetGradient(r.type === 'Perp' ? perpBase(r.name) : r.name)}
            size={22}
          />
          <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {r.name}
          </WText>
          {r.side ? (
            <Badge
              label={r.side.toUpperCase()}
              tone={/long|yes/i.test(r.side) ? 'up' : /short|no/i.test(r.side) ? 'down' : 'neutral'}
            />
          ) : null}
        </View>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      width: 80,
      sort: (a, b) => a.type.localeCompare(b.type),
      render: (r) => (
        <WText role="small" color={colors.ink55}>
          {r.type}
        </WText>
      ),
    },
    {
      key: 'detail',
      label: 'Holding',
      flex: 1.4,
      render: (r) => (
        <WText role="small" color={colors.ink55} figure="units" numberOfLines={1}>
          {r.detail}
        </WText>
      ),
    },
    {
      key: 'value',
      label: 'Value',
      width: 110,
      align: 'right',
      sort: (a, b) => (a.value ?? -Infinity) - (b.value ?? -Infinity),
      render: (r) => (
        <WText role="num" figure="own">
          {r.value == null ? '—' : money(r.value)}
        </WText>
      ),
    },
    {
      key: 'pnl',
      label: 'P&L',
      width: 110,
      align: 'right',
      sort: (a, b) => (a.pnl ?? -Infinity) - (b.pnl ?? -Infinity),
      render: (r) =>
        r.pnl == null ? (
          <WText role="small" color={colors.ink38}>
            —
          </WText>
        ) : (
          <WText
            role="num"
            figure="own"
            color={deltaColor(r.pnl)}
          >{`${r.pnl > 0 ? '+' : ''}${money(r.pnl)}`}</WText>
        ),
    },
  ];
  const loading = balance.loading || perps.loading || preds.loading;
  return (
    <Panel
      flush
      title="Positions"
      right={
        failed.length ? (
          <WText role="small" color={colors.warn} numberOfLines={1}>
            {`${failed.join(', ')} could not be read`}
          </WText>
        ) : (
          <WText role="small" color={colors.ink45}>
            {loading ? ' ' : `${rows.length} open`}
          </WText>
        )
      }
      style={{ minHeight: 280 }}
    >
      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <Table
          scroll={false}
          columns={cols}
          rows={rows}
          rowKey={(r) => r.key}
          rowLabel={(r) => `${r.name}, ${r.type}`}
          onRowPress={(r) => r.href && router.push(r.href)}
          initialSort={{ key: 'value', dir: 'desc' }}
          empty={
            <WEmpty
              icon="assets"
              title="Nothing held yet"
              body="Stocks, tokens, perps and predictions you hold show here together, with their value and live P&L."
              action={{
                label: 'Open the terminal',
                icon: 'candles',
                onPress: () => router.push('/trade'),
              }}
            />
          }
        />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ watchlist */

function Watchlist() {
  const router = useRouter();
  const starred = useWebUi((s) => s.watchlist);
  const toggle = useWebUi((s) => s.toggleWatch);
  const prefs = useMemePreferences();
  const { map } = usePriceBook();
  const memeMints = prefs.watchlist.filter(
    (m) => !starred.some((w) => w.kind === 'memes' && w.market === m),
  );
  const missing = [
    ...starred.filter((w) => w.kind === 'memes').map((w) => w.market),
    ...memeMints,
  ].filter((m) => !map.has(`memes:${m}`));
  const extra = useAsync(async () => {
    const res = await Promise.allSettled(missing.map((m) => memes.token(m)));
    return Object.fromEntries(
      res.map((r, i) => [
        missing[i]!,
        r.status === 'fulfilled'
          ? { price: r.value.market?.priceUsd ?? null, name: r.value.market?.symbol ?? missing[i]! }
          : null,
      ]),
    );
  }, [missing.join(',')]);
  const items = [
    ...starred,
    ...memeMints.map((m) => ({
      kind: 'memes' as const,
      market: m,
      venue: 'jupiter',
      name: extra.data?.[m]?.name ?? `${m.slice(0, 4)}…`,
    })),
  ];
  const logos = useLogos(
    items
      .filter((w) => w.kind !== 'memes')
      .map((w) => (w.kind === 'perps' ? perpBase(w.market) : w.market)),
  );
  return (
    <Panel
      flush
      title="Watchlist"
      right={
        <WText role="small" color={colors.ink45}>
          {items.length ? `${items.length}` : ' '}
        </WText>
      }
    >
      {items.length ? (
        items.map((w) => {
          const p =
            map.get(watchId(w)) ??
            (w.kind === 'memes' ? (extra.data?.[w.market] ?? undefined) : undefined);
          const change = p && 'change' in p ? p.change : null;
          const mark =
            w.kind === 'perps'
              ? perpLogoProps(logos, perpBase(w.market))
              : w.kind === 'stocks'
                ? logoProps(logos, w.market)
                : { uri: null, pending: false };
          return (
            <Hoverable
              key={watchId(w)}
              accessibilityRole="link"
              accessibilityLabel={`${w.name}, open in the terminal`}
              onPress={() => router.push(tradeHref(w))}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: wspace.x2 + 2,
                height: 44,
                paddingHorizontal: wspace.x4,
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <AssetMark
                gradient={assetGradient(w.kind === 'perps' ? perpBase(w.market) : w.name)}
                {...mark}
                size={22}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <WText role="bodyStrong" numberOfLines={1}>
                  {w.name}
                </WText>
                <WText role="micro" color={colors.ink45}>
                  {w.kind === 'perps' ? 'Perp' : w.kind === 'stocks' ? 'xStock' : 'Meme'}
                </WText>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <WText role="num" figure="market">
                  {p?.price == null
                    ? extra.loading && w.kind === 'memes'
                      ? ' '
                      : '—'
                    : price(p.price)}
                </WText>
                {change != null ? (
                  <WText role="micro" figure="market" color={deltaColor(change)}>
                    {percent(change)}
                  </WText>
                ) : null}
              </View>
              {starred.some((x) => watchId(x) === watchId(w)) ? (
                <Hoverable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${w.name} from the watchlist`}
                  tooltip="Remove"
                  tooltipSide="left"
                  onPress={() => toggle(w)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 4,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="starFilled" size={13} color={colors.brandLavender} />
                </Hoverable>
              ) : null}
            </Hoverable>
          );
        })
      ) : (
        <WEmpty
          compact
          icon="star"
          title="Your watchlist is empty"
          body="Star a stock, perp or meme in the terminal to keep its price here."
          action={{ label: 'Open the terminal', onPress: () => router.push('/trade') }}
        />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ movers and the crew feed */

function Movers() {
  const router = useRouter();
  const { stocks } = usePriceBook();
  const priced = (stocks.data?.rows ?? []).filter((r) => r.price != null && r.change24hPct != null);
  const up = priced
    .slice()
    .sort((a, b) => b.change24hPct! - a.change24hPct!)
    .slice(0, 5);
  const down = priced
    .slice()
    .sort((a, b) => a.change24hPct! - b.change24hPct!)
    .slice(0, 5);
  const logos = useLogos([...up, ...down].map((r) => r.symbol));
  const col = (title: string, list: typeof up) => (
    <View style={{ flex: 1, minWidth: 0 }}>
      <WText
        role="label"
        color={colors.ink40}
        style={{ paddingHorizontal: wspace.x4, paddingVertical: wspace.x2 }}
      >
        {title}
      </WText>
      {list.map((r) => (
        <Hoverable
          key={r.symbol}
          accessibilityRole="link"
          accessibilityLabel={`${r.symbol} ${percent(r.change24hPct!)}`}
          onPress={() =>
            router.push(tradeHref({ kind: 'stocks', market: r.symbol, venue: 'jupiter' }))
          }
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 40,
            paddingHorizontal: wspace.x4,
          }}
        >
          <AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={22} />
          <WText role="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {r.symbol}
          </WText>
          <WText role="num" figure="market" color={colors.ink70}>
            {price(r.price!)}
          </WText>
          <WText
            role="num"
            figure="market"
            color={deltaColor(r.change24hPct)}
            style={{ width: 64, textAlign: 'right' }}
          >
            {percent(r.change24hPct!)}
          </WText>
        </Hoverable>
      ))}
    </View>
  );
  return (
    <Panel
      flush
      title="Today’s movers"
      right={
        <Btn size="sm" variant="ghost" label="Discover" onPress={() => router.push('/discover')} />
      }
    >
      {stocks.error ? (
        <WError error={stocks.error} onRetry={stocks.reload} label="Movers" />
      ) : stocks.loading ? (
        <SkeletonRows count={5} />
      ) : priced.length ? (
        <View style={{ flexDirection: 'row', paddingBottom: wspace.x2 }}>
          {col('Gainers', up)}
          <View style={{ width: 1, backgroundColor: colors.hairline }} />
          {col('Losers', down)}
        </View>
      ) : (
        <WEmpty
          compact
          icon="markets"
          title="No stock moves reported yet today"
          body="xStock prices fill in as the market opens."
        />
      )}
      <WText
        role="micro"
        color={colors.ink38}
        style={{ paddingHorizontal: wspace.x4, paddingBottom: wspace.x3 }}
      >
        Tokenized US stocks on Solana, 24h change.
      </WText>
    </Panel>
  );
}

function CrewFeed() {
  const router = useRouter();
  const feed = useAsync(() => crewApi.feed(), []);
  useFreshOnReturn(feed);
  const { map } = usePriceBook();
  const ask = useChatDrawer((s) => s.ask);
  const calls = (feed.data?.calls ?? []).slice(0, 6);
  return (
    <Panel
      flush
      title="Crew calls"
      right={
        <Btn size="sm" variant="ghost" label="All crews" onPress={() => router.push('/crew')} />
      }
    >
      {feed.error ? (
        <WError error={feed.error} onRetry={feed.reload} label="Crew calls" />
      ) : feed.loading ? (
        <SkeletonRows count={4} height={52} />
      ) : calls.length ? (
        calls.map((c: FeedCall) => {
          const call = c.call!;
          const now = map.get(`${call.kind}:${call.market}`)?.price ?? null;
          const move = callMove(call, now);
          const buy = ['long', 'buy', 'yes'].includes(call.side);
          return (
            <Hoverable
              key={c.id}
              accessibilityRole="link"
              accessibilityLabel={`${c.crew.name}: ${call.side} ${call.market}`}
              onPress={() => router.push(`/crew/${c.crew.id}` as never)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: wspace.x3,
                height: 52,
                paddingHorizontal: wspace.x4,
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <Badge label={call.side.toUpperCase()} tone={buy ? 'up' : 'down'} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <WText
                  role="bodyStrong"
                  numberOfLines={1}
                >{`${call.kind === 'memes' ? `${call.market.slice(0, 4)}…` : call.market}${call.leverage ? ` ${call.leverage}×` : ''}`}</WText>
                <WText
                  role="micro"
                  color={colors.ink45}
                  numberOfLines={1}
                >{`${c.crew.name} · ${c.author.walletShort} · ${since(c.createdAt)}`}</WText>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <WText role="num" figure="market" color={deltaColor(move)}>
                  {move == null
                    ? '—'
                    : `${move >= 0 ? '+' : '−'}${Math.abs(move).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`}
                </WText>
                <WText role="micro" color={colors.ink40}>
                  {`${c.copyCount} copied`}
                </WText>
              </View>
              <Hoverable
                accessibilityRole="button"
                accessibilityLabel="Ask the agent about this call"
                tooltip="Ask the agent"
                tooltipSide="left"
                onPress={() =>
                  ask(
                    DEFAULT_AGENT.name,
                    `My crew called ${call.side} ${call.kind === 'perps' ? `${call.market.replace(/[-/].*$/, '')} perps` : call.market}. What do you make of it right now?`,
                  )
                }
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="sparkle" size={13} color={colors.ink55} />
              </Hoverable>
            </Hoverable>
          );
        })
      ) : (
        <WEmpty
          compact
          icon="users"
          title="No calls from your crews yet"
          body="Join a crew and its callers’ trades land here with their live move."
          action={{ label: 'Find a crew', onPress: () => router.push('/crew') }}
        />
      )}
    </Panel>
  );
}
