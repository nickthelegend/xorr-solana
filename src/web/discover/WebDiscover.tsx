/**
 * Discover on the desktop (2026-11-13): the whole market on one screen, the way a terminal's markets overview reads.
 * The day's biggest stock moves both ways side by side, the four perps majors with the day's line, the memes being
 * traded with their volume and liquidity, and the crews and callers worth following. Every figure is live from the
 * lists the terminal reads (and shares their cache); every row opens its market, crew or trader.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { system } from '@/data/system';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { memes, type MemePool } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { crewApi, type CrewSummary, type Leader } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { venueName } from '@/trade/model';
import { useWebUi } from '../state';
import { AssetMark, Sparkline, colors, compactMoney, percent, price } from '@/ui';
import {
  Btn,
  Hoverable,
  Kbd,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  Table,
  WEmpty,
  WError,
  WText,
  deltaColor,
  modKey,
  type Column,
} from '../kit';
import { perpBase, tradeHref } from '../routes';
import { wcolor, wradius, wspace } from '../theme';

const MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE'];

type StockRow = { symbol: string; name: string; price: number | null; change24hPct: number | null };

export function WebDiscover() {
  const router = useRouter();
  return (
    <Page>
      <PageHead
        title="Discover"
        sub="What is moving across stocks, perps and memes today, and the crews worth following."
        right={
          <Hoverable
            accessibilityRole="search"
            accessibilityLabel={`Search every market, ${modKey} K`}
            onPress={() => useWebUi.getState().setPalette(true)}
            style={{
              height: 34,
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x2,
              paddingHorizontal: wspace.x3,
              borderRadius: wradius.control,
              borderWidth: 1,
              borderColor: colors.inputBorder,
              backgroundColor: colors.inputBg,
            }}
          >
            <WText role="body" color={colors.ink45}>
              Find a market
            </WText>
            <Kbd>{modKey === 'Cmd' ? 'Cmd K' : 'Ctrl K'}</Kbd>
          </Hoverable>
        }
      />
      <Majors />
      <StockMovers />
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
        <View style={{ flex: 3, minWidth: 0 }}>
          <HotMemes />
        </View>
        <View style={{ flex: 2, minWidth: 320, gap: wspace.x4 }}>
          <CrewsToJoin onAll={() => router.push('/crew/leaderboard' as Href)} />
          <TopCallers onAll={() => router.push('/crew/leaderboard' as Href)} />
        </View>
      </View>
    </Page>
  );
}

/* ------------------------------------------------------------------ perps majors */

