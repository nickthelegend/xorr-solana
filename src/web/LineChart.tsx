/**
 * A value over time at desktop size: the line, a soft fill under it, a dashed grid with labels on the right, and a
 * crosshair that reads out the point under the pointer. Used for the account's value on Home. Draws only the points it
 * is given; one point or none says so instead of drawing a flat line.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { alpha, colors } from '@/ui';
import { WText } from './kit';

const GUTTER = 64;
const TIME_H = 20;

function ticks(lo: number, hi: number): number[] {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= 5) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    out.push(Number(v.toPrecision(12)));
  return out;
}

export function LineChart({
  points,
  format,
  formatTime,
  tone,
  height = 220,
  emptyText = 'Not enough history in this range yet.',
}: {
  points: { at: number; value: number }[];
  format: (v: number) => string;
  formatTime: (at: number) => string;
  /** The line's colour: the direction of the move it draws. */
  tone: string;
  height?: number;
  emptyText?: string;
}) {
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<View>(null);
  const n = points.length;
  const plotW = Math.max(0, w - GUTTER);
  const plotH = height - TIME_H;
  const vals = points.map((p) => p.value);
  const lo = n ? Math.min(...vals) : 0;
  const hi = n ? Math.max(...vals) : 1;
  const pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.12;
  const yLo = lo - pad;
  const yHi = hi + pad;
  const t0 = points[0]?.at ?? 0;
  const t1 = points.at(-1)?.at ?? 1;
  const x = (at: number) => (t1 === t0 ? plotW / 2 : ((at - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => 8 + ((yHi - v) / (yHi - yLo)) * (plotH - 16);
  const path = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`)
    .join(' ');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener || n < 2) return;
    const onMove = (e: MouseEvent) => {
      const px = e.clientX - el.getBoundingClientRect().left;
      if (px < 0 || px > plotW) return setHover(null);
      const at = t0 + (px / plotW) * (t1 - t0);
      let best = 0;
      for (let i = 1; i < n; i++)
        if (Math.abs(points[i]!.at - at) < Math.abs(points[best]!.at - at)) best = i;
      setHover(best);
    };
    const onLeave = () => setHover(null);
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, [n, plotW, t0, t1, points]);

  const h = hover != null ? points[hover] : undefined;
  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {n < 2 ? (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 8,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.ghostBorder,
          }}
        >
          <WText role="small" color={colors.ink45}>
            {emptyText}
          </WText>
        </View>
      ) : w > 0 ? (
        <View
          ref={box}
          style={{ width: w, height, cursor: 'crosshair' } as never}
          accessibilityRole="image"
          accessibilityLabel={`From ${format(points[0]!.value)} to ${format(points.at(-1)!.value)}`}
        >
          <Svg width={w} height={height}>
            {ticks(yLo, yHi).map((t, i) => (
              <Line
                key={i}
                x1={0}
                x2={plotW}
                y1={y(t)}
                y2={y(t)}
                stroke={colors.hairlineStrong}
                strokeDasharray="3 5"
              />
            ))}
            <Path
              d={`${path} L${x(t1).toFixed(1)} ${plotH} L${x(t0).toFixed(1)} ${plotH} Z`}
              fill={alpha(tone, 0.09)}
            />
            <Path d={path} stroke={tone} strokeWidth={1.8} fill="none" />
            {h ? (
              <>
                <Line
                  x1={x(h.at)}
                  x2={x(h.at)}
                  y1={0}
                  y2={plotH}
                  stroke={alpha(colors.ink, 0.3)}
                  strokeDasharray="4 4"
                />
                <Circle
                  cx={x(h.at)}
                  cy={y(h.value)}
                  r={4}
                  fill={tone}
                  stroke={colors.bg}
                  strokeWidth={2}
                />
              </>
            ) : (
              <Circle cx={x(t1)} cy={y(points.at(-1)!.value)} r={3.5} fill={tone} />
            )}
          </Svg>
          {ticks(yLo, yHi).map((t, i) => (
            <WText
              key={i}
              role="micro"
              color={colors.ink40}
              figure="own"
              style={{ position: 'absolute', left: plotW + 8, top: y(t) - 7 }}
            >
              {format(t)}
            </WText>
          ))}
          {[0, 0.5, 1].map((f) => (
            <WText
              key={f}
              role="micro"
              color={colors.ink40}
              style={{
                position: 'absolute',
                top: plotH + 4,
                left: Math.max(0, Math.min(plotW - 80, f * plotW - 40)),
                width: 80,
                textAlign: f === 0 ? 'left' : f === 1 ? 'right' : 'center',
              }}
            >
              {formatTime(t0 + f * (t1 - t0))}
            </WText>
          ))}
          {h ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: Math.max(0, Math.min(plotW - 150, x(h.at) + 10)),
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: colors.control,
                borderWidth: 1,
                borderColor: colors.ghostBorder,
              }}
            >
              <WText role="num" figure="own">
                {format(h.value)}
              </WText>
              <WText role="micro" color={colors.ink50}>
                {formatTime(h.at)}
              </WText>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
