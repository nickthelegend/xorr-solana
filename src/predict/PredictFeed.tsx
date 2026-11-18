/**
 * The Predict list in Polymarket's app layout (2026-11-18, `polymarket/appstore-02`, `-04`, `-07`), in XORR's theme:
 *
 *   - a rail of category tiles, icon over label, the selected one on the dark purple chip (Polymarket's Home · MLB · Pro);
 *   - one featured event on a filled card: its title, outcome count and venue, how far through its run it is as a
 *     progress line, and the glass dice art bleeding off the right edge (Polymarket's season banner);
 *   - "Trending": a sideways rail of small cards, each with its status line and the two leading outcomes;
 *   - then every event as a block: the title, its status line, up to three outcome rows (mark, name over a chance bar
 *     the width of its chance, the payout multiple, and the chance as a pill that opens the order), and a footer with
 *     the outcome count and volume.
 *
 * Every figure is the venue's: chances are its marks, volume is lifetime volume read from chain, and an outcome with no
 * image gets its initials, never a stand-in picture.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon, type IconName } from '@/design/Icon';
import { MiniBadge, Press, Text, colors, compactMoney, radius, size, space } from '@/ui';
import { PREDICT_VENUE_LABEL } from '@/trade/predictList';
import {
  CATEGORY_LABEL,
  chanceText,
  endsText,
  initials,
  payoutMultiple,
  type Outcome,
  type PredictEvent,
} from './events';

export type RailItem = { value: string; label: string; icon: IconName };

/** Polymarket's category row: a 44pt tile with the icon over a 12pt label; the chosen tile sits on the chip fill. */
export function CategoryRail({
  items,
  value,
  onChange,
  trailing,
}: {
  items: readonly RailItem[];
  value: string;
  onChange: (v: string) => void;
  trailing?: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} testID="predict-rail">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.s4, paddingRight: space.s8 }}
      >
        {items.map((it) => {
          const on = it.value === value;
          return (
            <Press
              key={it.value}
              testID={`predict-rail-${it.value}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={it.label}
              onPress={() => onChange(it.value)}
              style={{ width: 60, alignItems: 'center', gap: space.s4, paddingVertical: space.s4 }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: radius.tileSm,
                  // Polymarket: only the chosen category sits on a tile; the rest are bare icons.
                  backgroundColor: on ? colors.chip : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={it.icon} size={20} color={on ? colors.accent : colors.ink55} />
              </View>
              <Text variant="label" color={on ? colors.ink : colors.ink55} numberOfLines={1}>
                {it.label}
              </Text>
            </Press>
          );
        })}
      </ScrollView>
      {trailing ? (
        // Polymarket's divider before the filter button at the end of the row.
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingLeft: space.s8, alignSelf: 'stretch' }}>
          <View style={{ width: 1, height: 28, backgroundColor: colors.hairlineStrong }} />
          {trailing}
        </View>
      ) : null}
    </View>
  );
}

/**
 * An outcome's picture where the venue has one that loads, otherwise its initials on the theme's purple-grey chip
 * (`accent` marks the event's own mark and the leading outcome). Never a stand-in photo.
 */
export function OutcomeMark({
  name,
  image,
  size: s = 28,
  accent = false,
}: {
  name: string;
  image?: string | null;
  size?: number;
  accent?: boolean;
}) {
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: s >= 36 ? radius.square : s / 2,
        overflow: 'hidden',
        backgroundColor: accent ? colors.accentBg : colors.chip,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {image ? (
        <Image source={{ uri: image }} style={{ width: s, height: s }} contentFit="cover" />
      ) : (
        <Text variant={s >= 36 ? 'pill' : 'label'} color={accent ? colors.accent : colors.ink70} style={{ letterSpacing: 0 }}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

const CATEGORY_ICON: Record<string, IconName> = {
  politics: 'users',
  sports: 'target',
  crypto: 'candles',
  culture: 'sparkle',
  economics: 'pie',
  tech: 'device',
  esports: 'target',
};

/** An event's mark: the venue's image where one loads, else its category's icon on the lavender tint. */
export function EventMark({ event, size: s = 40 }: { event: Pick<PredictEvent, 'image' | 'category' | 'title'>; size?: number }) {
  if (event.image) return <OutcomeMark name={event.title} image={event.image} size={s} />;
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: radius.square,
        backgroundColor: colors.accentBg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={(event.category && CATEGORY_ICON[event.category]) || 'compass'} size={Math.round(s * 0.5)} color={colors.accent} />
    </View>
  );
}

/** "Politics · Triad · Ends 4 Oct 2027", the status line under a title. */
export function statusLine(e: Pick<PredictEvent, 'category' | 'venue' | 'endTs'>): string {
  return [
    e.category ? CATEGORY_LABEL[e.category] : null,
    e.venue ? (PREDICT_VENUE_LABEL[e.venue] ?? e.venue) : null,
    endsText(e.endTs),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The featured event (Polymarket's season card) in Clashy v14's finish: the one card surface, the event's category
 * icon in a 44pt circle, its title, its leader, and how far through its run it is. No art in the card (v14 rule 3).
 */
export function FeaturedEvent({ event, onOpen }: { event: PredictEvent; onOpen: () => void }) {
  const lead = event.outcomes[0];
  return (
    <Press
      testID="predict-featured"
      accessibilityRole="button"
      accessibilityLabel={`Open ${event.title}`}
      onPress={onOpen}
      style={{ borderRadius: radius.note, backgroundColor: colors.surfaceAlt, padding: space.s16, gap: space.s12 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.control,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={(event.category && CATEGORY_ICON[event.category]) || 'compass'} size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" numberOfLines={1}>
            {[event.category ? CATEGORY_LABEL[event.category] : null, event.trending ? 'Trending' : null, PREDICT_VENUE_LABEL[event.venue ?? ''] ?? null]
              .filter(Boolean)
              .join(' \u00B7 ')}
          </Text>
          <Text variant="section" numberOfLines={2}>
            {event.title}
          </Text>
        </View>
      </View>
      {lead && !event.binary ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s8 }}>
          <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
            {lead.label}
          </Text>
          <Text variant="rowValue" figure="market">
            {chanceText(lead.chance)}
          </Text>
        </View>
      ) : null}
      {lead && !event.binary && lead.chance != null ? (
        // The leader's chance as a bar under its row, in the same lavender as the rest of the page's one accent.
        <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.control }}>
          <View style={{ width: `${Math.max(2, Math.min(100, lead.chance))}%`, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />
        </View>
      ) : null}
      <Text variant="meta" numberOfLines={1}>
        {[
          event.binary ? null : `${event.size} outcomes`,
          event.volumeUsd != null ? `${compactMoney(event.volumeUsd)} vol` : null,
          endsText(event.endTs),
        ]
          .filter(Boolean)
          .join(' \u00B7 ')}
      </Text>
    </Press>
  );
}

/** One small card on the Trending rail: the status line, then the two leading outcomes with their chances. */
export function TrendingCard({ event, onOpen }: { event: PredictEvent; onOpen: () => void }) {
  const rows = event.outcomes.slice(0, 2);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`Open ${event.title}`}
      onPress={onOpen}
      style={{
        width: 212,
        borderRadius: radius.tile,
        backgroundColor: colors.surfaceAlt,
        padding: space.s12,
        gap: space.s8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: event.tradable ? colors.accent : colors.ink30 }} />
        <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
          {endsText(event.endTs) ?? 'Open'}
        </Text>
        <Text variant="label" numberOfLines={1}>
          {event.category ? CATEGORY_LABEL[event.category] : (PREDICT_VENUE_LABEL[event.venue ?? ''] ?? '')}
        </Text>
      </View>
      <Text variant="pill" numberOfLines={1}>
        {event.title}
      </Text>
      {rows.map((o, i) => (
        <View key={`${o.row.market}:${o.side}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          {!event.binary && o.row.image ? <OutcomeMark name={o.label} image={o.row.image} size={22} /> : null}
          <Text variant="meta" color={colors.ink} numberOfLines={1} style={{ flex: 1 }}>
            {o.label}
          </Text>
          <Text variant="pill" color={event.binary ? outcomeTone(o, i === 0).text : colors.ink} figure="market">
            {chanceText(o.chance)}
          </Text>
        </View>
      ))}
    </Press>
  );
}

