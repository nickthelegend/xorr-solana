/**
 * The position page (2026-11-19): one perp position or one booked trade opened up the way an exchange's position page
 * shows it, after Clashy's trade page in XORR's own look. Reached from a position on Markets, a row of Latest trades on
 * Portfolio and the trade history.
 *
 *   header    back, the market's logo, the market over its venue, and whose position it is when it is not yours;
 *   result    side and leverage, Open / Closed, the profit big in green or red, ROI and on what;
 *   chart     the real candles around the hold, with the Open and Close pins and the entry, live or exit and
 *             liquidation lines (`PositionChart`);
 *   details   entry, live or exit, size, margin, leverage, liquidation, opened, held for, fees and venue;
 *   dock      yours and open: Share and Close (the order sheet's own close); otherwise Copy trade, which opens the order
 *             sheet with the same side, leverage and margin, and Trade <base>.
 *
 * Every figure is the venue's or the fill's own (`model.ts`); one nothing reported says "Not reported".
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, Share, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { api } from '@/data/api';
import { me } from '@/data/me';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogo } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { useStore } from '@/state/store';
import { useNow } from '@/state/useNow';
import { shortAddress, signedMoney } from '@/format';
import {
  AssetMark,
  BackButton,
  Button,
  ErrorState,
  LoadingRows,
  NoticeRow,
  Panel,
  PanelRow,
  Placeholder,
  Screen,
  Text,
  colors,
  money,
  percent,
  price,
  quantity,
  radius,
  space,
} from '@/ui';
import { OrderSheet } from '@/trade/OrderSheet';
import { Hedge } from '@/trade/Hedge';
import { venueName, type Action, type Asset } from '@/trade/model';
import { PositionChart } from './PositionChart';
import {
  chartDays,
  fromFill,
  fromVenue,
  heldFor,
  holdWindow,
  roiOf,
  type OhlcRow,
  type PositionView,
  type RawVenuePosition,
} from './model';
import { VenueLogo, VenueName } from '@/ui/VenueLogo';

const WIN_ART = require('../../assets/art/scenes/win.png');
const LOSS_ART = require('../../assets/art/scenes/loss.png');
/** The mascot behind its shield as the candles fall: the stop that closes the trade for you. */
const STOP_ART = require('../../assets/art/scenes/stop-loss.png');

const LIVE_MS = 15_000;
const when = (ms: number) =>
  new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Params = { id: string; kind?: string; venue?: string; owner?: string; side?: string };

