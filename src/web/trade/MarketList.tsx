/**
 * The terminal's left column: every market in three tabs (Stocks, Perps, Memes) with a search box, sortable columns,
 * and the keyboard: Up and Down move through the list, Enter opens the market. Rows come from the same cached lists the
 * phone's Trade tab reads, so switching between the two never shows different prices for the same market.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { useCachedAsync } from '@/data/cache';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { system } from '@/data/system';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { memes } from '@/memes/api';
import { shellApi, type PerpMarket } from '@/shell/api';
import { venueName } from '@/trade/model';
import { AssetMark, colors, compactMoney, percent, price, typeScale } from '@/ui';
import { Hoverable, SkeletonRows, TabStrip, WEmpty, WError, WText, deltaColor } from '../kit';
import { perpBase, type MarketRef } from '../routes';
import { wcolor, wradius, wspace } from '../theme';

export type ListKind = 'stocks' | 'perps' | 'memes';
type Row = MarketRef & {
  name: string;
  sub: string;
  price: number | null;
  change: number | null;
  volume: number | null;
  /** Perps: the venue's leverage cap, shown where a stock's 24h change would be. */
  lev?: number;
  logo?: { uri: string | null; pending: boolean };
  image?: string | null;
};
type SortKey = 'name' | 'price' | 'change' | 'volume' | 'lev';

/** The markets people come for first; the rest follow by how many venues list them. */
const MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE', 'JUP', 'BONK', 'WIF', 'XRP', 'DOGE', 'SUI'];
const isMint = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());

