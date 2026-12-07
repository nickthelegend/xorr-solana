/**
 * The Strategy Market's small charts (2026-11-22): a listing's sparkline, the drawdown strip under its equity curve,
 * the return-per-trade histogram, the profit-structure bars and the share bars for exit reasons.
 *
 * Each draws only what the server sent (`report.ts` lays it out). Green and red are for returns alone; a count or a
 * share is drawn in the ink greys. Words are `Text`, never SVG text, so they keep the app's type roles.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { AreaChart, Text, colors, radius, space, useMeasuredBox, vsStart } from '@/ui';
import { day } from '@/format';
import { plainPct, returnPct } from './format';
import { curveTone, drawdownArea, histogramBars, linePath, type HistogramBar } from './report';

const toneColor = (t: 'up' | 'down' | 'neutral') => (t === 'up' ? colors.up : t === 'down' ? colors.down : colors.ink55);

/** A listing's equity in a glyph: green if it ended above where it began, red below, grey flat. */
export function Spark({ values, width, height = 28 }: { values: readonly number[] | undefined; width: number; height?: number }) {
  const d = values ? linePath(values, width, height, 1.5) : '';
  if (!d) return <View style={{ width, height }} />;
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={d} fill="none" stroke={toneColor(curveTone(values))} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/** A sparkline that takes the width it is given (a row's flexible slot). */
export function FlexSpark({ values, height = 28 }: { values: readonly number[] | undefined; height?: number }) {
  const [box, onLayout] = useMeasuredBox();
  return (
    <View onLayout={onLayout} style={{ flex: 1, minWidth: 0, height }}>
      {box.width > 0 ? <Spark values={values} width={box.width} height={height} /> : null}
    </View>
  );
}

const CURVE_PAD = 5;

/**
 * The backtest's equity curve with its drawdown hanging under it on the same time axis: the curve scrubs (vs its
 * start), the strip marks its deepest point, and the two dates under them bound the period.
 */
export function EquityWithDrawdown({
  equity,
  drawdown,
  height = 150,
  stripHeight = 52,
}: {
  equity: readonly [number, number][];
  drawdown: readonly [number, number][] | undefined;
  height?: number;
  stripHeight?: number;
}) {
  const values = equity.map(([, v]) => v);
  const times = equity.map(([t]) => t);
  const [box, onLayout] = useMeasuredBox();
  const dd = (drawdown ?? []).map(([, p]) => p);
  const strip = drawdownArea(dd, box.width, stripHeight, CURVE_PAD);
  const tone = curveTone(values);
  const deepestX =
    strip.deepest && dd.length > 1 ? CURVE_PAD + (strip.deepest.index / (dd.length - 1)) * Math.max(0, box.width - CURVE_PAD * 2) : null;
  if (values.length < 2) return null;
  return (
    <View style={{ gap: space.s6 }}>
      <AreaChart
        data={values}
        times={times}
        height={height}
        inset={CURVE_PAD}
        color={toneColor(tone)}
        figure="market"
        endDot
        formatValue={vsStart(values[0])}
        accessibilityLabel={`Backtest equity, ${returnPct((values[values.length - 1]! / values[0]! - 1) * 100)} over the period`}
      />
      {dd.length > 1 ? (
        <View
          onLayout={onLayout}
          accessible
          accessibilityLabel={`Drawdown under the curve, deepest ${strip.deepest ? plainPct(strip.deepest.pct) : 'none'}`}
          style={{ height: stripHeight }}
        >
          {box.width > 0 ? (
            <Svg width={box.width} height={stripHeight}>
              <Line x1={0} y1={0.5} x2={box.width} y2={0.5} stroke={colors.hairlineStrong} strokeWidth={1} />
              {strip.d ? <Path d={strip.d} fill={colors.downBg} stroke={colors.down} strokeWidth={1.2} strokeLinejoin="round" /> : null}
            </Svg>
          ) : null}
          {strip.deepest && deepestX !== null ? (
            <Text
              variant="label"
              color={colors.down}
              style={{
                position: 'absolute',
                bottom: 0,
                ...(deepestX > box.width / 2 ? { right: Math.max(0, box.width - deepestX + space.s6) } : { left: deepestX + space.s6 }),
                fontVariant: ['tabular-nums'],
              }}
            >
              {returnPct(strip.deepest.pct)}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="label">{day(times[0]!)}</Text>
        <Text variant="label">{dd.length > 1 ? 'Drawdown below the high' : ''}</Text>
        <Text variant="label">{day(times[times.length - 1]!)}</Text>
      </View>
    </View>
  );
}

const HIST_H = 96;

/** Returns per trade, bucketed: a bar per bucket, its count over it, and the range under the row with zero marked. */
export function Histogram({ distribution }: { distribution: Parameters<typeof histogramBars>[0] }) {
  const bars = histogramBars(distribution);
  if (bars.length === 0) return null;
  const first = bars[0]!;
  const last = bars[bars.length - 1]!;
  // Where zero falls along the row, as a share of its width: bucket edges are even, so it is an edge's index.
  const zeroAt = bars.findIndex((b) => b.fromPct === 0);
  const zeroShare = zeroAt > 0 ? zeroAt / bars.length : null;
  return (
    <View
      accessible
      accessibilityLabel={`Return per trade: ${bars.map((b) => `${b.count} between ${returnPct(b.fromPct, 0)} and ${returnPct(b.toPct, 0)}`).join(', ')}`}
      style={{ gap: space.s6 }}
    >
      <View style={{ height: HIST_H + 18, flexDirection: 'row', alignItems: 'flex-end', gap: space.s4 }}>
        {bars.map((b, i) => (
          <HistColumn key={`${b.fromPct}-${i}`} b={b} />
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: colors.hairlineStrong }} />
      <View style={{ height: 16 }}>
        <Text variant="label" style={{ position: 'absolute', left: 0 }}>
          {returnPct(first.fromPct, 0)}
        </Text>
        {zeroShare !== null && zeroShare > 0.14 && zeroShare < 0.86 ? (
          <Text variant="label" style={{ position: 'absolute', left: `${zeroShare * 100}%`, transform: [{ translateX: -8 }] }}>
            0%
          </Text>
        ) : null}
        <Text variant="label" style={{ position: 'absolute', right: 0 }}>
          {returnPct(last.toPct, 0)}
        </Text>
      </View>
    </View>
  );
}

function HistColumn({ b }: { b: HistogramBar }) {
  const h = b.count > 0 ? Math.max(3, b.share * HIST_H) : 0;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: space.s2 }}>
      {b.count > 0 ? (
        <Text variant="label" color={colors.ink70} style={{ fontVariant: ['tabular-nums'] }}>
          {String(b.count)}
        </Text>
      ) : null}
      <View
        style={{
          width: '100%',
          height: h,
          borderTopLeftRadius: radius.glyph / 2,
          borderTopRightRadius: radius.glyph / 2,
          backgroundColor: b.tone === 'up' ? colors.up : b.tone === 'down' ? colors.down : colors.ink38,
        }}
      />
    </View>
  );
}

const BAR_H = 8;

/**
 * Parts that add to a whole, as bars from a shared zero in the middle: losses grow left in red, gains right in green,
 * every bar against the largest, so a big gross move eaten by fees looks like what it is.
 */
export function SignedBars({ rows }: { rows: readonly { key: string; label: string; pct: number }[] }) {
  const scale = Math.max(...rows.map((r) => Math.abs(r.pct)), 0);
  return (
    <View style={{ gap: space.s14 }}>
      {rows.map((r) => {
        const share = scale > 0 ? Math.abs(r.pct) / scale : 0;
        const tone = r.pct > 0 ? 'up' : r.pct < 0 ? 'down' : 'neutral';
        const strong = r.key === 'net';
        return (
          <View key={r.key} style={{ gap: space.s6 }} accessible accessibilityLabel={`${r.label}, ${returnPct(r.pct, 2)}, summed over trades`}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s8 }}>
              <Text variant={strong ? 'rowTitle' : 'body'} color={strong ? colors.ink : colors.ink55} style={{ flex: 1 }} numberOfLines={1}>
                {r.label}
              </Text>
              <Text variant="rowValue" color={toneColor(tone)}>
                {returnPct(r.pct, 2)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', height: BAR_H, alignItems: 'center' }}>
              <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
                {r.pct < 0 ? <Fill share={share} color={colors.down} side="left" /> : null}
              </View>
              <View style={{ width: 1, height: BAR_H + 6, backgroundColor: colors.ink38 }} />
              <View style={{ flex: 1, flexDirection: 'row' }}>{r.pct > 0 ? <Fill share={share} color={colors.up} side="right" /> : null}</View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Fill({ share, color, side }: { share: number; color: string; side: 'left' | 'right' }) {
  return (
    <View
      style={{
        width: `${Math.max(2, share * 100)}%`,
        height: BAR_H,
        backgroundColor: color,
        ...(side === 'left'
          ? { borderTopLeftRadius: radius.glyph, borderBottomLeftRadius: radius.glyph }
          : { borderTopRightRadius: radius.glyph, borderBottomRightRadius: radius.glyph }),
      }}
    />
  );
}

/** A count with its share of the whole as a thin grey bar: what ended the trades. Grey, because a count is not a profit. */
export function ShareRow({ label, value, share, last = false }: { label: string; value: string; share: number; last?: boolean }) {
  return (
    <View
      style={{ gap: space.s6, paddingVertical: space.s10, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.hairline }}
      accessible
      accessibilityLabel={`${label}, ${value}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s8 }}>
        <Text variant="body" color={colors.ink55} style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </Text>
        <Text variant="rowValue" color={share > 0 ? colors.ink : colors.ink55}>
          {value}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: radius.full, backgroundColor: colors.control, overflow: 'hidden' }}>
        {share > 0 ? <View style={{ width: `${Math.max(2, share * 100)}%`, height: 4, borderRadius: radius.full, backgroundColor: colors.ink55 }} /> : null}
      </View>
    </View>
  );
}
