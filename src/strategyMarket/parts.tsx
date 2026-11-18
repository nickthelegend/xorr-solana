/**
 * The Strategy Market's shared pieces (2026-11-18), in the purple theme: rows on the ground with a hairline under them,
 * filled chips, the lavender accent for what is chosen or good, and green/red only on a return.
 */
import React from 'react';
import { Image, View } from 'react-native';
import { assetGradient } from '@/design/gradients';
import { logoProps, perpLogoProps } from '@/data/useLogos';
import {
  AssetMark,
  MiniBadge,
  Press,
  Price,
  Tag,
  Text,
  colors,
  divider,
  pnlTone,
  radius,
  space,
} from '@/ui';
import type { BacktestReport, ListedStrategy, Luck, Metrics, Rules, Verdict } from './api';
import {
  VERDICT_LABEL,
  VERDICT_MEANING,
  daysLive,
  instrumentSymbol,
  plainPct,
  priceShort,
  ratio,
  returnPct,
  ruleChips,
} from './format';

const VERDICT_SKIN: Record<Verdict, { bg: string; fg: string }> = {
  robust: { bg: colors.accentBg, fg: colors.accent },
  fragile: { bg: colors.chip, fg: colors.ink70 },
  'likely luck': { bg: colors.warnBg, fg: colors.warn },
};

export function VerdictBadge({ verdict, small = true }: { verdict: Verdict | null | undefined; small?: boolean }) {
  if (!verdict) return <Tag label="Unscored" small={small} />;
  return <Tag label={VERDICT_LABEL[verdict]} small={small} colors={VERDICT_SKIN[verdict]} />;
}

/**
 * The verdict as a glass medallion (2026-11-19, ChatGPT, in the crests' style): a chrome check for robust, hairline
 * cracks for fragile, a horseshoe for likely luck (the Luck score panel already wears dice). It sits beside the verdict's words, never in place of them.
 */
const VERDICT_ART: Record<Verdict, number> = {
  robust: require('../../assets/art/icons/verdict-robust.png'),
  fragile: require('../../assets/art/icons/verdict-fragile.png'),
  'likely luck': require('../../assets/art/icons/verdict-luck.png'),
};

