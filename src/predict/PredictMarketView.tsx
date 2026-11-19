/**
 * The prediction market page's top half in Polymarket's live-market layout (2026-11-18, `polymarket/appstore-07` and
 * `-05`), in XORR's theme. Top to bottom:
 *
 *   1. the status line: a dot (lavender while it trades) and category · venue · end date;
 *   2. the title: the event's ("2026 Brazil Presidential Election") or the market's own question;
 *   3. the two outcomes the chart draws, as Polymarket's participant rows: mark, name, chance;
 *   4. the chance chart, each line ending in its name and chance (Triad, read from its fills on chain);
 *   5. the XORR mark at the left and the range tabs at the right (Polymarket's watermark and All · Game · Live);
 *   6. the conversation card (Polymarket's live chat), here the XORR agent with the question already written;
 *   7. every outcome of the event, with its chance and Yes / No, so another candidate is one tap away.
 *
 * The order book, Rules / Activity and the dock stay on the page below this.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { Icon } from '@/design/Icon';
import { MiniBadge, Press, Text, colors, compactMoney, radius, size, space } from '@/ui';
import { XorrLogo } from '@/ui/XorrLogo';
import { PREDICT_VENUE_LABEL } from '@/trade/predictList';
import type { Snapshot } from '@/trade/assetData';
import { ChanceChart, type ChanceLine } from './ChanceChart';
import { CATEGORY_LABEL, chanceText, endsText } from './events';
import { HISTORY_WINDOWS, useChanceHistory, type HistoryWindow } from './history';
import { OutcomeMark } from './PredictFeed';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

const AGENT_ART = require('../../assets/art/agent-avatar.png');

type Predict = NonNullable<Snapshot['predict']>;
type Shown = { market: string; label: string; chance: number | null; image: string | null; volumeUsd: number | null; lead: boolean };

export function PredictMarketView({
  data,
  venue,
  market,
  onOpenOutcome,
}: {
  data: Snapshot;
  venue: string;
  market: string;
  /** Another outcome of the same event: open its page, with the order already open when a side was tapped. */
  onOpenOutcome: (market: string, title: string, side?: 'yes' | 'no') => void;
}) {
  const p: Predict = data.predict ?? { outcomes: [] };
  const [window, setWindow] = useState<HistoryWindow>('all');
  const grouped = p.outcomes.length > 1;
  const yesLabel = p.yesLabel ?? 'Yes',
    noLabel = p.noLabel ?? 'No';
  const own = p.outcomes.find((o) => o.market === market);
  // The chart's second line: the event's likeliest other outcome, or the No side of a binary market.
  const rival = grouped
    ? [...p.outcomes].filter((o) => o.market !== market && o.tradable).sort((a, b) => (b.yesCents ?? -1) - (a.yesCents ?? -1))[0]
    : undefined;
  const picks: Shown[] = grouped
    ? [
        { market, label: data.asset.name, chance: data.yes ?? null, image: own?.image ?? null, volumeUsd: own?.volumeUsd ?? null, lead: true },
        ...(rival
          ? [{ market: rival.market, label: rival.title, chance: rival.yesCents, image: rival.image, volumeUsd: rival.volumeUsd, lead: false }]
          : []),
      ]
    : [
        { market, label: yesLabel, chance: data.yes ?? null, image: null, volumeUsd: null, lead: true },
        { market, label: noLabel, chance: data.no ?? null, image: null, volumeUsd: null, lead: false },
      ];
  const charted = venue === 'triad';
  const history = useChanceHistory(charted ? venue : '', [...new Set(picks.map((x) => x.market))], window);
  const lines: ChanceLine[] = picks.map((x, i) => {
    const marks = history.data?.series[x.market]?.marks ?? [];
    // A binary market's No line is its Yes marks mirrored: the two sides of one price.
    const drawn = !grouped && i === 1 ? marks.map(([t, c]) => [t, 100 - c] as const) : marks;
    // Binary: Yes green, No red (the founder's rule); an event's lines stay black and grey.
    const color = grouped ? undefined : i === 0 ? colors.up : colors.down;
    return { key: `${x.market}:${i}`, label: x.label, marks: drawn, current: x.chance, lead: x.lead, ...(color ? { color } : {}) };
  });
  const series = history.data ? picks.map((x) => history.data!.series[x.market]) : [];
  const reading =
    history.data && (history.data.pending.length || series.some((s) => s && !s.complete))
      ? { examined: Math.max(0, ...series.map((s) => s?.examined ?? 0)) }
      : history.loading
        ? { examined: 0 }
        : null;
  const ask = useChatDrawer((s) => s.ask);
  const question = grouped ? `${data.asset.name} in "${p.eventTitle ?? data.asset.name}"` : `"${data.asset.name}"`;

  return (
    <View style={{ gap: space.s14 }}>
      {/* 1–2: the status line over the title. Each block arrives in reading order (`<Rise>`); nothing else changes. */}
      <Rise index={0} style={{ gap: space.s6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, flexWrap: 'wrap' }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: data.tradable ? colors.accent : colors.ink30 }} />
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {[
              p.category ? CATEGORY_LABEL[p.category] : null,
              PREDICT_VENUE_LABEL[venue] ?? venue,
              data.resolved ? 'Resolved' : (endsText(p.endTs ?? null) ?? data.stat),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {data.asset.cluster === 'devnet' ? <MiniBadge label="Devnet" tone="warn" /> : null}
          {venue === 'world' ? <MiniBadge label="View only" /> : !data.tradable ? <MiniBadge label="Closed" /> : null}
        </View>
        <Text variant="title">{grouped ? (p.eventTitle ?? data.asset.name) : data.asset.name}</Text>
        {p.volumeUsd != null ? (
          <Text variant="meta">{`${compactMoney(p.volumeUsd)} vol${grouped ? ` · ${p.outcomes.length} outcomes` : ''}`}</Text>
        ) : null}
      </Rise>

      {/* 3: Polymarket's participant rows, here the two outcomes the chart draws. */}
      {venue === 'world' ? null : (
        <Rise index={1}>
          {picks.map((x) => (
            <View key={`${x.market}:${x.label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 40 }}>
              {x.image ? <OutcomeMark name={x.label} image={x.image} size={26} /> : (
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: grouped ? (x.lead ? colors.accent : colors.ink30) : x.lead ? colors.up : colors.down }} />
              )}
              <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                {x.label}
              </Text>
              {grouped && x.volumeUsd != null ? <Text variant="label">{`${compactMoney(x.volumeUsd)} vol`}</Text> : null}
              <Text variant="rowValue" color={grouped ? colors.ink : x.lead ? colors.up : colors.down} figure="market" style={{ minWidth: 48, textAlign: 'right' }}>
                {chanceText(x.chance)}
              </Text>
            </View>
          ))}
        </Rise>
      )}

      {/* 4–5: the chart, then the watermark and the range tabs. */}
      {charted ? (
        <Rise index={2} style={{ gap: space.s8 }}>
          {history.error && !history.data ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel="Read the chance history again"
              onPress={history.reload}
              style={{ height: 196, borderRadius: radius.tile, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', gap: space.s4 }}
            >
              <Text variant="body">{'The chance history didn’t load'}</Text>
              <Text variant="meta" color={colors.accent}>
                Try again
              </Text>
            </Press>
          ) : (
            <ChanceChart lines={lines} reading={reading} />
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, flex: 1, opacity: 0.55 }}>
              <XorrLogo size={16} />
              <Text variant="label">XORR</Text>
            </View>
            {/* Polymarket's range row (All · Game · Live): plain words, the chosen one in white. */}
            <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: space.s16 }}>
              {HISTORY_WINDOWS.map((w) => (
                <Press
                  key={w.value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: w.value === window }}
                  accessibilityLabel={`Show ${w.label}`}
                  hitHeight={size.hit}
                  onPress={() => setWindow(w.value)}
                >
                  <Text variant="pill" color={w.value === window ? colors.ink : colors.ink55}>
                    {w.label}
                  </Text>
                </Press>
              ))}
            </View>
          </View>
          {reading ? null : <Text variant="label">Marks after sampled fills, read from Triad on Solana</Text>}
        </Rise>
      ) : null}

      {/* 6: Polymarket's chat card, as a question to the XORR agent. */}
      <Rise index={3}>
        <Press
          testID="predict-ask-agent"
          accessibilityRole="button"
          accessibilityLabel="Ask the XORR agent about this market"
          onPress={() => ask(DEFAULT_AGENT.name, `What could move ${question}?`)}
          style={{ borderRadius: radius.tile, backgroundColor: colors.surfaceAlt, padding: space.s12, gap: space.s10 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="meta" color={colors.ink} style={{ flex: 1 }}>
              Ask the XORR agent
            </Text>
            <Icon name="chat" size={16} color={colors.ink55} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
            <Image source={AGENT_ART} style={{ width: 28, height: 28, borderRadius: 14 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text variant="meta" color={colors.ink} numberOfLines={2}>
                {`What could move ${question}?`}
              </Text>
            </View>
            <View
              style={{
                height: 28,
                paddingHorizontal: space.s10,
                borderRadius: radius.full,
                backgroundColor: colors.accentBg,
                justifyContent: 'center',
              }}
            >
              <Text variant="label" color={colors.accent}>
                Ask
              </Text>
            </View>
          </View>
        </Press>
      </Rise>

      {/* 7: every outcome of the event, likeliest first. */}
      {grouped ? (
        <View>
          <Rise index={4}>
            <Text variant="section" style={{ paddingBottom: space.s4 }}>
              Outcomes
            </Text>
          </Rise>
          {[...p.outcomes]
            .sort((a, b) => (b.yesCents ?? -1) - (a.yesCents ?? -1))
            .map((o, i) => {
              const here = o.market === market;
              return (
                <ListRise
                  key={o.market}
                  index={i}
                  from={4}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: size.row, borderBottomWidth: 1, borderBottomColor: colors.hairline }}
                >
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${o.title}`}
                    onPress={() => (here ? undefined : onOpenOutcome(o.market, o.title))}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: size.hit }}
                  >
                    {o.image ? <OutcomeMark name={o.title} image={o.image} size={30} /> : null}
                    <View style={{ flex: 1 }}>
                      <Text variant="body" numberOfLines={1} color={colors.ink}>
                        {o.title}
                      </Text>
                      <Text variant="label" numberOfLines={1}>
                        {here ? 'This market' : o.volumeUsd != null ? `${compactMoney(o.volumeUsd)} vol` : ' '}
                      </Text>
                    </View>
                    <Text variant="rowValue" figure="market">
                      {chanceText(o.yesCents)}
                    </Text>
                  </Press>
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`Buy Yes on ${o.title}`}
                    disabled={!o.tradable}
                    onPress={() => onOpenOutcome(o.market, o.title, 'yes')}
                    hitHeight={size.hit}
                    style={{ width: 52, height: 30, borderRadius: radius.square, backgroundColor: colors.upBg, alignItems: 'center', justifyContent: 'center', opacity: o.tradable ? 1 : 0.45 }}
                  >
                    <Text variant="label" color={colors.up}>
                      Yes
                    </Text>
                  </Press>
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`Buy No on ${o.title}`}
                    disabled={!o.tradable}
                    onPress={() => onOpenOutcome(o.market, o.title, 'no')}
                    hitHeight={size.hit}
                    style={{ width: 52, height: 30, borderRadius: radius.square, backgroundColor: colors.downBg, alignItems: 'center', justifyContent: 'center', opacity: o.tradable ? 1 : 0.45 }}
                  >
                    <Text variant="label" color={colors.down}>
                      No
                    </Text>
                  </Press>
                </ListRise>
              );
            })}
        </View>
      ) : null}
    </View>
  );
}
