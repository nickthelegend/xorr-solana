/**
 * One position on its chart (2026-11-19, after Clashy's trade chart, drawn in XORR's tokens): the real candles around
 * the time it was open, the held stretch shaded in its side's colour, Open and Close pins at the time and price, the
 * entry and the live (or exit) price as dashed lines with their labels at the right, and the liquidation line in red
 * while it is open — at its true level when it is near enough to read, else as a label at the edge it lies beyond.
 *
 * Touch shows a crosshair with the candle's close and time, without changing how the chart is drawn.
 */
import React, { useMemo, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { G, Line, Rect } from 'react-native-svg';
import { Text, alpha, colors, price as fmtPrice, radius, space } from '@/ui';
import type { OhlcRow } from './model';

const AXIS_W = 68;
const TOP = 26;
const BOTTOM = 24;

export type ChartPosition = {
  side: 'long' | 'short' | null;
  entry: number | null;
  exit: number | null;
  /** The live price while open. */
  mark: number | null;
  liq: number | null;
  openedAt: number | null;
  closedAt: number | null;
  /** Profit so far or at the close, for the exit's colour; null keeps it white. */
  pnl: number | null;
};

const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function PositionChart({ rows, p, height = 240 }: { rows: readonly OhlcRow[]; p: ChartPosition; height?: number }) {
  const [w, setW] = useState(0);
  const [touch, setTouch] = useState<number | null>(null);
  const plotW = Math.max(0, w - AXIS_W);
  const step = rows.length > 1 ? rows[1]![0] - rows[0]![0] : 3_600_000;
  const t0 = rows[0]?.[0] ?? 0;
  const t1 = (rows.at(-1)?.[0] ?? 0) + step;
  const last = p.exit ?? p.mark ?? rows.at(-1)?.[4] ?? null;

  const { lo, hi, liqIn } = useMemo(() => {
    const vals = [...rows.flatMap((r) => [r[2], r[3]]), ...(p.entry != null ? [p.entry] : []), ...(last != null ? [last] : [])];
    let a = Math.min(...vals);
    let b = Math.max(...vals);
    const span = b - a || b * 0.002;
    const near = p.liq != null && !p.exit && p.liq > a - span * 0.8 && p.liq < b + span * 0.8;
    if (near) {
      a = Math.min(a, p.liq!);
      b = Math.max(b, p.liq!);
    }
    const pad = (b - a || b * 0.002) * 0.08;
    return { lo: a - pad, hi: b + pad, liqIn: near };
  }, [rows, p.entry, p.liq, p.exit, last]);

  if (rows.length < 2) return null;
  const X = (ms: number) => ((ms - t0) / (t1 - t0)) * plotW;
  const Y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (height - TOP - BOTTOM);
  const cw = plotW / Math.max(1, rows.length);
  const body = Math.max(1.2, Math.min(9, cw * 0.62));

  const sideCol = p.side === 'short' ? colors.down : p.side === 'long' ? colors.up : colors.accent;
  const exitCol = p.pnl == null ? colors.ink : p.pnl >= 0 ? colors.up : colors.down;
  // An Open pin before the first candle sits on the left edge with the date it opened, rather than off the chart.
  const openOff = p.openedAt != null && p.openedAt < t0;
  const xOpen = p.openedAt == null ? null : Math.max(0, X(p.openedAt));
  const xEnd = X(Math.min(p.closedAt ?? t1 - step / 2, t1));
  const openBelow = p.side !== 'short';
  const ticks = [t0 + step, (t0 + t1) / 2, t1 - step];
  const multiDay = t1 - t0 > 36 * 3_600_000;
  const pick = touch == null ? null : rows[Math.max(0, Math.min(rows.length - 1, Math.floor(touch / Math.max(cw, 1))))];

  const onTouch = (e: GestureResponderEvent) => setTouch(Math.max(0, Math.min(plotW, e.nativeEvent.locationX)));

  const label = (y: number, text: string, bg: string, fg: string, key: string) => (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute',
        right: 0,
        top: Math.max(0, Math.min(height - BOTTOM - 20, y - 10)),
        minWidth: AXIS_W - 6,
        paddingHorizontal: space.s4,
        paddingVertical: 2,
        borderRadius: radius.glyph,
        backgroundColor: bg,
        alignItems: 'center',
      }}
    >
      <Text variant="label" color={fg} numberOfLines={1} figure="market">
        {text}
      </Text>
    </View>
  );
  const pin = (x: number, y: number, text: string, bg: string, fg: string, below: boolean, key: string) => (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: Math.max(0, Math.min(plotW - 64, x - 32)),
        top: below ? Math.min(height - BOTTOM - 22, y + 9) : Math.max(0, y - 30),
        width: 64,
        alignItems: 'center',
      }}
    >
      <View style={{ backgroundColor: bg, borderRadius: radius.glyph, paddingHorizontal: space.s6, paddingVertical: 2 }}>
        <Text variant="label" color={fg} numberOfLines={1}>
          {text}
        </Text>
      </View>
    </View>
  );
  const inkOn = (bg: string) => (bg === colors.up ? colors.upInk : bg === colors.ink ? colors.bg : colors.ink);

  return (
    <View
      onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}
      style={{ height }}
      accessibilityLabel={`Chart of the position${p.entry != null ? `, opened at ${fmtPrice(p.entry)}` : ''}${p.exit != null ? `, closed at ${fmtPrice(p.exit)}` : ''}`}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={onTouch}
      onResponderMove={onTouch}
      onResponderRelease={() => setTouch(null)}
      onResponderTerminate={() => setTouch(null)}
    >
      {w > 0 ? (
        <>
          <Svg width={w} height={height}>
            {xOpen != null ? (
              <Rect x={xOpen} y={TOP - 8} width={Math.max(2, xEnd - xOpen)} height={height - TOP - BOTTOM + 16} fill={sideCol} fillOpacity={0.08} rx={6} />
            ) : null}
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={plotW} y1={TOP + (height - TOP - BOTTOM) * f} y2={TOP + (height - TOP - BOTTOM) * f} stroke={colors.hairline} />
            ))}
            {xOpen != null && !openOff ? (
              <Line x1={xOpen} x2={xOpen} y1={TOP - 8} y2={height - BOTTOM + 8} stroke={sideCol} strokeOpacity={0.6} strokeDasharray="3 3" />
            ) : null}
            {p.closedAt != null ? (
              <Line x1={xEnd} x2={xEnd} y1={TOP - 8} y2={height - BOTTOM + 8} stroke={exitCol} strokeOpacity={0.6} strokeDasharray="3 3" />
            ) : null}
            {rows.map((r) => {
              const x = X(r[0] + step / 2);
              const up = r[4] >= r[1];
              const col = up ? colors.up : colors.down;
              const top = Y(Math.max(r[1], r[4]));
              const bot = Y(Math.min(r[1], r[4]));
              const held = p.openedAt == null || (r[0] + step > p.openedAt && r[0] < (p.closedAt ?? Infinity));
              return (
                <G key={r[0]} opacity={held ? 1 : 0.4}>
                  <Line x1={x} x2={x} y1={Y(r[2])} y2={Y(r[3])} stroke={col} strokeWidth={1} />
                  <Rect x={x - body / 2} y={top} width={body} height={Math.max(1, bot - top)} fill={col} rx={0.8} />
                </G>
              );
            })}
            {p.entry != null ? (
              <Line x1={0} x2={plotW} y1={Y(p.entry)} y2={Y(p.entry)} stroke={colors.accent} strokeOpacity={0.85} strokeDasharray="4 3" />
            ) : null}
            {last != null && last !== p.entry ? (
              <Line x1={0} x2={plotW} y1={Y(last)} y2={Y(last)} stroke={exitCol} strokeOpacity={0.7} strokeDasharray="2 3" />
            ) : null}
            {p.liq != null && liqIn && !p.exit ? (
              <Line x1={0} x2={plotW} y1={Y(p.liq)} y2={Y(p.liq)} stroke={colors.down} strokeOpacity={0.6} strokeDasharray="6 4" />
            ) : null}
            {xOpen != null && p.entry != null ? (
              <Rect x={xOpen - 5} y={Y(p.entry) - 5} width={10} height={10} rx={5} fill={sideCol} stroke={colors.bg} strokeWidth={2} />
            ) : null}
            {p.exit != null && p.closedAt != null ? (
              <Rect x={xEnd - 5} y={Y(p.exit) - 5} width={10} height={10} rx={5} fill={exitCol} stroke={colors.bg} strokeWidth={2} />
            ) : last != null ? (
              <Rect x={xEnd - 4} y={Y(last) - 4} width={8} height={8} rx={4} fill={colors.ink} stroke={colors.bg} strokeWidth={2} />
            ) : null}
            {pick ? (
              <G>
                <Line x1={touch!} x2={touch!} y1={TOP - 8} y2={height - BOTTOM} stroke={colors.ink55} strokeWidth={1} />
                <Line x1={0} x2={plotW} y1={Y(pick[4])} y2={Y(pick[4])} stroke={colors.ink55} strokeWidth={1} strokeDasharray="2 2" />
              </G>
            ) : null}
          </Svg>

          {xOpen != null && p.entry != null
            ? pin(xOpen, Y(p.entry), openOff ? `Opened ${day(p.openedAt!)}` : 'Open', sideCol, inkOn(sideCol), openBelow, 'pin-open')
            : null}
          {p.exit != null && p.closedAt != null ? pin(xEnd, Y(p.exit), 'Close', exitCol, inkOn(exitCol), !openBelow, 'pin-close') : null}

          {p.entry != null ? label(Y(p.entry), fmtPrice(p.entry), alpha(colors.accent, 0.22), colors.accent, 'l-entry') : null}
          {last != null && (p.entry == null || Math.abs(Y(last) - Y(p.entry)) > 18)
            ? label(Y(last), fmtPrice(last), exitCol, inkOn(exitCol), 'l-last')
            : null}
          {p.liq != null && !p.exit
            ? liqIn
              ? label(Y(p.liq), fmtPrice(p.liq), colors.downBg, colors.down, 'l-liq')
              : label(p.liq < lo ? height - BOTTOM - 10 : TOP - 6, `${p.liq < lo ? '↓' : '↑'} ${fmtPrice(p.liq)}`, colors.downBg, colors.down, 'l-liq')
            : null}

          {pick ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: Math.max(0, Math.min(plotW - 150, touch! - 75)),
                width: 150,
                alignItems: 'center',
              }}
            >
              <View style={{ backgroundColor: colors.control, borderRadius: radius.glyph, paddingHorizontal: space.s8, paddingVertical: 3 }}>
                <Text variant="label" color={colors.ink} numberOfLines={1} figure="market">
                  {`${fmtPrice(pick[4])} · ${multiDay ? `${day(pick[0])} ${clock(pick[0])}` : clock(pick[0])}`}
                </Text>
              </View>
            </View>
          ) : null}

          {ticks.map((t, i) => (
            <Text
              key={i}
              variant="label"
              color={colors.ink40}
              align="center"
              style={{ position: 'absolute', bottom: 0, width: 72, left: Math.max(0, Math.min(plotW - 72, X(t) - 36)) }}
            >
              {multiDay ? day(t) : clock(t)}
            </Text>
          ))}
        </>
      ) : null}
    </View>
  );
}
