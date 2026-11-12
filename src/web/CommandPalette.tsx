/**
 * Cmd/Ctrl+K: one box that finds any market or page (2026-11-13).
 *
 * Stocks, perps and the memes people are trading come from the same cached lists the terminal reads, so the palette
 * opens filled once Trade has been seen. Up and down move, Enter opens, Escape closes. Prices are shown as the lists
 * report them; a list that failed says so in its group rather than disappearing.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { Icon, type IconName } from '@/design/Icon';
import { alpha, colors, percent, price, typeScale } from '@/ui';
import { Hoverable, Kbd, WText, deltaColor } from './kit';
import { tradeHref, perpBase } from './routes';
import { useWebUi } from './state';
import { wcolor, wradius, wspace } from './theme';
import { WEB_NAV } from './WebShell';

type Item = {
  id: string;
  group: string;
  title: string;
  sub?: string;
  right?: string;
  delta?: number | null;
  icon: IconName;
  href: Href;
};

const MAJORS = ['SOL', 'BTC', 'ETH', 'HYPE', 'JUP', 'BONK', 'WIF', 'XRP', 'DOGE', 'SUI'];

function score(text: string, q: string): number {
  const t = text.toLowerCase();
  if (!q) return 1;
  if (t.startsWith(q)) return 3;
  if (t.split(/\s+/).some((w) => w.startsWith(q))) return 2;
  return t.includes(q) ? 1 : 0;
}

export function CommandPalette() {
  const open = useWebUi((s) => s.palette);
  return open ? <PaletteBody /> : null;
}

function PaletteBody() {
  const router = useRouter();
  const close = () => useWebUi.getState().setPalette(false);
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<TextInput>(null);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const perps = useCachedAsync('perps:palette', () => shellApi.allPerps(), []);
  const memeFeed = useCachedAsync('memes:palette', () => memes.feed('trending'), []);
  const query = q.trim().toLowerCase();

  // Built from a query, so Enter can rank against exactly what is in the field even before the list re-renders.
  const build = useCallback(
    (query: string) => {
      const out: Item[] = [];
      const pages: Item[] = [
        ...WEB_NAV.map((n) => ({
          id: `page:${n.href}`,
          group: 'Pages',
          title: n.label,
          sub: n.hint,
          icon: n.icon,
          href: n.href as Href,
        })),
        {
          id: 'page:/deposit',
          group: 'Pages',
          title: 'Deposit',
          sub: 'Add funds to this wallet',
          icon: 'plus' as IconName,
          href: '/deposit' as Href,
        },
        {
          id: 'page:/send',
          group: 'Pages',
          title: 'Send',
          sub: 'Withdraw to another address',
          icon: 'send' as IconName,
          href: '/send' as Href,
        },
      ];
      out.push(
        ...pages.filter((p) => score(`${p.title} ${p.sub}`, query) > 0).slice(0, query ? 4 : 8),
      );
      const stockRows = (stocks.data?.rows ?? [])
        .map((r) => ({
          r,
          s:
            Math.max(score(r.symbol, query) + 1, score(r.name, query)) *
            (score(`${r.symbol} ${r.name}`, query) > 0 ? 1 : 0),
        }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, query ? 6 : 4);
      for (const { r } of stockRows)
        out.push({
          id: `stocks:${r.symbol}`,
          group: 'Stocks',
          title: r.symbol,
          sub: r.name.replace(/\s*xStock$/i, ''),
          right: r.price == null ? undefined : price(r.price),
          delta: r.change24hPct,
          icon: 'markets',
          href: tradeHref({ kind: 'stocks', market: r.symbol, venue: 'jupiter' }),
        });
      const perpRows = (perps.data?.rows ?? [])
        .filter(({ row }) => score(`${row.market} ${row.name ?? ''}`, query) > 0)
        .sort((a, b) => {
          const rank = (m: string) => MAJORS.indexOf(perpBase(m)) + 1 || 99;
          return query
            ? score(b.row.market, query) - score(a.row.market, query) ||
                rank(a.row.market) - rank(b.row.market)
            : rank(a.row.market) - rank(b.row.market);
        })
        .slice(0, query ? 6 : 4);
      for (const { row, venues } of perpRows)
        out.push({
          id: `perps:${row.market}`,
          group: 'Perps',
          title: row.market,
          sub: `${row.name ?? 'Perpetual'} · up to ${row.maxLeverage}×`,
          right: row.markPrice == null ? undefined : price(row.markPrice),
          icon: 'candles',
          href: tradeHref({ kind: 'perps', market: row.market, venue: venues[0] ?? 'phoenix' }),
        });
      const memeRows = (memeFeed.data?.pools ?? [])
        .filter((p) => score(`${p.symbol} ${p.name} ${p.mint}`, query) > 0)
        .slice(0, query ? 5 : 3);
      for (const p of memeRows)
        out.push({
          id: `memes:${p.mint}`,
          group: 'Memes',
          title: p.symbol,
          sub: p.name,
          right: p.priceUsd == null ? undefined : price(p.priceUsd),
          delta: p.change24hPct ?? null,
          icon: 'sparkle',
          href: tradeHref({ kind: 'memes', market: p.mint, venue: 'jupiter' }),
        });
      return out;
    },
    [stocks.data, perps.data, memeFeed.data],
  );
  const items = useMemo(() => build(query), [build, query]);

  const at = Math.min(cursor, Math.max(0, items.length - 1));
  const choose = (it?: Item) => {
    if (!it) return;
    close();
    router.push(it.href);
  };

  useEffect(() => {
    setTimeout(() => input.current?.focus(), 0);
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => Math.min(c + 1, items.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => Math.max(c - 1, 0));
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLInputElement)) {
        // In the search field, Enter is the field's own submit (above), so it is not handled twice.
        e.preventDefault();
        choose(items[at]);
      }
    };
    // Capture phase: the search field swallows Escape and the arrows on their way up.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, at]);

  const failed = [
    stocks.error && 'Stocks',
    perps.error && 'Perps',
    memeFeed.error && 'Memes',
  ].filter(Boolean) as string[];
  const loading = stocks.loading || perps.loading || memeFeed.loading;
  let lastGroup = '';
  return (
    <View
      style={
        {
          position: 'absolute',
          inset: 0,
          zIndex: 100,
          alignItems: 'center',
          paddingTop: 96,
        } as never
      }
    >
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel="Close search"
        onPress={close}
        hoverStyle={null}
        style={{ position: 'absolute', inset: 0, backgroundColor: wcolor.scrim } as never}
      />
      <View
        accessibilityRole="search"
        accessibilityViewIsModal
        style={
          {
            width: 620,
            maxHeight: 520,
            borderRadius: 14,
            backgroundColor: colors.surfaceAlt,
            borderWidth: 1,
            borderColor: wcolor.borderStrong,
            overflow: 'hidden',
            boxShadow: `0px 24px 64px ${alpha(colors.bg, 0.7)}`,
          } as never
        }
      >
        <View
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
          <Icon name="search" size={17} color={colors.ink45} />
          <TextInput
            ref={input}
            autoFocus
            accessibilityLabel="Search markets and pages"
            placeholder="Search stocks, perps, memes or a page"
            placeholderTextColor={colors.ink38}
            value={q}
            onChangeText={(t) => {
              setQ(t);
              setCursor(0);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={(e) => choose(build(e.nativeEvent.text.trim().toLowerCase())[at])}
            blurOnSubmit={false}
            style={[typeScale.body, { flex: 1, color: colors.ink, fontSize: 15, height: 50 }]}
          />
          <Kbd>Esc</Kbd>
        </View>
        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ padding: wspace.x2 }}
          keyboardShouldPersistTaps="handled"
        >
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            const on = i === at;
            return (
              <View key={it.id}>
                {head ? (
                  <WText
                    role="label"
                    color={colors.ink38}
                    style={{
                      paddingHorizontal: wspace.x2 + 2,
                      paddingTop: wspace.x3,
                      paddingBottom: wspace.x1 + 2,
                    }}
                  >
                    {head}
                  </WText>
                ) : null}
                <Hoverable
                  accessibilityRole="button"
                  accessibilityLabel={`${it.group}: ${it.title}${it.sub ? `, ${it.sub}` : ''}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => choose(it)}
                  onHoverIn={() => setCursor(i)}
                  hoverStyle={null}
                  style={{
                    height: 42,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: wspace.x3,
                    paddingHorizontal: wspace.x2 + 2,
                    borderRadius: wradius.control,
                    backgroundColor: on ? wcolor.selected : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 7,
                      backgroundColor: colors.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name={it.icon} size={14} color={on ? colors.ink : colors.ink55} />
                  </View>
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      flexDirection: 'row',
                      alignItems: 'baseline',
                      gap: wspace.x2,
                    }}
                  >
                    <WText role="bodyStrong" numberOfLines={1}>
                      {it.title}
                    </WText>
                    {it.sub ? (
                      <WText
                        role="small"
                        color={colors.ink45}
                        numberOfLines={1}
                        style={{ flexShrink: 1 }}
                      >
                        {it.sub}
                      </WText>
                    ) : null}
                  </View>
                  {it.right ? (
                    <WText role="num" figure="market" color={colors.ink70}>
                      {it.right}
                    </WText>
                  ) : null}
                  {it.delta != null ? (
                    <WText
                      role="num"
                      figure="market"
                      color={deltaColor(it.delta)}
                      style={{ width: 64, textAlign: 'right' }}
                    >
                      {percent(it.delta)}
                    </WText>
                  ) : null}
                  {on ? <Kbd>Enter</Kbd> : null}
                </Hoverable>
              </View>
            );
          })}
          {!items.length && !loading ? (
            <View style={{ padding: wspace.x6, alignItems: 'center', gap: wspace.x1 }}>
              <WText role="bodyStrong">Nothing matches &quot;{q.trim()}&quot;</WText>
              <WText role="small" color={colors.ink45}>
                Try a ticker like NVDAx or SOL, or paste a memecoin mint in Trade.
              </WText>
            </View>
          ) : null}
          {loading ? (
            <WText role="small" color={colors.ink40} style={{ padding: wspace.x3 }}>
              Loading markets…
            </WText>
          ) : null}
          {failed.length ? (
            <WText role="small" color={colors.warn} style={{ padding: wspace.x3 }}>
              {`${failed.join(', ')} could not be read right now; other results still show.`}
            </WText>
          ) : null}
        </ScrollView>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x4,
            height: 36,
            paddingHorizontal: wspace.x4,
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
          }}
        >
          <Hint keys="Up Down" label="Move" />
          <Hint keys="Enter" label="Open" />
          <Hint keys="Esc" label="Close" />
        </View>
      </View>
    </View>
  );
}

function Hint({ keys, label }: { keys: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x1 + 2 }}>
      {keys.split(' ').map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
      <WText role="micro" color={colors.ink45}>
        {label}
      </WText>
    </View>
  );
}