export function PositionPage() {
  const params = useLocalSearchParams<Params>();
  const myAddress = useStore((s) => s.wallet?.address);
  const fillMode = params.kind === 'fill';
  const venue = params.venue ?? '';
  const owner = params.owner ?? myAddress;
  const mine = !!myAddress && owner === myAddress;

  // A booked trade: the fill itself, then (for a perp) whether that market is still open in the person's book.
  const fill = useAsync(() => (fillMode ? me.fill(params.id) : Promise.resolve(null)), [fillMode, params.id]);
  const bookVenue = fillMode ? (fill.data?.kind === 'perps' ? fill.data.venue : '') : venue;
  const bookOwner = fillMode ? myAddress : owner;
  const book = useAsync(
    () =>
      bookVenue && bookOwner
        ? api.get<{ positions: RawVenuePosition[] }>(`/perps/${encodeURIComponent(bookVenue)}/positions?owner=${encodeURIComponent(bookOwner)}`)
        : Promise.resolve(null),
    [bookVenue, bookOwner],
  );
  useFreshOnReturn(book);
  // An open position's P&L moves: read the venue again every fifteen seconds while the page is open.
  useEffect(() => {
    const t = setInterval(() => book.reload(), LIVE_MS);
    return () => clearInterval(t);
  }, [book]);

  const market = fillMode ? fill.data?.market : params.id;
  const openRaw = book.data?.positions.find(
    (p) => p.market === market && (!params.side || p.side.toLowerCase() === params.side.toLowerCase()),
  );
  const view: PositionView | null = useMemo(() => {
    if (fillMode) {
      if (!fill.data) return null;
      const v = fromFill(fill.data);
      // A perp open whose market is still in the book: the venue's live figures, with the fill's own time and size.
      if (openRaw && fill.data.kind === 'perps' && v.status === 'filled') {
        const live = fromVenue(fill.data.venue, openRaw);
        return { ...live, openedAt: live.openedAt ?? v.openedAt, marginUsd: live.marginUsd ?? v.marginUsd, leverage: live.leverage ?? v.leverage, signature: v.signature };
      }
      return v;
    }
    return openRaw ? fromVenue(venue, openRaw) : null;
  }, [fillMode, fill.data, openRaw, venue]);

  const loading = fillMode ? fill.loading && !fill.data : book.loading && !book.data;
  const error = fillMode ? fill.error : book.error;
  const reload = fillMode ? fill.reload : book.reload;

  return (
    <Screen gutter="none">
      <Header view={view} market={market ?? (fillMode ? null : params.id)} venue={view?.venue ?? venue} owner={mine ? undefined : owner} />
      {loading ? (
        <View style={{ paddingHorizontal: space.gutter, marginTop: space.s16 }}>
          <LoadingRows count={4} />
        </View>
      ) : error && !view ? (
        <View style={{ paddingHorizontal: space.gutter, marginTop: space.s16 }}>
          <ErrorState error={error} onRetry={reload} />
        </View>
      ) : !view ? (
        <View style={{ paddingHorizontal: space.gutter, marginTop: space.s24, gap: space.s10 }}>
          <Text variant="section">No open position here</Text>
          <Text variant="body" color={colors.ink55}>
            {`${venueName(venue)} reports no open ${market ?? ''} position for ${mine ? 'your wallet' : shortAddress(owner ?? '')} right now. It may have closed.`}
          </Text>
        </View>
      ) : (
        <Body view={view} mine={mine} />
      )}
    </Screen>
  );
}