function Majors() {
  const router = useRouter();
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const sparks = useAsync(() => repos.markets.sparklines(MAJORS), []);
  const logos = useLogos(MAJORS);
  const rows = MAJORS.map((b) => perps.data?.rows.find(({ row }) => perpBase(row.market) === b));
  if (perps.error) return <WError error={perps.error} onRetry={perps.reload} label="Perps" />;
  return (
    <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
      {MAJORS.map((b, i) => {
        const r = rows[i];
        const line = (sparks.data as Record<string, number[]> | undefined)?.[b];
        const day = line && line.length > 1 ? ((line.at(-1)! - line[0]!) / line[0]!) * 100 : null;
        return (
          <Hoverable
            key={b}
            accessibilityRole="link"
            accessibilityLabel={`${b} perpetual, open in the terminal`}
            disabled={!r}
            onPress={() =>
              r && router.push(tradeHref({ kind: 'perps', market: r.row.market, venue: r.venues[0] ?? 'phoenix' }))
            }
            hoverStyle={{ borderColor: wcolor.borderStrong }}
            style={{
              flex: 1,
              minWidth: 0,
              gap: wspace.x2,
              padding: wspace.x4,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: wcolor.border,
              backgroundColor: wcolor.panel,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
              <AssetMark gradient={assetGradient(b)} {...perpLogoProps(logos, b)} size={24} />
              <WText role="bodyStrong" style={{ flex: 1 }}>{`${b}-PERP`}</WText>
              {day != null ? (
                <WText role="num" figure="market" color={deltaColor(day)}>
                  {percent(day)}
                </WText>
              ) : null}
            </View>
            {perps.loading && !r ? (
              <SkeletonRows count={2} height={22} />
            ) : (
              <>
                <WText role="price" figure="market">
                  {r?.row.markPrice == null ? '—' : price(r.row.markPrice)}
                </WText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
                  <WText role="micro" color={colors.ink45} style={{ flex: 1 }} numberOfLines={1}>
                    {r
                      ? `${r.venues.length > 1 ? `${r.venues.length} venues` : venueName(r.venues[0]!)} · up to ${r.row.maxLeverage}×`
                      : 'Not listed on any venue right now'}
                  </WText>
                  {line && line.length > 1 ? <Sparkline data={line} width={88} height={22} /> : null}
                </View>
              </>
            )}
          </Hoverable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ stock movers */

function StockMovers() {
  const router = useRouter();
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const priced = (stocks.data?.rows ?? []).filter((r) => r.price != null && r.change24hPct != null);
  // A gainer rose and a loser fell: on a quiet day the lists are shorter rather than padded with the other side.
  const gainers = priced
    .filter((r) => r.change24hPct! > 0)
    .sort((a, b) => b.change24hPct! - a.change24hPct!)
    .slice(0, 8);
  const losers = priced
    .filter((r) => r.change24hPct! < 0)
    .sort((a, b) => a.change24hPct! - b.change24hPct!)
    .slice(0, 8);
  const logos = useLogos([...gainers, ...losers].map((r) => r.symbol));
  const columns: Column<StockRow>[] = [
    {
      key: 'name',
      label: 'Stock',
      flex: 2,
      render: (r) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2, minWidth: 0 }}>
          <AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={22} />
          <WText role="bodyStrong">{r.symbol}</WText>
          <WText role="small" color={colors.ink45} numberOfLines={1} style={{ flexShrink: 1 }}>
            {r.name.replace(/\s*xStock$/i, '')}
          </WText>
        </View>
      ),
    },
    {
      key: 'price',
      label: 'Price',
      width: 100,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="market">
          {r.price == null ? '—' : price(r.price)}
        </WText>
      ),
    },
    {
      key: 'chg',
      label: '24h',
      width: 76,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="market" color={deltaColor(r.change24hPct)}>
          {r.change24hPct == null ? '—' : percent(r.change24hPct)}
        </WText>
      ),
    },
  ];
  const table = (title: string, rows: StockRow[]) => (
    <Panel
      flush
      title={title}
      style={{ flex: 1 }}
      right={<Btn size="sm" variant="ghost" label="All stocks" onPress={() => router.push(tradeHref({ kind: 'stocks', market: rows[0]?.symbol ?? 'NVDAx', venue: 'jupiter' }))} />}
    >
      {stocks.error ? (
        <WError error={stocks.error} onRetry={stocks.reload} label="Stocks" />
      ) : stocks.loading ? (
        <SkeletonRows count={8} />
      ) : (
        <Table
          scroll={false}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.symbol}
          rowLabel={(r) => `${r.symbol}, open in the terminal`}
          onRowPress={(r) => router.push(tradeHref({ kind: 'stocks', market: r.symbol, venue: 'jupiter' }))}
          empty={<WEmpty compact icon="markets" title="No stock has a day’s change yet" body="Prices fill in as the market opens." />}
        />
      )}
    </Panel>
  );
  return (
    <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'flex-start' }}>
      {table('Top gainers', gainers)}
      {table('Top losers', losers)}
    </View>
  );
}

/* ------------------------------------------------------------------ memes */

