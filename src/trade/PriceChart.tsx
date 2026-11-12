/**
 * The asset page's chart: real candles (or a line) over a chosen range, with the tapped candle's open, high, low and
 * close read out above it.
 *
 * Sources, all real: `/market/ohlc` for xStocks and for a perp's spot reference (labelled as spot — the venues publish
 * no history), GeckoTerminal pool candles for memecoins. Rows are folded into at most `MAX_CANDLES` buckets so a candle
 * is wide enough to read on a phone. Nothing is synthesised: a range with fewer than two candles says so.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { api } from '@/data/api';
import { prefetch, useCachedAsync } from '@/data/cache';
import { memes } from '@/memes/api';
import {
  AreaChart,
  Candlestick,
  InlineError,
  Pill,
  Press,
  Text,
  chart,
  colors,
  price as fmtPrice,
  radius,
  space,
  tightProjection,
  type Candle,
} from '@/ui';
import type { Kind } from './model';

/** Axis labels: enough digits to tell two levels apart, never a compact "0.2K" that every level shares. */
function axisPrice(p: number) {
  const digits = p >= 1000 ? 0 : p >= 1 ? 2 : p >= 0.01 ? 4 : 6;
  return p.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export type Range = '1D' | '1W' | '1M';
const DAYS: Record<Range, number> = { '1D': 1, '1W': 7, '1M': 30 };
const SPAN: Record<Range, string> = { '1D': 'past day', '1W': 'past week', '1M': 'past month' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A candle's time on the axis and in the readout: the hour inside a day, the date across days. Phone-local time. */
export function chartTime(ms: number, range: Range, withHour = false): string {
  const d = new Date(ms);
  const hour = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (range === '1D') return hour;
  const day = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return withHour ? `${day} ${hour}` : day;
}

/** Three times under the plot, first, middle and last candle, aligned to the plot rather than the price gutter. */
function TimeAxis({ times, range, gutter }: { times: number[]; range: Range; gutter: number }) {
  if (times.length < 2) return null;
  const marks = [times[0]!, times[Math.floor((times.length - 1) / 2)]!, times.at(-1)!];
  return (
    <View
      style={{ flexDirection: 'row', justifyContent: 'space-between', paddingRight: gutter }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {marks.map((t, i) => (
        <Text key={i} variant="secondarySm" color={colors.ink40} figure="market">
          {chartTime(t, range)}
        </Text>
      ))}
    </View>
  );
}

/**
 * The tapped candle: its time, then open, high, low and close. One line that shrinks to fit rather than wraps, because a
 * readout that grows a second line pushes the chart down under the finger that is reading it.
 */
function Readout({ candle, time, range }: { candle: Candle; time?: number; range: Range }) {
  const cells: [string, number][] = [
    ['O', candle.open],
    ['H', candle.high],
    ['L', candle.low],
    ['C', candle.close],
  ];
  const tone = candle.close >= candle.open ? colors.up : colors.down;
  return (
    <Text
      variant="secondarySm"
      figure="market"
      color={colors.ink55}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
      style={{ flex: 1 }}
    >
      {time != null ? chartTime(time, range, true) : ''}
      {cells.map(([k, v]) => (
        <Text key={k} variant="secondarySm" figure="market" color={colors.ink40}>
          {`   ${k} `}
          <Text variant="secondarySm" figure="market" color={k === 'C' ? tone : colors.ink70}>
            {axisPrice(v)}
          </Text>
        </Text>
      ))}
    </Text>
  );
}

const MAX_CANDLES = 24;
const CHART_H = 200;

type Row = [t: number, o: number, h: number, l: number, c: number];

/** Fold rows into at most `n` candles, keeping the true open, extremes and close of each bucket. */
export function fold(
  rows: readonly Row[],
  n = MAX_CANDLES,
): { candles: Candle[]; times: number[] } {
  const clean = rows.filter((r) => r.length >= 5 && r.slice(1, 5).every(Number.isFinite));
  if (clean.length <= n)
    return {
      candles: clean.map(([, open, high, low, close]) => ({ open, high, low, close })),
      times: clean.map((r) => r[0]),
    };
  const size = Math.ceil(clean.length / n);
  const candles: Candle[] = [];
  const times: number[] = [];
  for (let i = 0; i < clean.length; i += size) {
    const b = clean.slice(i, i + size);
    candles.push({
      open: b[0]![1],
      high: Math.max(...b.map((r) => r[2])),
      low: Math.min(...b.map((r) => r[3])),
      close: b.at(-1)![4],
    });
    times.push(b.at(-1)![0]);
  }
  return { candles, times };
}

export function chartKey(kind: Kind, symbol: string, range: Range) {
  return `chart:${kind}:${symbol}:${range}`;
}

/** `symbol` is the xStock symbol, the perp's base asset, or the meme pool address. */
export async function loadChart(kind: Kind, symbol: string, range: Range): Promise<Row[]> {
  if (kind === 'memes') {
    const { candles } = await memes.chart(symbol);
    const rows = candles.map(
      (c) => [c[0]! * (c[0]! < 1e12 ? 1000 : 1), c[1]!, c[2]!, c[3]!, c[4]!] as Row,
    );
    const since = Date.now() - DAYS[range] * 86_400_000;
    const inRange = rows.filter((r) => r[0] >= since);
    return (inRange.length > 1 ? inRange : rows).sort((a, b) => a[0] - b[0]);
  }
  const { rows } = await api.get<{ rows: Row[] }>(
    `/market/ohlc?symbol=${encodeURIComponent(symbol)}&days=${DAYS[range]}`,
  );
  return rows;
}

export function prefetchChart(kind: Kind, symbol: string, range: Range = '1W') {
  prefetch(chartKey(kind, symbol, range), () => loadChart(kind, symbol, range));
}

export function PriceChart({
  kind,
  symbol,
  caption,
  initialRange = '1W',
}: {
  kind: Kind;
  symbol: string;
  caption?: string;
  initialRange?: Range;
}) {
  const [range, setRange] = useState<Range>(initialRange);
  const [mode, setMode] = useState<'candles' | 'line'>('candles');
  const [selected, setSelected] = useState<number | null>(null);
  const state = useCachedAsync(
    chartKey(kind, symbol, range),
    () => loadChart(kind, symbol, range),
    [],
  );
  const { candles, times } = useMemo(() => fold(state.data ?? []), [state.data]);
  const pick = selected != null && selected < candles.length ? candles[selected] : undefined;
  const first = candles[0]?.open;
  const last = candles.at(-1)?.close;
  const up = first != null && last != null ? last >= first : true;
  const move = first && last ? ((last - first) / first) * 100 : null;
  return (
    <View style={{ gap: space.s10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 18 }}>
        {pick ? (
          <Readout candle={pick} time={times[selected!]} range={range} />
        ) : move != null ? (
          <>
            <Text variant="secondarySm" color={up ? colors.up : colors.down} figure="market">
              {`${move >= 0 ? '+' : '−'}${Math.abs(move).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`}
              <Text variant="secondarySm" color={colors.ink45}>{` ${SPAN[range]}`}</Text>
            </Text>
            <View style={{ flex: 1 }} />
            {mode === 'candles' ? (
              <Text variant="secondarySm" color={colors.ink38}>
                Tap a candle to read it
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
      <View style={{ height: CHART_H, justifyContent: 'center' }}>
        {state.error ? (
          <InlineError error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <View
            style={{ height: CHART_H, borderRadius: radius.tile, backgroundColor: colors.surface }}
          />
        ) : candles.length < 2 ? (
          <Text variant="secondary" color={colors.ink45} align="center">
            Not enough trades in this range yet.
          </Text>
        ) : mode === 'candles' ? (
          <Candlestick
            series={candles}
            projection={tightProjection(candles)}
            height={CHART_H}
            seriesKey={`${symbol}:${range}`}
            pending={state.stale}
            selected={selected}
            onSelect={setSelected}
            lastPrice={{ value: last!, label: fmtPrice(last!) }}
            grid
            showAxis
            formatAxis={axisPrice}
            accessibilityLabel={`${range} price candles`}
          />
        ) : (
          <AreaChart
            data={candles.map((c) => c.close)}
            times={times}
            formatValue={fmtPrice}
            figure="market"
            seriesKey={`${symbol}:${range}`}
            pending={state.stale}
            height={CHART_H}
            color={up ? colors.up : colors.down}
            endDot
          />
        )}
      </View>
      {!state.error && !state.loading && candles.length >= 2 ? (
        <TimeAxis times={times} range={range} gutter={mode === 'candles' ? chart.axisWidth : 0} />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        {(Object.keys(DAYS) as Range[]).map((r) => (
          <Pill
            key={r}
            label={r}
            selected={r === range}
            onPress={() => {
              setSelected(null);
              setRange(r);
            }}
          />
        ))}
        <View style={{ flex: 1 }} />
        <Press
          accessibilityRole="button"
          accessibilityLabel={mode === 'candles' ? 'Show line chart' : 'Show candles'}
          onPress={() => setMode(mode === 'candles' ? 'line' : 'candles')}
          hitHeight={44}
          style={{
            height: 34,
            paddingHorizontal: space.s12,
            borderRadius: radius.full,
            backgroundColor: colors.surfaceAlt,
            justifyContent: 'center',
          }}
        >
          <Text variant="control" color={colors.ink70}>
            {mode === 'candles' ? 'Line' : 'Candles'}
          </Text>
        </Press>
      </View>
      {caption ? (
        <Text variant="footnote" color={colors.ink38}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}