export function MarketList({
  kind,
  onKind,
  selected,
  onSelect,
}: {
  kind: ListKind;
  onKind: (k: ListKind) => void;
  selected?: string;
  onSelect: (m: MarketRef & { name: string }) => void;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [cursor, setCursor] = useState(-1);
  const box = useRef<View>(null);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const memeFeed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  const state = kind === 'stocks' ? stocks : kind === 'perps' ? perps : memeFeed;

  const base: Row[] = useMemo(() => {
    if (kind === 'stocks')
      return (stocks.data?.rows ?? []).map((r) => ({
        kind: 'stocks',
        market: r.symbol,
        venue: 'jupiter',
        name: r.symbol,
        sub: r.name.replace(/\s*xStock$/i, ''),
        price: r.price,
        change: r.change24hPct,
        volume: r.liquidityUsd,
      }));
    if (kind === 'perps')
      return (perps.data?.rows ?? [])
        .slice()
        .sort(
          (a, b) =>
            (MAJORS.indexOf(perpBase(a.row.market)) + 1 || 99) -
              (MAJORS.indexOf(perpBase(b.row.market)) + 1 || 99) ||
            b.venues.length - a.venues.length,
        )
        .map(({ row, venues }: { row: PerpMarket; venues: string[] }) => ({
          kind: 'perps',
          market: row.market,
          venue: venues[0] ?? 'phoenix',
          name: row.market,
          sub: venues.length > 1 ? `${venues.length} venues` : venueName(venues[0] ?? ''),
          price: row.markPrice,
          change: null,
          volume: null,
          lev: row.maxLeverage,
        }));
    return (memeFeed.data?.pools ?? []).map((p) => ({
      kind: 'memes',
      market: p.mint,
      venue: 'jupiter',
      name: p.symbol,
      sub: `MC ${compactMoney(p.marketCapUsd)}`,
      price: p.priceUsd,
      change: p.change24hPct ?? null,
      volume: p.volume24hUsd ?? null,
      image: p.imageUrl ?? null,
    }));
  }, [kind, stocks.data, perps.data, memeFeed.data]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hit = base.filter(
      (r) => !t || `${r.name} ${r.sub} ${r.market}`.toLowerCase().includes(t),
    );
    if (!sort) return hit;
    const val = (r: Row) => (sort.key === 'name' ? r.name : (r[sort.key] ?? null));
    return hit.slice().sort((a, b) => {
      const va = val(a),
        vb = val(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (
        (typeof va === 'string'
          ? va.localeCompare(vb as string)
          : (va as number) - (vb as number)) * sort.dir
      );
    });
  }, [base, q, sort]);

  const logos = useLogos(
    kind === 'memes'
      ? []
      : rows.slice(0, 80).map((r) => (kind === 'perps' ? perpBase(r.market) : r.market)),
  );
  const at = Math.min(cursor, rows.length - 1);

  // Up, Down and Enter while focus is anywhere in the list (the search box or a row).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const onKey = (e: KeyboardEvent) => {
      const list = rows;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => Math.min(list.length - 1, c + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => Math.max(0, c - 1));
      } else if (e.key === 'Enter' && at >= 0 && list[at]) {
        e.preventDefault();
        onSelect(list[at]!);
      }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [onSelect, rows, at]);

  const head = (key: SortKey, label: string, align: 'left' | 'right', width?: number) => {
    const on = sort?.key === key;
    return (
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={`Sort by ${label}`}
        onPress={() => setSort(on ? (sort!.dir === -1 ? { key, dir: 1 } : null) : { key, dir: -1 })}
        hoverStyle={{ opacity: 1 }}
        style={{
          ...(width ? { width } : { flex: 1 }),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
          gap: 3,
          height: 26,
        }}
      >
        <WText role="label" color={on ? colors.ink70 : colors.ink40}>
          {label}
        </WText>
        {on ? (
          <View style={{ transform: [{ rotate: sort!.dir === -1 ? '90deg' : '-90deg' }] }}>
            <Icon name="chevron" size={9} color={colors.ink70} strokeWidth={2.4} />
          </View>
        ) : null}
      </Hoverable>
    );
  };

  return (
    <View ref={box} style={{ flex: 1, minHeight: 0 }}>
      <View
        style={{
          padding: wspace.x3,
          gap: wspace.x2 + 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <TabStrip
          label="Market type"
          tabs={[
            { value: 'stocks', label: 'Stocks' },
            { value: 'perps', label: 'Perps' },
            { value: 'memes', label: 'Memes' },
          ]}
          value={kind}
          onChange={(k) => {
            setSort(null);
            setQ('');
            setCursor(-1);
            onKind(k);
          }}
          style={{ alignSelf: 'stretch', justifyContent: 'space-between' }}
        />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 32,
            paddingHorizontal: wspace.x2 + 2,
            borderRadius: wradius.control,
            backgroundColor: colors.inputBg,
            borderWidth: 1,
            borderColor: colors.inputBorder,
          }}
        >
          <Icon name="search" size={14} color={colors.ink40} />
          <TextInput
            accessibilityLabel={`Search ${kind}`}
            placeholder={
              kind === 'memes'
                ? 'Search or paste a mint'
                : kind === 'perps'
                  ? 'Search perps'
                  : 'Search stocks'
            }
            placeholderTextColor={colors.ink38}
            value={q}
            onChangeText={(t) => {
              setQ(t);
              setCursor(-1);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            style={[typeScale.body, { flex: 1, color: colors.ink, fontSize: 13, height: 30 }]}
          />
          {q ? (
            <Hoverable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQ('')}
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={11} color={colors.ink45} />
            </Hoverable>
          ) : null}
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x2,
          paddingHorizontal: wspace.x3,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        {head('name', 'Market', 'left')}
        {head('price', 'Price', 'right', 82)}
        {kind === 'perps' ? head('lev', 'Max', 'right', 58) : head('change', '24h', 'right', 58)}
      </View>
      <ScrollView style={{ flex: 1 }}>
        {kind === 'memes' && isMint(q) ? (
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Open this mint"
            onPress={() =>
              onSelect({
                kind: 'memes',
                market: q.trim(),
                venue: 'jupiter',
                name: `${q.trim().slice(0, 4)}…`,
              })
            }
            style={{
              height: 44,
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x2,
              paddingHorizontal: wspace.x3,
              borderBottomWidth: 1,
              borderBottomColor: colors.hairline,
            }}
          >
            <Icon name="plus" size={14} color={colors.ink55} />
            <WText role="bodyStrong" style={{ flex: 1 }}>
              Open this mint
            </WText>
            <WText
              role="small"
              color={colors.ink45}
              figure="market"
            >{`${q.trim().slice(0, 4)}…${q.trim().slice(-4)}`}</WText>
          </Hoverable>
        ) : null}
        {state.error && !rows.length ? (
          <WError
            error={state.error}
            onRetry={state.reload}
            label={kind === 'memes' ? 'Memes' : kind === 'perps' ? 'Perps' : 'Stocks'}
          />
        ) : state.loading ? (
          <SkeletonRows count={12} height={44} />
        ) : rows.length ? (
          rows.map((r, i) => {
            const on = r.market === selected;
            const focus = i === at;
            const mark =
              kind === 'perps'
                ? perpLogoProps(logos, perpBase(r.market))
                : kind === 'stocks'
                  ? logoProps(logos, r.market)
                  : { uri: r.image ?? null, pending: false };
            return (
              <Hoverable
                key={`${r.kind}:${r.market}`}
                testID="web-market-row"
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${r.price == null ? 'no price' : price(r.price)}`}
                accessibilityState={{ selected: on }}
                onPress={() => onSelect(r)}
                hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                style={{
                  height: 44,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2,
                  paddingHorizontal: wspace.x3,
                  backgroundColor: on ? wcolor.selected : focus ? wcolor.hover : 'transparent',
                  borderLeftWidth: 2,
                  borderLeftColor: on ? colors.brandLavender : focus ? colors.ink38 : 'transparent',
                }}
              >
                <AssetMark
                  gradient={assetGradient(kind === 'perps' ? perpBase(r.market) : r.name)}
                  {...mark}
                  size={24}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <WText role="bodyStrong" numberOfLines={1}>
                    {r.name}
                  </WText>
                  <WText role="micro" color={colors.ink45} numberOfLines={1}>
                    {r.sub}
                  </WText>
                </View>
                <WText
                  role="num"
                  figure="market"
                  align="right"
                  style={{ width: 82 }}
                  numberOfLines={1}
                >
                  {r.price == null ? '—' : price(r.price)}
                </WText>
                <WText
                  role="num"
                  figure="market"
                  align="right"
                  color={kind === 'perps' ? colors.ink55 : deltaColor(r.change)}
                  style={{ width: 58 }}
                  numberOfLines={1}
                >
                  {kind === 'perps' ? (r.lev ? `${r.lev}×` : '—') : r.change == null ? '—' : percent(r.change)}
                </WText>
              </Hoverable>
            );
          })
        ) : (
          <WEmpty
            compact
            icon="search"
            title={q ? `No ${kind} match "${q.trim()}"` : `No ${kind} listed right now`}
            body={q ? 'Check the ticker, or clear the search.' : undefined}
            action={q ? { label: 'Clear search', onPress: () => setQ('') } : undefined}
          />
        )}
      </ScrollView>
      {kind === 'perps' ? (
        <WText
          role="micro"
          color={colors.ink38}
          style={{ padding: wspace.x3, borderTopWidth: 1, borderTopColor: colors.hairline }}
        >
          Perp venues publish no 24h change. The ticket compares every venue at your size.
        </WText>
      ) : null}
    </View>
  );
}