export function VerdictEmblem({ verdict, size = 52 }: { verdict: Verdict; size?: number }) {
  return (
    <Image
      source={VERDICT_ART[verdict]}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** The mark for what a strategy trades: the share's logo, the perp's coin, or SOL. */
export function InstrumentMark({
  label,
  kind,
  logos,
  size = 40,
}: {
  label: string;
  kind: ListedStrategy['instrument']['kind'];
  logos: Record<string, string | null>;
  size?: number;
}) {
  const symbol = instrumentSymbol(label, kind);
  const logo = kind === 'perp' ? perpLogoProps(logos, symbol) : logoProps(logos, symbol);
  return <AssetMark gradient={assetGradient(symbol)} {...logo} size={size} />;
}

/**
 * One listing, as Home's rows read (2026-11-19, mono-proto: Clashy v14's MarketRow inside Sanctum's lists): what it
 * trades, the title with its luck verdict as one small badge, one grey line (instrument, timeframe, how long it has been
 * live), and the forward return in green or red on the right with its price under it. The deflated Sharpe lives on
 * the strategy's page, not on every row.
 */
export function MarketRow({
  s,
  logos,
  onPress,
  last = false,
}: {
  s: ListedStrategy;
  logos: Record<string, string | null>;
  onPress: () => void;
  last?: boolean;
}) {
  const fwd = s.forward;
  const live = fwd.daysLive > 0;
  const age = !live ? 'not started' : fwd.daysLive < 1 ? '<1d live' : `${Math.floor(fwd.daysLive)}d live`;
  const tone = live ? pnlTone(fwd.returnPct, 1) : 'neutral';
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${s.title}. ${s.luck ? VERDICT_LABEL[s.luck.verdict] : 'Unscored'}. Forward ${returnPct(fwd.returnPct)}, ${daysLive(fwd.daysLive)}.`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68, paddingVertical: space.s10 }, last ? null : divider]}
    >
      <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={44} />
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {s.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          {s.luck ? <MiniBadge label={VERDICT_LABEL[s.luck.verdict]} tone={s.luck.verdict === 'likely luck' ? 'warn' : 'neutral'} /> : null}
          <Text variant="meta" numberOfLines={1} style={{ flex: 1 }}>
            {`${s.instrument.label} \u00B7 ${s.timeframe} \u00B7 ${age}`}
          </Text>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
        <Text
          variant="rowValue"
          color={tone === 'up' ? colors.up : tone === 'down' ? colors.down : colors.ink}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {live ? returnPct(fwd.returnPct) : '\u2014'}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {priceShort(s.price)}
        </Text>
      </View>
    </Press>
  );
}

/** The rules as filled chips, grouped by what each says. */
export function RuleChips({ rules }: { rules: Rules }) {
  const chips = ruleChips(rules);
  const groups: { key: 'trades' | 'when' | 'size' | 'exit'; label: string }[] = [
    { key: 'trades', label: 'Trades' },
    { key: 'when', label: 'Enters when' },
    { key: 'size', label: 'Size' },
    { key: 'exit', label: 'Exits' },
  ];
  return (
    <View style={{ gap: space.s12 }}>
      {groups.map((g) => {
        const these = chips.filter((c) => c.group === g.key);
        if (these.length === 0) return null;
        return (
          <View key={g.key} style={{ gap: space.s6 }}>
            <Text variant="eyebrowSm" color={colors.ink45}>
              {g.label}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
              {these.map((c) => (
                <View
                  key={c.text}
                  style={{
                    backgroundColor: colors.chip,
                    borderRadius: radius.full,
                    paddingHorizontal: space.s12,
                    paddingVertical: space.s6,
                  }}
                >
                  <Text variant="secondarySm" color={colors.ink}>
                    {c.text}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A label and a public figure on one line, a hairline under it. */
export function Fact({
  label,
  value,
  tone,
  last = false,
}: {
  label: string;
  value: string;
  tone?: 'up' | 'down' | 'neutral';
  last?: boolean;
}) {
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s12, minHeight: 44, paddingVertical: space.s8 },
        last ? null : divider,
      ]}
    >
      <Text variant="body" color={colors.ink55} numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {tone ? (
        <Price variant="rowPrimary" figure="market" tone={tone}>
          {value}
        </Price>
      ) : (
        <Text variant="rowPrimary" figure="market" numberOfLines={1}>
          {value}
        </Text>
      )}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 }}>
      <Text variant="cardTitleLg">{children}</Text>
      {right}
    </View>
  );
}

const ret = (n: number) => ({ value: returnPct(n), tone: pnlTone(n, 1) });

/**
 * The honest luck score, said for a person: the verdict, what it means, the server's own reason, and the walk-forward
 * numbers behind it (tuned on the first 70% of history, run on the last 30%).
 */
export function LuckPanel({ luck, walkForward }: { luck: Luck; walkForward?: BacktestReport['walkForward'] | null }) {
  const why = luck.why.replace('{n}', String(luck.variantsTried));
  return (
    <View style={{ gap: space.s12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <VerdictBadge verdict={luck.verdict} small={false} />
        <Text variant="secondarySm" color={colors.ink55} figure="market">
          Deflated Sharpe {ratio(luck.deflatedSharpe)}
        </Text>
      </View>
      <Text variant="body" color={colors.ink}>
        {VERDICT_MEANING[luck.verdict]}
      </Text>
      <Text variant="secondary" color={colors.ink55}>
        {why}
      </Text>
      <View>
        {walkForward ? (
          <>
            <Fact label="Tuned on the first 70%" {...ret(walkForward.inSample.totalReturnPct)} />
            <Fact label="Run on the last 30% (unseen)" {...ret(walkForward.outOfSample.totalReturnPct)} />
            <Fact label="As written, on the last 30%" {...ret(walkForward.outOfSampleAsWritten.totalReturnPct)} />
          </>
        ) : (
          <Fact label="Return on unseen history" {...ret(luck.oosReturn)} />
        )}
        <Fact label="Variants tried" value={String(luck.variantsTried)} />
        <Fact
          label="Sharpe luck alone could reach"
          value={ratio(luck.luckBenchmarkSharpe, 3)}
          last
        />
      </View>
    </View>
  );
}

/** A backtest's headline figures as facts. */
export function MetricFacts({ m }: { m: Metrics }) {
  return (
    <View>
      <Fact label="Total return" {...ret(m.totalReturnPct)} />
      <Fact label="Sharpe" value={ratio(m.sharpe)} />
      <Fact label="Max drawdown" value={plainPct(m.maxDrawdownPct)} />
      <Fact label="Win rate" value={`${plainPct(m.winRatePct, 0)} of ${m.trades} trade${m.trades === 1 ? '' : 's'}`} />
      <Fact label="Time in the market" value={plainPct(m.exposurePct, 0)} last />
    </View>
  );
}