function Header({ view, market, venue, owner }: { view: PositionView | null; market: string | null; venue: string; owner?: string }) {
  const goBack = useGoBack();
  // A trade that has not loaded (or did not) names no market yet: the header says "Trade", not its signature.
  const base = view?.base ?? (market ? market.replace(/[-/].*$/, '').toUpperCase() : null);
  const logo = useLogo(base ?? undefined);
  const perp = view ? view.side !== null : true;
  return (
    <View style={{ paddingHorizontal: space.gutter, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
      <BackButton onPress={() => goBack()} />
      {base ? <AssetMark gradient={assetGradient(base)} {...logo} size={40} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="section" numberOfLines={1}>
          {!base ? 'Trade' : perp ? `${base}-PERP` : market}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s4 }}>
          {venue ? <VenueLogo venue={venue} size={14} round /> : null}
          <Text variant="meta" numberOfLines={1}>
            {venue ? venueName(venue) : ' '}
          </Text>
        </View>
      </View>
      {/* Whose position, in its own case: an address is case-sensitive, so not a badge that capitalises it. */}
      {owner ? (
        <View style={{ paddingHorizontal: space.s10, paddingVertical: space.s4, borderRadius: radius.full, backgroundColor: colors.control }}>
          <Text variant="pill" color={colors.ink55} figure="market">
            {shortAddress(owner)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Body({ view: v, mine }: { view: PositionView; mine: boolean }) {
  const router = useRouter();
  const [order, setOrder] = useState<{ asset: Asset; action: Action; amount?: string; leverage?: number }>();
  const open = v.status === 'open';
  const perp = v.side !== null;
  const roi = roiOf(v);
  const tone = v.pnlUsd == null ? colors.ink : v.pnlUsd >= 0 ? colors.up : colors.down;
  const sideCol = v.side === 'long' ? colors.up : v.side === 'short' ? colors.down : colors.ink;
  const sideBg = v.side === 'long' ? colors.upBg : v.side === 'short' ? colors.downBg : colors.control;
  const lev = v.leverage != null ? `${Math.round(v.leverage * 10) / 10}×` : v.cross ? 'cross' : null;
  const sideText = perp ? [v.side === 'long' ? 'Long' : 'Short', lev].filter(Boolean).join(' ') : v.status === 'closed' ? 'Sold' : 'Bought';
  const asset: Asset = {
    kind: perp ? 'perps' : 'stocks',
    market: v.market,
    name: v.market,
    venue: v.venue,
    ...(v.position ? { position: v.position } : {}),
    ...(v.traderPdaIndex != null ? { traderPdaIndex: v.traderPdaIndex } : {}),
    ...(v.subaccountIndex != null ? { subaccountIndex: v.subaccountIndex } : {}),
  };
  const now = useNow(30_000);
  const heading =
    v.source === 'fill' && v.pnlUsd == null
      ? v.status === 'closed'
        ? 'Closed at'
        : 'Filled'
      : open
        ? mine
          ? 'Profit if you close now'
          : 'Profit now'
        : 'Closed profit';

  const share = () =>
    void Share.share({
      message: `${sideText} ${v.base}${v.entry != null ? ` from ${price(v.entry)}` : ''}${v.pnlUsd != null ? `, ${signedMoney(v.pnlUsd)}${roi ? ` (${percent(roi.pct)})` : ''}` : ''} on ${venueName(v.venue)}. On XORR.`,
    });
  const copy = () =>
    setOrder({
      asset: { kind: 'perps', market: v.market, name: v.market, venue: v.venue },
      action: v.side === 'short' ? 'short' : 'long',
      ...(v.marginUsd != null ? { amount: String(Math.round(v.marginUsd * 100) / 100) } : {}),
      ...(v.leverage != null ? { leverage: v.leverage } : {}),
    });
  const tradeHref = {
    pathname: '/venue-market' as const,
    params: { kind: perp ? 'perps' : 'stocks', venue: perp ? v.venue : 'jupiter', market: v.market },
  };

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.gutter, paddingBottom: space.s30, gap: space.s12 }}>
        {/* The result: what it made or lost, and on what. */}
        <Panel padding={space.s16} style={{ backgroundColor: v.pnlUsd == null ? colors.surfaceAlt : v.pnlUsd >= 0 ? colors.upBg : colors.downBg }}>
          {/* The agent's reaction in the corner, as Clashy's trade page has its sticker (2026-11-19 ChatGPT scenes). */}
          {v.pnlUsd != null && v.pnlUsd !== 0 ? (
            <Image
              source={v.pnlUsd > 0 ? WIN_ART : LOSS_ART}
              style={{ position: 'absolute', right: space.s8, top: space.s8, width: 96, height: 96 }}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.s8 }}>
            <Tag text={sideText} color={sideCol} bg={sideBg} />
            <Tag text={open ? 'Open' : v.status === 'closed' ? 'Closed' : 'Filled'} color={colors.ink} bg={colors.control} dot={open ? colors.up : undefined} />
          </View>
          <Text variant="meta" style={{ marginTop: space.s14 }}>
            {heading}
          </Text>
          <Text variant="displayL" color={tone} numberOfLines={1} adjustsFontSizeToFit figure="own">
            {v.pnlUsd != null
              ? signedMoney(v.pnlUsd)
              : v.source === 'fill'
                ? v.sizeUsd != null
                  ? money(v.sizeUsd)
                  : v.exit != null
                    ? price(v.exit)
                    : v.entry != null
                      ? price(v.entry)
                      : '—'
                : '—'}
          </Text>
          <Text variant="meta" color={roi ? tone : colors.ink55} style={{ marginTop: space.s2 }}>
            {roi
              ? `${percent(roi.pct, 2)} ROI · on ${roi.basis === 'margin' ? 'margin' : 'size'}${open ? ' · live' : ''}`
              : v.source === 'fill'
                ? 'One transaction; the venue keeps the running profit'
                : 'The venue reports no profit for this position'}
          </Text>
        </Panel>

        <ChartPanel v={v} />

        {/* Every detail, as the venue or the fill reported it. */}
        <Panel>
          <PanelRow label="Entry price" value={v.entry != null ? price(v.entry) : 'Not reported'} tone={v.entry != null ? 'ink' : 'muted'} />
          {v.exit != null ? (
            <PanelRow label="Exit price" value={price(v.exit)} />
          ) : open ? (
            <PanelRow label="Live price" value={v.mark != null ? price(v.mark) : 'Not reported'} tone={v.mark != null ? 'ink' : 'muted'} />
          ) : null}
          <PanelRow
            label="Size"
            value={
              v.sizeUsd != null
                ? `${money(v.sizeUsd)}${v.units != null ? ` · ${quantity(v.units, v.units >= 100 ? 2 : 4)} ${v.base}` : ''}`
                : v.units != null
                  ? `${quantity(v.units)} ${v.base}`
                  : 'Not reported'
            }
            tone={v.sizeUsd != null || v.units != null ? 'ink' : 'muted'}
          />
          {perp ? (
            <PanelRow
              label="Margin"
              value={v.marginUsd != null ? money(v.marginUsd) : v.cross ? 'Cross · the whole account' : 'Not reported'}
              tone={v.marginUsd != null ? 'ink' : 'muted'}
            />
          ) : null}
          {perp ? (
            <PanelRow
              label="Leverage"
              value={v.leverage != null ? `${Math.round(v.leverage * 10) / 10}× ${v.side}` : v.cross ? 'Cross' : 'Not reported'}
              tone={v.leverage != null ? (v.side === 'long' ? 'up' : 'down') : 'muted'}
            />
          ) : null}
          {open && perp ? (
            <PanelRow label="Liquidation price" value={v.liq != null ? price(v.liq) : 'None reported'} tone={v.liq != null ? 'down' : 'muted'} />
          ) : null}
          {v.openedAt != null ? <PanelRow label="Opened" value={when(v.openedAt)} /> : null}
          {v.closedAt != null ? <PanelRow label="Closed" value={when(v.closedAt)} /> : null}
          {v.openedAt != null && v.source === 'venue' ? (
            <PanelRow label={open ? 'Open for' : 'Held for'} value={heldFor((v.closedAt ?? now) - v.openedAt)} />
          ) : null}
          {v.openedAt == null && v.closedAt == null ? <PanelRow label="Opened" value={`Not reported by ${venueName(v.venue)}`} tone="muted" /> : null}
          <PanelRow label="Fees" value={v.feesUsd != null ? money(v.feesUsd) : 'Not reported'} tone={v.feesUsd != null ? 'ink' : 'muted'} />
          <PanelRow label="Venue" value={<VenueName venue={v.venue} name={venueName(v.venue)} />} />
          {v.signature ? (
            <PanelRow
              label="Receipt"
              value="On Solana"
              tone="accent"
              onPress={() => router.push({ pathname: '/trades/[signature]', params: { signature: v.signature! } })}
            />
          ) : null}
        </Panel>

        {mine && open && perp ? (
          <Panel>
            <PanelRow
              label="Take profit / stop loss"
              value="Set"
              tone="accent"
              mark={<Image source={STOP_ART} style={{ width: 34, height: 34 }} resizeMode="contain" accessibilityIgnoresInvertColors />}
              onPress={() => setOrder({ asset, action: 'tpsl' })}
            />
            <Hedge asset={asset} onBuy={(a, action) => setOrder({ asset: a, action })} />
          </Panel>
        ) : null}

        {!mine && v.source === 'venue' ? (
          <Text variant="footnote" color={colors.ink40} style={{ paddingHorizontal: space.s4 }}>
            {`A public ${venueName(v.venue)} position, read from the venue. Copying opens the same side and leverage at today’s price, with your own size.`}
          </Text>
        ) : null}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: space.s10, paddingHorizontal: space.gutter, paddingTop: space.s8 }}>
        {mine && open && perp ? (
          <>
            <Button label="Share" variant="secondary" onPress={share} style={{ flex: 1 }} />
            <Button label="Close" onPress={() => setOrder({ asset, action: 'close' })} style={{ flex: 1 }} />
          </>
        ) : (
          <>
            {perp ? <Button label="Copy trade" onPress={copy} style={{ flex: 1 }} /> : null}
            <Button label={`Trade ${v.base}`} variant={perp ? 'secondary' : 'primary'} onPress={() => router.push(tradeHref)} style={{ flex: 1 }} />
          </>
        )}
      </View>

      {order ? (
        <OrderSheet
          asset={order.asset}
          action={order.action}
          initialAmount={order.amount}
          initialLeverage={order.leverage}
          onClose={() => setOrder(undefined)}
        />
      ) : null}
    </>
  );
}

function Tag({ text, color, bg, dot }: { text: string; color: string; bg: string; dot?: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s6,
        paddingHorizontal: space.s10,
        paddingVertical: space.s4,
        borderRadius: radius.glyph,
        backgroundColor: bg,
      }}
    >
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Text variant="pill" color={color}>
        {text}
      </Text>
    </View>
  );
}

