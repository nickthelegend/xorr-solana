/**
 * The terminal's chart (2026-11-13): the phone's data and folding (`loadChart`, `fold` in `src/trade/PriceChart.tsx`),
 * drawn at desktop size with a price axis, a time axis, a crosshair that follows the pointer and an OHLC readout of the
 * candle under it.
 *
 * Nothing is synthesised: the candles are the rows the server returned, folded into as many buckets as the width can
 * show legibly. A range with fewer than two candles says so instead of drawing a line between nothing.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Path, G } from 'react-native-svg';
import { useCachedAsync } from '@/data/cache';
import { waitOutWarming } from '@/data/warming';
import { chartKey, chartTime, fold, loadChart, type Range } from '@/trade/PriceChart';
import type { Kind } from '@/trade/model';
import { Placeholder, alpha, colors, percent, price as fmtPrice } from '@/ui';
import { TabStrip, WEmpty, WError, WText, deltaColor } from '../kit';
import { wradius, wspace } from '../theme';

const GUTTER = 72;
const TIME_H = 24;
const PAD_TOP = 28;
const MIN_CANDLE_PX = 7;

/** Axis labels: enough digits to tell two levels apart. */
function axisPrice(p: number) {
  const digits = p >= 1000 ? 0 : p >= 1 ? 2 : p >= 0.01 ? 4 : 6;
  return p.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Five round levels across [lo, hi]. */
function niceTicks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 1) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step)
    out.push(Number(v.toPrecision(12)));
  return out;
}