function HotMemes() {
  const router = useRouter();
  const hot = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  const pools = (hot.data?.pools ?? []).slice(0, 12);
  const columns: Column<MemePool>[] = [
    {
      key: 'name',
      label: 'Token',
      flex: 2,
      render: (p) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2, minWidth: 0 }}>
          <AssetMark gradient={assetGradient(p.symbol)} uri={p.imageUrl ?? null} size={22} />
          <WText role="bodyStrong" numberOfLines={1}>
            {p.symbol}
          </WText>
          <WText role="small" color={colors.ink45} numberOfLines={1} style={{ flexShrink: 1 }}>
            {p.name}
          </WText>
        </View>
      ),
    },
    {
      key: 'price',
      label: 'Price',
      width: 100,
      align: 'right',
      sort: (a, b) => (a.priceUsd ?? 0) - (b.priceUsd ?? 0),
      render: (p) => (
        <WText role="num" figure="market">
          {p.priceUsd == null ? '—' : price(p.priceUsd)}
        </WText>
      ),
    },
    {
      key: 'chg',
      label: '24h',
      width: 76,
      align: 'right',
      sort: (a, b) => (a.change24hPct ?? -Infinity) - (b.change24hPct ?? -Infinity),
      render: (p) => (
        <WText role="num" figure="market" color={deltaColor(p.change24hPct)}>
          {p.change24hPct == null ? '—' : percent(p.change24hPct)}
        </WText>
      ),
    },
    {
      key: 'vol',
      label: 'Volume',
      width: 86,
      align: 'right',
      sort: (a, b) => (a.volume24hUsd ?? 0) - (b.volume24hUsd ?? 0),
      render: (p) => (
        <WText role="num" figure="market" color={colors.ink70}>
          {p.volume24hUsd == null ? '—' : compactMoney(p.volume24hUsd)}
        </WText>
      ),
    },
    {
      key: 'liq',
      label: 'Liquidity',
      width: 86,
      align: 'right',
      sort: (a, b) => (a.liquidityUsd ?? 0) - (b.liquidityUsd ?? 0),
      render: (p) => (
        <WText role="num" figure="market" color={colors.ink70}>
          {p.liquidityUsd == null ? '—' : compactMoney(p.liquidityUsd)}
        </WText>
      ),
    },
  ];
  return (
    <Panel
      flush
      title="Hot memes"
      right={
        <Btn
          size="sm"
          variant="ghost"
          label="All memes"
          onPress={() => router.push({ pathname: '/trade', params: { kind: 'memes' } } as Href)}
        />
      }
    >
      {hot.error ? (
        <WError error={hot.error} onRetry={hot.reload} label="Memes" />
      ) : hot.loading ? (
        <SkeletonRows count={10} />
      ) : (
        <Table
          scroll={false}
          columns={columns}
          rows={pools}
          rowKey={(p) => p.pool}
          rowLabel={(p) => `${p.symbol}, open in the terminal`}
          onRowPress={(p) => router.push(tradeHref({ kind: 'memes', market: p.mint, venue: 'jupiter' }))}
          empty={<WEmpty compact icon="sparkle" title="Nothing trending right now" body="The list fills from GeckoTerminal’s trending pools." />}
        />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ crews and callers */

function CrewsToJoin({ onAll }: { onAll: () => void }) {
  const router = useRouter();
  const crews = useCachedAsync('crews:discover:', () => crewApi.list('discover'), []);
  const list = (crews.data?.crews ?? []).slice(0, 5);
  return (
    <Panel flush title="Crews to join" right={<Btn size="sm" variant="ghost" label="All crews" onPress={onAll} />}>
      {crews.error ? (
        <WError error={crews.error} onRetry={crews.reload} label="Crews" />
      ) : crews.loading ? (
        <SkeletonRows count={4} height={44} />
      ) : list.length ? (
        list.map((c: CrewSummary) => (
          <Hoverable
            key={c.id}
            accessibilityRole="link"
            accessibilityLabel={`Open ${c.name}`}
            onPress={() => router.push(`/crew/${c.id}` as Href)}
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
            <CrewAvatar name={c.name} size={30} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <WText role="bodyStrong" numberOfLines={1}>
                {c.name}
              </WText>
              <WText role="micro" color={colors.ink45} numberOfLines={1}>
                {`${c.memberCount} member${c.memberCount === 1 ? '' : 's'} · ${c.callCount} call${c.callCount === 1 ? '' : 's'}`}
              </WText>
            </View>
            <WText role="smallStrong" color={c.myRole ? colors.ink45 : colors.accent}>
              {c.myRole ? 'Joined' : 'View'}
            </WText>
          </Hoverable>
        ))
      ) : (
        <WEmpty
          compact
          icon="users"
          title="No public crews yet"
          body="Start one and post your first call."
          action={{ label: 'Create a crew', onPress: () => router.push('/crew/new') }}
        />
      )}
    </Panel>
  );
}

function TopCallers({ onAll }: { onAll: () => void }) {
  const router = useRouter();
  const board = useCachedAsync('crews:leaderboard', () => crewApi.leaderboard(), []);
  const leaders = (board.data?.leaders ?? []).slice(0, 5);
  return (
    <Panel flush title="Top callers" right={<Btn size="sm" variant="ghost" label="Leaderboard" onPress={onAll} />}>
      {board.error ? (
        <WError error={board.error} onRetry={board.reload} label="Leaderboard" />
      ) : board.loading ? (
        <SkeletonRows count={4} height={40} />
      ) : leaders.length ? (
        leaders.map((l: Leader) => (
          <Hoverable
            key={l.userId}
            accessibilityRole="link"
            accessibilityLabel={`Open ${l.walletShort}'s profile`}
            onPress={() => router.push(`/u/${l.wallet}` as Href)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x3,
              height: 44,
              paddingHorizontal: wspace.x4,
              borderBottomWidth: 1,
              borderBottomColor: colors.hairline,
            }}
          >
            <WText role="smallStrong" color={l.rank === 1 ? colors.rankFirst : colors.ink45} style={{ width: 18 }}>
              {l.rank}
            </WText>
            <WText role="bodyStrong" figure="market" style={{ flex: 1 }}>
              {l.walletShort}
            </WText>
            <WText role="small" color={colors.ink55}>{`${l.calls} call${l.calls === 1 ? '' : 's'}`}</WText>
            <WText role="smallStrong" color={colors.ink70} style={{ width: 84, textAlign: 'right' }}>
              {`${l.copies} cop${l.copies === 1 ? 'y' : 'ies'}`}
            </WText>
          </Hoverable>
        ))
      ) : (
        <WEmpty compact icon="target" title="No calls in public crews yet" body="The first caller tops the board." />
      )}
    </Panel>
  );
}