/** The candles around the hold, from the market's price history (`/market/ohlc`), with the position drawn on them. */
function ChartPanel({ v }: { v: PositionView }) {
  // The window is chosen once per minute, so a tick does not refetch the candles.
  const now = useNow(60_000);
  const days = chartDays(v.openedAt, v.closedAt, now);
  const candles = useAsync(
    () => api.get<{ rows: OhlcRow[] }>(`/market/ohlc?symbol=${encodeURIComponent(v.base)}&days=${days}`),
    [v.base, days],
  );
  const rows = useMemo(() => holdWindow(candles.data?.rows ?? [], v.openedAt, v.closedAt, now), [candles.data, v.openedAt, v.closedAt, now]);
  const span = rows.length > 1 ? rows.at(-1)![0] - rows[0]![0] : 0;
  return (
    <Panel
      title="On the chart"
      sub={rows.length > 1 ? `${rows.length} candles · ${heldFor(span)} · ${v.base} price` : undefined}
    >
      {candles.loading && !candles.data ? (
        <Placeholder height={240} style={{ borderRadius: radius.tile }} />
      ) : candles.error ? (
        <NoticeRow text={`No candles for ${v.base} right now`} onAction={candles.reload} />
      ) : rows.length < 2 ? (
        <Text variant="meta" style={{ paddingVertical: space.s20 }}>
          {`No price history for ${v.base} over this window.`}
        </Text>
      ) : (
        <>
          <PositionChart
            rows={rows}
            p={{ side: v.side, entry: v.entry, exit: v.exit, mark: v.mark, liq: v.status === 'open' ? v.liq : null, openedAt: v.openedAt, closedAt: v.closedAt, pnl: v.pnlUsd }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s14, marginTop: space.s10 }}>
            {v.entry != null ? <Key color={colors.accent} text={`Entry ${price(v.entry)}`} /> : null}
            {v.exit != null ? (
              <Key color={v.pnlUsd == null ? colors.ink : v.pnlUsd >= 0 ? colors.up : colors.down} text={`Exit ${price(v.exit)}`} />
            ) : v.mark != null ? (
              <Key color={v.pnlUsd == null ? colors.ink : v.pnlUsd >= 0 ? colors.up : colors.down} text={`Now ${price(v.mark)}`} />
            ) : null}
            {v.status === 'open' && v.liq != null ? <Key color={colors.down} text={`Liq. ${price(v.liq)}`} /> : null}
          </View>
          <Text variant="label" color={colors.ink40} style={{ marginTop: space.s6 }}>
            Index price candles · touch the chart to read a candle
          </Text>
        </>
      )}
    </Panel>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
      <View style={{ width: 14, height: 2, borderRadius: 1, backgroundColor: color }} />
      <Text variant="meta" figure="market">
        {text}
      </Text>
    </View>
  );
}