/**
 * One event as Polymarket lists it: the title and status line, up to three outcome rows, and the footer. The chance
 * pill buys that outcome (Yes on a candidate, the side itself on a binary market); the rest of the row opens its page.
 */
export function EventBlock({
  event,
  onOpen,
  onBuy,
}: {
  event: PredictEvent;
  onOpen: (o: Outcome) => void;
  onBuy: (o: Outcome) => void;
}) {
  const rows = event.outcomes.slice(0, event.binary ? 2 : 3);
  const more = event.binary ? 0 : event.size - rows.length;
  return (
    <View testID="predict-event" style={{ paddingVertical: space.s14, gap: space.s10, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
      <Press
        testID="trade-asset-row"
        accessibilityRole="button"
        accessibilityLabel={`Open ${event.title}`}
        onPress={() => onOpen(event.outcomes[0]!)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
      >
        <EventMark event={event} />
        <View style={{ flex: 1, gap: space.s2 }}>
          <Text variant="rowTitle" numberOfLines={2}>
            {event.title}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
            {event.trending ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} /> : null}
            <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
              {statusLine(event)}
            </Text>
            {event.readOnly ? <MiniBadge label="View only" /> : !event.tradable ? <MiniBadge label="Closed" /> : null}
          </View>
        </View>
      </Press>
      <View>
        {rows.map((o, i) => (
          <OutcomeRow
            key={`${o.row.market}:${o.side}`}
            outcome={o}
            lead={i === 0}
            image={event.binary ? null : o.row.image}
            readOnly={event.readOnly}
            onOpen={() => onOpen(o)}
            onBuy={() => onBuy(o)}
          />
        ))}
      </View>
      <Press
        accessibilityRole="button"
        accessibilityLabel={more > 0 ? `See all ${event.size} outcomes` : `Open ${event.title}`}
        onPress={() => onOpen(event.outcomes[0]!)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6, minHeight: 24 }}
      >
        <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
          {event.readOnly
            ? 'Trades on world.xyz'
            : [
                event.binary ? null : `${event.size} ${event.size === 1 ? 'outcome' : 'outcomes'}`,
                event.volumeUsd != null ? `${compactMoney(event.volumeUsd)} vol` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Open the market'}
        </Text>
        {more > 0 ? (
          <Text variant="label" color={colors.ink}>
            {`See all ${event.size}`}
          </Text>
        ) : null}
        <Icon name="chevron" size={12} color={colors.ink55} />
      </Press>
    </View>
  );
}

/**
 * An outcome's colours: Yes green and No red on a binary market (the founder's rule, 2026-11-18); on an event with
 * several outcomes the leader is white with black words (v14's selected item) and the rest are grey.
 */
export function outcomeTone(o: Outcome, lead: boolean): { fill: string; ink: string; bar: string; text: string } {
  if (!o.row.event) {
    return o.side === 'yes'
      ? { fill: colors.up, ink: colors.upInk, bar: colors.up, text: colors.up }
      : { fill: colors.down, ink: colors.ink, bar: colors.down, text: colors.down };
  }
  return lead
    ? { fill: colors.ink, ink: colors.bg, bar: colors.ink, text: colors.ink }
    : { fill: colors.control, ink: colors.ink, bar: colors.ink30, text: colors.ink };
}

/** What a chance pill buys: the side itself on a binary market, Yes on a candidate. */
const buyName = (o: Outcome) => (o.row.event ? `Yes on ${o.label}` : o.label);

/** Polymarket's outcome row: mark, the name over a bar as wide as its chance, the payout multiple, and the chance pill. */
function OutcomeRow({
  outcome,
  lead,
  image,
  readOnly,
  onOpen,
  onBuy,
}: {
  outcome: Outcome;
  lead: boolean;
  image: string | null | undefined;
  readOnly: boolean;
  onOpen: () => void;
  onBuy: () => void;
}) {
  const chance = outcome.chance;
  const multiple = payoutMultiple(chance);
  const tone = outcomeTone(outcome, lead);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 50 }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${outcome.label}, ${chanceText(chance)} chance`}
        onPress={onOpen}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: size.hit }}
      >
        {image ? <OutcomeMark name={outcome.label} image={image} size={28} /> : null}
        <View style={{ flex: 1, gap: space.s4 }}>
          <Text variant="body" numberOfLines={1}>
            {outcome.label}
          </Text>
          <View style={{ height: 2, borderRadius: 1, backgroundColor: colors.hairlineStrong }}>
            {chance != null ? (
              <View
                style={{
                  width: `${Math.max(2, Math.min(100, chance))}%`,
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: tone.bar,
                }}
              />
            ) : null}
          </View>
        </View>
        {multiple && !readOnly ? (
          <Text variant="label" figure="market">
            {multiple}
          </Text>
        ) : null}
      </Press>
      {readOnly || chance == null ? (
        <Text variant="pill" color={colors.ink55} style={{ width: 64, textAlign: 'center' }}>
          {chanceText(chance)}
        </Text>
      ) : (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Buy ${buyName(outcome)} at ${chanceText(chance)}`}
          disabled={!outcome.row.tradable}
          onPress={onBuy}
          hitHeight={size.hit}
          style={{
            width: 64,
            height: 32,
            borderRadius: radius.square,
            backgroundColor: tone.fill,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: outcome.row.tradable ? 1 : 0.45,
          }}
        >
          <Text variant="pill" color={tone.ink} figure="market">
            {chanceText(chance)}
          </Text>
        </Press>
      )}
    </View>
  );
}
