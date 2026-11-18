/**
 * The chance chart on the prediction market page (2026-11-18), Polymarket's live-market chart (`polymarket/appstore-07`):
 * one line per outcome, each ending in a dot with a soft halo, and the outcome's name over its chance in the line's own
 * colour in a column right of the dot. XORR's theme: the outcome this page trades is lavender, the other is white.
 *
 * Lines are steps (`chanceGeometry.ts`): a venue's mark holds until the next fill. A line still being read from chain shows
 * how far the read has got instead of a guess.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scrubTime } from '@/ui/charts/scrub';
import { useMeasuredBox } from '@/ui/charts/useMeasuredBox';
import { Text, alpha, colors, radius, space } from '@/ui';
import { chanceText } from './events';
import { chanceAt, chartDomain, placeLabels, seriesToNow, stepPath, yOf, type Mark } from './chanceGeometry';

export type ChanceLine = {
  key: string;
  label: string;
  marks: readonly Mark[];
  /** The live chance now, which ends the line. */
  current: number | null;
  lead: boolean;
  /** The line's own colour (Yes green, No red on a binary market); the lead / second inks otherwise. */
  color?: string;
};

const HEIGHT = 196;
const LABEL_W = 112;
const LABEL_H = 46;
const PAD_Y = 10;

export function ChanceChart({
  lines,
  reading,
  nowSec: nowProp,
}: {
  lines: readonly ChanceLine[];
  /** Transactions read so far while the history is still being read, for the placeholder. */
  reading?: { examined: number } | null;
  nowSec?: number;
}) {
  const [box, onLayout] = useMeasuredBox();
  // The line ends at the moment this chart first drew; a fresh answer from the server redraws it.
  const [drawnAt] = React.useState(() => Math.floor(Date.now() / 1000));
  const nowSec = nowProp ?? drawnAt;
  const series = lines.map((l) => seriesToNow(l.marks, l.current, nowSec));
  const domain = chartDomain(series.filter((s) => s.length >= 2));
  const plotW = Math.max(0, box.width - LABEL_W - space.s12);
  const plotH = HEIGHT - PAD_Y * 2;
  const tone = (l: ChanceLine) => l.color ?? (l.lead ? colors.accent : colors.ink);
  const drawn = domain && plotW > 0;
  /*
   * The scrub (2026-11-19, Nick: every chart is interactive): a sideways drag puts a hairline under the finger, a dot on
   * each line and the chances at that moment in the label column, with the time over the chart. The chart's own look is
   * unchanged until a finger is on it.
   */
  const [scrubX, setScrubX] = React.useState<number | null>(null);
  const scrubT = drawn && scrubX !== null ? domain.t0 + (scrubX / plotW) * (domain.t1 - domain.t0) : null;
  const values = series.map((s, i) => (scrubT === null ? lines[i]!.current : chanceAt(s, scrubT)));
  const ends = drawn
    ? series.map((s, i) => PAD_Y + yOf(scrubT === null ? s.at(-1)![1] : (values[i] ?? s.at(-1)![1]), domain, plotH))
    : [];
  const tops = drawn ? placeLabels(ends, LABEL_H, HEIGHT) : [];
  const clampX = (x: number) => Math.max(0, Math.min(plotW, x));
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(!!drawn)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .shouldCancelWhenOutside(false)
    .onStart((e) => setScrubX(clampX(e.x)))
    .onUpdate((e) => setScrubX(clampX(e.x)))
    .onFinalize(() => setScrubX(null));

  return (
    <View
      testID="predict-chart"
      onLayout={onLayout}
      style={{ height: HEIGHT }}
      accessibilityLabel={lines.map((l) => `${l.label} ${chanceText(l.current)}`).join(', ')}
    >
      {drawn ? (
        <GestureDetector gesture={pan} touchAction="pan-y">
          <View style={{ flex: 1 }}>
          <Svg width={plotW + 12} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
            {/* The second line first, so the traded outcome's line draws over it where they cross. */}
            {[...lines.keys()]
              .sort((a, b) => Number(lines[a]!.lead) - Number(lines[b]!.lead))
              .map((i) => {
                const s = series[i]!;
                if (s.length < 2) return null;
                const l = lines[i]!;
                const end = s.at(-1)!;
                const ex = plotW,
                  ey = PAD_Y + yOf(end[1], domain, plotH);
                return (
                  <React.Fragment key={l.key}>
                    <Path
                      d={stepPath(s, domain, plotW, plotH)}
                      transform={`translate(0 ${PAD_Y})`}
                      fill="none"
                      stroke={tone(l)}
                      strokeOpacity={l.lead || l.color ? 1 : 0.4}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                    {scrubX === null ? (
                      <>
                        <Circle cx={ex} cy={ey} r={9} fill={alpha(tone(l), 0.16)} />
                        <Circle cx={ex} cy={ey} r={4} fill={tone(l)} />
                      </>
                    ) : values[i] != null ? (
                      <Circle cx={scrubX} cy={PAD_Y + yOf(values[i]!, domain, plotH)} r={4} fill={tone(l)} />
                    ) : null}
                  </React.Fragment>
                );
              })}
            {scrubX !== null ? <Line x1={scrubX} x2={scrubX} y1={0} y2={HEIGHT} stroke={colors.ink40} strokeWidth={1} /> : null}
          </Svg>
          {scrubX !== null && scrubT !== null ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -2,
                ...(scrubX > plotW / 2 ? { right: box.width - scrubX + 6 } : { left: scrubX + 6 }),
              }}
            >
              <Text variant="label" color={colors.ink55}>
                {scrubTime(scrubT * 1000, (domain.t1 - domain.t0) * 1000)}
              </Text>
            </View>
          ) : null}
          {lines.map((l, i) => (
            <View
              key={l.key}
              style={{ position: 'absolute', left: plotW + space.s12 + 4, width: LABEL_W, top: tops[i] ?? 0, height: LABEL_H }}
            >
              <Text variant="label" color={l.color ?? (l.lead ? colors.accent : colors.ink55)} numberOfLines={1}>
                {l.label}
              </Text>
              <Text variant="title" color={l.color ?? (l.lead ? colors.accent : colors.ink55)} figure="market" numberOfLines={1}>
                {chanceText(values[i] ?? null)}
              </Text>
            </View>
          ))}
          </View>
        </GestureDetector>
      ) : (
        <View
          style={{
            flex: 1,
            borderRadius: radius.tile,
            backgroundColor: colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: space.s24,
            gap: space.s4,
          }}
        >
          <Text variant="body" style={{ textAlign: 'center' }}>
            {reading ? 'Reading this market’s fills from Solana' : 'No fills recorded on chain yet'}
          </Text>
          <Text variant="meta" style={{ textAlign: 'center' }}>
            {reading
              ? `${reading.examined} transactions read so far. The chart draws once its first fills are in.`
              : 'The chance shown is the venue’s current mark.'}
          </Text>
        </View>
      )}
    </View>
  );
}