export function WebChart({
  kind,
  symbol,
  caption,
}: {
  kind: Kind;
  symbol: string;
  caption?: string;
}) {
  const [range, setRange] = useState<Range>('1W');
  const [mode, setMode] = useState<'candles' | 'line'>('candles');
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  const plot = useRef<View>(null);
  // A cold history read answers 503 "warming" while the source is fetched; wait it out before showing a retry.
  const state = useCachedAsync(
    chartKey(kind, symbol, range),
    () => waitOutWarming(() => loadChart(kind, symbol, range)),
    [],
  );
  const plotW = Math.max(0, box.w - GUTTER);
  const plotH = Math.max(0, box.h - TIME_H);
  const maxCandles = Math.max(12, Math.min(160, Math.floor(plotW / MIN_CANDLE_PX)));
  const { candles, times } = useMemo(
    () => fold(state.data ?? [], maxCandles),
    [state.data, maxCandles],
  );
  const n = candles.length;
  const lo = n ? Math.min(...candles.map((c) => c.low)) : 0;
  const hi = n ? Math.max(...candles.map((c) => c.high)) : 1;
  const pad = (hi - lo || hi * 0.01 || 1) * 0.08;
  const yLo = lo - pad;
  const yHi = hi + pad;
  const y = (v: number) => PAD_TOP + ((yHi - v) / (yHi - yLo)) * (plotH - PAD_TOP);
  const step = n ? plotW / n : 0;
  const x = (i: number) => i * step + step / 2;
  const ticks = n ? niceTicks(yLo, yHi) : [];
  const last = candles.at(-1);
  const first = candles[0];
  const move = first && last && first.open ? ((last.close - first.open) / first.open) * 100 : null;

  // The pointer, read from the DOM: React Native has no mouse-move on a View.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = plot.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      if (!n || px < 0 || px > plotW || py < 0 || py > plotH) return setHover(null);
      setHover({ i: Math.max(0, Math.min(n - 1, Math.floor(px / step))), y: py });
    };
    const onLeave = () => setHover(null);
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, [n, plotW, plotH, step]);

  const shown = hover ? candles[hover.i] : last;
  const shownTime = hover ? times[hover.i] : times.at(-1);
  const hoverPrice = hover ? yHi - ((hover.y - PAD_TOP) / (plotH - PAD_TOP)) * (yHi - yLo) : null;
  const linePath = candles
    .map((c, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(c.close).toFixed(1)}`)
    .join(' ');
  const timeMarks =
    n >= 2
      ? Array.from({ length: Math.min(6, n) }, (_, k) =>
          Math.round((k * (n - 1)) / Math.max(1, Math.min(6, n) - 1)),
        )
      : [];

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x3,
          minHeight: 40,
          paddingHorizontal: wspace.x3,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <TabStrip
          boxed
          label="Chart type"
          tabs={[
            { value: 'candles', label: 'Candles' },
            { value: 'line', label: 'Line' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <View style={{ flex: 1 }} />
        <TabStrip
          boxed
          label="Chart range"
          tabs={[
            { value: '1D', label: '1D' },
            { value: '1W', label: '1W' },
            { value: '1M', label: '1M' },
          ]}
          value={range}
          onChange={(r) => {
            setHover(null);
            setRange(r);
          }}
        />
      </View>
      <View
        style={{ flex: 1, minHeight: 0, margin: wspace.x2, marginTop: wspace.x1 }}
        onLayout={(e: LayoutChangeEvent) =>
          setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
        }
      >
        {state.error ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <WError error={state.error} onRetry={state.reload} label="Chart" />
          </View>
        ) : state.loading ? (
          <Placeholder
            height={Math.max(120, box.h - 8)}
            color={colors.surfaceAlt}
            style={{ borderRadius: wradius.control }}
          />
        ) : n < 2 ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <WEmpty
              icon="candles"
              title="Not enough trades in this range yet"
              body="Try a longer range. The chart only draws candles the source reported."
            />
          </View>
        ) : box.w > 0 ? (
          <View
            ref={plot}
            style={{ width: box.w, height: box.h, cursor: 'crosshair' } as never}
            accessibilityLabel={`${range} price ${mode}`}
            accessibilityRole="image"
          >
            <Svg width={box.w} height={box.h}>
              {ticks.map((t, i) => (
                <Line
                  key={i}
                  x1={0}
                  x2={plotW}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={colors.hairlineStrong}
                  strokeWidth={1}
                  strokeDasharray="3 5"
                />
              ))}
              {mode === 'candles' ? (
                <G>
                  {candles.map((c, i) => {
                    const upC = c.close >= c.open;
                    const col = upC ? colors.candleUp : colors.candleDown;
                    const bw = Math.max(1.5, step * 0.62);
                    const top = y(Math.max(c.open, c.close));
                    const bh = Math.max(1, Math.abs(y(c.open) - y(c.close)));
                    return (
                      <G key={i} opacity={hover && hover.i !== i ? 0.7 : 1}>
                        <Line
                          x1={x(i)}
                          x2={x(i)}
                          y1={y(c.high)}
                          y2={y(c.low)}
                          stroke={col}
                          strokeWidth={1}
                        />
                        <Rect
                          x={x(i) - bw / 2}
                          y={top}
                          width={bw}
                          height={bh}
                          fill={col}
                          rx={step > 10 ? 1 : 0}
                        />
                      </G>
                    );
                  })}
                </G>
              ) : (
                <G>
                  <Path
                    d={`${linePath} L${x(n - 1).toFixed(1)} ${plotH} L${x(0).toFixed(1)} ${plotH} Z`}
                    fill={alpha(move != null && move < 0 ? colors.down : colors.up, 0.08)}
                  />
                  <Path
                    d={linePath}
                    stroke={move != null && move < 0 ? colors.down : colors.up}
                    strokeWidth={1.6}
                    fill="none"
                  />
                </G>
              )}
              {last ? (
                <Line
                  x1={0}
                  x2={plotW}
                  y1={y(last.close)}
                  y2={y(last.close)}
                  stroke={alpha(colors.ink, 0.35)}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
              ) : null}
              {hover ? (
                <G>
                  <Line
                    x1={x(hover.i)}
                    x2={x(hover.i)}
                    y1={0}
                    y2={plotH}
                    stroke={alpha(colors.ink, 0.35)}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                  />
                  <Line
                    x1={0}
                    x2={plotW}
                    y1={hover.y}
                    y2={hover.y}
                    stroke={alpha(colors.ink, 0.35)}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                  />
                </G>
              ) : null}
              <Line
                x1={plotW}
                x2={plotW}
                y1={0}
                y2={plotH}
                stroke={colors.hairline}
                strokeWidth={1}
              />
              <Line
                x1={0}
                x2={box.w}
                y1={plotH}
                y2={plotH}
                stroke={colors.hairline}
                strokeWidth={1}
              />
            </Svg>
            {/* The OHLC readout of the candle under the pointer, over the plot's top-left like a charting terminal. */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 2,
                left: 6,
                right: GUTTER + 6,
                flexDirection: 'row',
                alignItems: 'center',
                gap: wspace.x3,
                flexWrap: 'wrap',
              }}
            >
              {shown ? (
                <>
                  <WText role="small" color={colors.ink45} figure="market">
                    {shownTime != null ? chartTime(shownTime, range, true) : ''}
                  </WText>
                  {(
                    [
                      ['O', shown.open],
                      ['H', shown.high],
                      ['L', shown.low],
                      ['C', shown.close],
                    ] as const
                  ).map(([k, v]) => (
                    <WText key={k} role="small" color={colors.ink40} figure="market">
                      {`${k} `}
                      <WText
                        role="num"
                        figure="market"
                        color={k === 'C' ? deltaColor(shown.close - shown.open) : colors.ink70}
                      >
                        {axisPrice(v)}
                      </WText>
                    </WText>
                  ))}
                  {!hover && move != null ? (
                    <WText role="num" figure="market" color={deltaColor(move)}>
                      {`${percent(move)} ${range === '1D' ? 'today' : range === '1W' ? 'this week' : 'this month'}`}
                    </WText>
                  ) : null}
                </>
              ) : null}
            </View>
            {/* Axis labels as text, so they take the app's face and tabular figures. */}
            {ticks.map((t, i) => (
              <WText
                key={i}
                role="micro"
                color={colors.ink40}
                figure="market"
                style={{ position: 'absolute', left: plotW + 8, top: y(t) - 7 }}
              >
                {axisPrice(t)}
              </WText>
            ))}
            {timeMarks.map((ix, k) => (
              <WText
                key={k}
                role="micro"
                color={colors.ink40}
                figure="market"
                style={{
                  position: 'absolute',
                  top: plotH + 5,
                  left: Math.max(0, Math.min(plotW - 56, x(ix) - 28)),
                  width: 56,
                  textAlign: 'center',
                }}
              >
                {chartTime(times[ix]!, range)}
              </WText>
            ))}
            {last ? (
              <AxisTag
                top={y(last.close)}
                left={plotW}
                text={fmtPrice(last.close)}
                tone={last.close >= last.open ? colors.candleUp : colors.candleDown}
              />
            ) : null}
            {hover && hoverPrice != null ? (
              <AxisTag
                top={hover.y}
                left={plotW}
                text={axisPrice(hoverPrice)}
                tone={colors.control}
              />
            ) : null}
            {hover && times[hover.i] != null ? (
              <View
                style={{
                  position: 'absolute',
                  top: plotH + 2,
                  left: Math.max(0, Math.min(plotW - 96, x(hover.i) - 48)),
                  width: 96,
                  height: 20,
                  borderRadius: 4,
                  backgroundColor: colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <WText role="micro" figure="market">
                  {chartTime(times[hover.i]!, range, true)}
                </WText>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {caption ? (
        <WText
          role="micro"
          color={colors.ink38}
          style={{ paddingHorizontal: wspace.x4, paddingBottom: wspace.x2 }}
        >
          {caption}
        </WText>
      ) : null}
    </View>
  );
}

/** A price on the axis: the last close in its candle's colour, the crosshair's level in grey. */
function AxisTag({
  top,
  left,
  text,
  tone,
}: {
  top: number;
  left: number;
  text: string;
  tone: string;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        top: top - 10,
        left: left + 2,
        height: 20,
        paddingHorizontal: 6,
        borderRadius: 4,
        backgroundColor: tone,
        justifyContent: 'center',
        minWidth: GUTTER - 6,
      }}
    >
      <WText role="micro" color={colors.ink} figure="market" style={{ fontSize: 10.5 }}>
        {text}
      </WText>
    </View>
  );
}
