/**
 * The asset page's parts (LAYOUT-BLUEPRINT §3–5): Jupiter's compact top, Robinhood's full-bleed chart and docked
 * button, and pump.fun's position card, for a stock, a perp and a meme.
 *
 * Every figure is a real read: the price and 24h move from the venue, the share price beside the token's, the person's
 * holding and its cost from their own fills (`basis.ts`), their perp position from the venue, and their crews' calls on
 * this market. Where the blueprint wants a figure XORR does not have (a perp's 24h change, a meme's windowed buy and sell
 * counts, a venue's funding history), the slot is left out rather than filled.
 */
import React, { useMemo } from 'react';
import { Image, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { repos } from '@/data';
import { useCachedAsync } from '@/data/cache';
import { me } from '@/data/me';
import { useAsync } from '@/data/useAsync';
import { api } from '@/data/api';
import { actionSentence, type CorporateActionNotice } from '@/markets/corporateAction';
import { Icon, type IconName } from '@/design/Icon';
import { CallRow, useMarketCalls } from '@/crew/CallRow';
import { tinyPrice as tinyPriceOf } from '@/format';
import { basisFromFills, unrealised } from '@/portfolio/basis';
import { shellApi } from '@/shell/api';
import { useStore } from '@/state/store';
import { useNow } from '@/state/useNow';
import {
  ChangePill,
  PanelRow,
  PanelIcon,
  Panel,
  EmptyLine,
  ListRow,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  Press,
  Price,
  Text,
  colors,
  divider,
  money,
  percent,
  pnlTone,
  price,
  quantity,
  radius,
  size,
  space,
  toast,
} from '@/ui';
import type { TimedFill } from '@/ui/charts/marks';
import { venueName, type Kind } from './model';

/** G2c: a round icon button in the asset header, 36 on `control`. */
export function HeaderIcon({
  name,
  label,
  onPress,
  active = false,
  disabled,
  testID,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitHeight={size.hit}
      hitWidth={size.hit}
      style={{
        width: size.headerButton,
        height: size.headerButton,
        borderRadius: radius.full,
        backgroundColor: colors.control,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={name} size={17} color={active ? colors.rankFirst : colors.ink} />
    </Press>
  );
}

/** G2c's middle: the logo, then the symbol over the name. */
export function AssetIdentity({ mark, symbol, name }: { mark: React.ReactNode; symbol: string; name: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, flex: 1, minWidth: 0 }}>
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {symbol}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {name}
        </Text>
      </View>
    </View>
  );
}

/** Share a market as its name and figures, the words a person would type. */
export function shareMarket(text: string) {
  void Share.share({ message: text }).catch(() => undefined);
}

/** A detail header's move: "+$2.10 (+1.4%) today", plain coloured text (G5: pills are for lists). */
export function DayMove({ price: p, pct }: { price: number | null; pct: number | null | undefined }) {
  if (pct == null) return null;
  const abs = p != null && pct > -100 ? p - p / (1 + pct / 100) : null;
  return (
    <Price variant="pill" tone={pnlTone(pct, 1)} figure="market">
      {`${abs != null ? `${money(abs, { signed: true })} (${percent(pct)})` : percent(pct)} today`}
    </Price>
  );
}

/** A flat stat grid (§3 Overview): two to a row, 64 each, separated by dividers, label over value. */
export function StatGrid({ cells }: { cells: readonly (readonly [string, string])[] }) {
  const rows: (readonly [string, string])[][] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
  return (
    <View>
      {rows.map((r, i) => (
        <View key={i} style={[{ flexDirection: 'row' }, divider]}>
          {r.map(([label, value], j) => (
            <View
              key={label}
              style={{
                flex: 1,
                minHeight: size.listRow,
                justifyContent: 'center',
                gap: space.s2,
                paddingLeft: j ? space.s16 : 0,
                borderLeftWidth: j ? 1 : 0,
                borderLeftColor: colors.hairline,
              }}
            >
              <Text variant="label">{label}</Text>
              <Text variant="rowValue" numberOfLines={1} figure="market">
                {value}
              </Text>
            </View>
          ))}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** The person's own fills in one market, as chart marks: where and at what price each landed. */
export function useOwnFills(kind: Kind, market: string): readonly TimedFill[] {
  const signedIn = !!useStore((s) => s.wallet?.address);
  const fills = useCachedAsync('me:fills', () => (signedIn ? me.fills() : Promise.resolve({ fills: [] })), [signedIn]);
  return useMemo(
    () =>
      (fills.data?.fills ?? [])
        .filter((f) => f.kind === kind && f.market === market && f.price != null && f.priceUnit === 'USD')
        .map((f) => ({
          at: Date.parse(f.landedAt),
          side: /sell|short/i.test(f.side) ? ('sell' as const) : ('buy' as const),
          price: f.price!,
          venue: f.venue,
          id: f.signature,
        })),
    [fills.data, kind, market],
  );
}

export type Holding = { units: number; usd: number; pnl: number | null; avg: number | null };

/** What the person holds of one token, with its unrealised P&L and average cost from their own fills. */
export function useHolding(kind: 'stocks' | 'memes', symbol: string, market: string): Holding | null {
  const address = useStore((s) => s.wallet?.address);
  const balance = useAsync(() => (address ? repos.portfolio.balance() : Promise.resolve(null)), [address]);
  const fills = useCachedAsync('me:fills', () => (address ? me.fills() : Promise.resolve({ fills: [] })), [!!address]);
  const held = balance.data?.holdings.find((h) => h.symbol === symbol && h.units > 0);
  if (!held) return null;
  const basis = basisFromFills(fills.data?.fills ?? []).find((b) => b.kind === kind && b.market === market);
  const pnl = unrealised(basis, held.units, Number.isFinite(held.usd) ? held.usd : null);
  const avg = basis && basis.unit === 'USD' && basis.units > 0 ? basis.cost / basis.units : null;
  return { units: held.units, usd: held.usd, pnl, avg };
}

/** §3 block 5, pump.fun's open position card as a row: the value on the left, the P&L pill and the average right. */
export function PositionRow({ holding, symbol }: { holding: Holding; symbol: string }) {
  return (
    <View testID="asset-position" style={[{ minHeight: size.listRow, flexDirection: 'row', alignItems: 'center' }, divider]}>
      <View style={{ flex: 1, gap: space.s2 }}>
        <Text variant="label">Your position</Text>
        <Price variant="rowValue">{money(holding.usd)}</Price>
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.s4 }}>
        {holding.pnl != null ? (
          <ChangePill label={money(holding.pnl, { signed: true })} tone={pnlTone(holding.pnl)} style={{ alignSelf: 'flex-end' }} />
        ) : null}
        <Text variant="meta" figure="units">
          {holding.avg != null
            ? `${quantity(holding.units, 4)} ${symbol} · avg ${price(holding.avg)}`
            : `${quantity(holding.units, 4)} ${symbol}`}
        </Text>
      </View>
    </View>
  );
}

/** §4 block 5: the person's open perp on this market at this venue, as the venue reports it. */
export function usePerpPosition(venue: string, market: string) {
  const owner = useStore((s) => s.wallet?.address);
  const read = useAsync(
    () => (owner ? shellApi.perpPositions(venue, owner) : Promise.resolve({ positions: [] })),
    [owner, venue],
  );
  return read.data?.positions.find((p) => p.market === market) ?? null;
}

export function PerpPositionRow({ side, pnl, venue }: { side: string; pnl: number | null; venue: string }) {
  return (
    <View testID="perp-position" style={[{ minHeight: 72, flexDirection: 'row', alignItems: 'center' }, divider]}>
      <View style={{ flex: 1, gap: space.s2 }}>
        <Text variant="label">Your position</Text>
        <Text variant="rowTitle">{`${side.charAt(0).toUpperCase()}${side.slice(1)} · ${venueName(venue)}`}</Text>
      </View>
      {pnl != null ? (
        <ChangePill label={money(pnl, { signed: true })} tone={pnlTone(pnl)} />
      ) : (
        <Text variant="meta">P&L not reported</Text>
      )}
    </View>
  );
}

/** The Calls tab: the person's crews' calls on this market, or one line pointing at a crew. */
export function CallsTab({ kind, market, onFindCrew }: { kind: Kind; market: string; onFindCrew: () => void }) {
  const { calls, price: now, loading, error, reload } = useMarketCalls(kind, market);
  if (error) return <NoticeRow text="Calls didn’t load" onAction={reload} style={{ marginTop: space.s8 }} />;
  if (loading) return <LoadingRows count={2} />;
  if (!calls.length)
    return (
      <EmptyLine
        title="No calls on this yet"
        line="Callers in your crews post calls here"
        action="Find a crew"
        onAction={onFindCrew}
      />
    );
  return (
    <View>
      {calls.map((c) => (
        <CallRow key={`${c.crew.id}:${c.id}`} call={c} now={c.call ? now(c.call) : null} />
      ))}
    </View>
  );
}

/** §4's Venues tab: every venue that lists this perp, its leverage and its mark, read when the tab opens. */
export function VenuesTab({ market, current }: { market: string; current: string }) {
  const list = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const venues = list.data?.rows.find((r) => r.row.market === market)?.venues ?? [current];
  const reads = useAsync(
    async () =>
      Promise.allSettled(venues.map((v) => shellApi.perps(v).then((r) => r.markets.find((m) => m.market === market) ?? null))),
    [venues.join(',')],
  );
  if (reads.loading) return <LoadingRows count={3} />;
  return (
    <View>
      {venues.map((v, i) => {
        const r = reads.data?.[i];
        const row = r?.status === 'fulfilled' ? r.value : null;
        return (
          <ListRow
            key={v}
            title={venueName(v)}
            badge={v === current ? <MiniBadge label="Shown" /> : null}
            meta={row ? `${row.maxLeverage}×` : r?.status === 'rejected' ? 'Didn’t answer' : 'Not listed'}
            value={row?.markPrice != null ? price(row.markPrice) : '—'}
          />
        );
      })}
      <Text variant="meta" style={{ paddingTop: space.s12 }}>
        The order sheet compares these at your size and routes to the best.
      </Text>
    </View>
  );
}

/** §5 block 2: the meme's identity, pump.fun's top. */
export function MemeIdentity({
  image,
  name,
  symbol,
  mint,
  badge,
  risky,
  priceUsd,
}: {
  image: string | null;
  name: string;
  symbol: string;
  mint: string;
  badge: string | null;
  risky: boolean;
  priceUsd: number | null;
}) {
  return (
    <View style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
      {image ? (
        <Image source={{ uri: image }} style={{ width: 56, height: 56, borderRadius: radius.tileSm, backgroundColor: colors.control }} />
      ) : (
        <View style={{ width: 56, height: 56, borderRadius: radius.tileSm, backgroundColor: colors.control }} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="section" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Text>
          {badge ? <MiniBadge label={badge} tone={risky ? 'warn' : 'neutral'} /> : null}
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Copy the mint address"
          hitHeight={size.hit}
          onPress={() => {
            void Clipboard.setStringAsync(mint).then(() => toast.success('Mint copied'));
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, alignSelf: 'flex-start' }}
        >
          <Text variant="meta">{`$${symbol} · ${mint.slice(0, 4)}…${mint.slice(-4)}`}</Text>
          <Icon name="copy" size={13} color={colors.ink55} />
        </Press>
      </View>
      {priceUsd != null ? (
        <Price variant="pill" figure="market">
          {tinyPriceOf(priceUsd)}
        </Price>
      ) : null}
    </View>
  );
}


/** §5 Audit: one 48pt row per safety read, a tick or a mark on the left and the reading on the right. */
export function AuditTab({
  safety,
  warning,
}: {
  safety: {
    mintAuthority: string | null;
    freezeAuthority: string | null;
    lpStatus: string;
    top10AccountPct: number | null;
    holders: number | null;
    rugcheck: { normalizedRisk: number | null } | null;
  } | null;
  warning?: string;
}) {
  if (!safety) return <NoticeRow text="Safety reads unavailable for this token" style={{ marginTop: space.s8 }} />;
  const checks: [string, string, boolean][] = [
    ['Mint authority', safety.mintAuthority ? 'Can mint more' : 'Revoked', !safety.mintAuthority],
    ['Freeze authority', safety.freezeAuthority ? 'Can freeze' : 'Revoked', !safety.freezeAuthority],
    ['LP status', safety.lpStatus, /burn|lock/i.test(safety.lpStatus)],
    [
      'Rugcheck risk',
      safety.rugcheck?.normalizedRisk == null ? 'Not reported' : `${Math.round(safety.rugcheck.normalizedRisk)} / 100`,
      safety.rugcheck?.normalizedRisk != null && safety.rugcheck.normalizedRisk < 50,
    ],
    [
      'Top 10 holders',
      safety.top10AccountPct == null ? 'Not reported' : `${safety.top10AccountPct.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`,
      safety.top10AccountPct != null && safety.top10AccountPct < 30,
    ],
  ];
  // Sanctum's profile card (2026-11-19): one grey card of readings, each behind a tick or a warning mark.
  return (
    <View style={{ gap: space.s8, marginTop: space.s8 }}>
      <Panel title="Safety" sub="Read from the chain and RugCheck" mark={<PanelIcon name="shield" />}>
        {checks.map(([label, value, ok]) => (
          <PanelRow key={label} label={label} value={value} status={ok ? 'ok' : 'warn'} />
        ))}
      </Panel>
      {warning ? (
        <Text variant="meta" color={colors.ink40} style={{ paddingHorizontal: space.s4 }}>
          {warning}
        </Text>
      ) : null}
    </View>
  );
}

/** "12,402 holders", from the safety read. XORR does not know who they are, so it draws no faces. */
export function holdersLine(holders: number | null | undefined): string | null {
  return holders == null ? null : `${holders.toLocaleString('en-US')} ${holders === 1 ? 'holder' : 'holders'}`;
}

/** §3 About: the share's on-chain corporate action (a split or dividend is a multiplier change the issuer queues). */
export function StockAbout({ symbol, company, sector }: { symbol: string; company: string; sector: string }) {
  const notice = useAsync(
    () => api.get<CorporateActionNotice>(`/market/corporate-action?symbol=${encodeURIComponent(symbol)}`),
    [symbol],
  );
  const now = useNow();
  const sentence = actionSentence(notice.data, now);
  return (
    <View>
      <StatGrid
        cells={[
          ['Company', company],
          ['Sector', sector],
          ['Multiplier', notice.data?.multiplier != null ? notice.data.multiplier.toLocaleString('en-US', { maximumFractionDigits: 6 }) : '\u2014'],
          ['Corporate action', notice.data?.status === 'scheduled' ? 'Scheduled' : notice.data?.status === 'none' ? 'None queued' : '\u2014'],
        ]}
      />
      {sentence ? (
        <Text variant="meta" style={{ paddingTop: space.s12 }}>
          {sentence.text}
        </Text>
      ) : null}
      {notice.error ? <NoticeRow text={'Corporate action didn\u2019t load'} onAction={notice.reload} style={{ marginTop: space.s8 }} /> : null}
    </View>
  );
}
