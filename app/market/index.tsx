/**
 * Strategy Market (2026-11-20, v10; 2026-11-22, v12): every listing as a ranked row on black — its live return beside
 * its backtest return, never one passed off as the other — with Sealed and Verified on Solana badges, the backtest's
 * equity as a sparkline, its profit factor and its max drawdown. Over the list, the market in counts
 * (`GET /market/strategies/stats`: backtests run, listed, robust, anchors on Solana). Ranked by the server's sorts
 * (`GET /market/strategies`), narrowed by what it trades, whether its record verifies, and the KPI filters in the
 * Filters sheet (min Sharpe, max drawdown, min trades, min win rate, sealed or open), which are the server's own query.
 *
 * "Verified on Solana" is earned per row: the app asks the verifier (`/verify`, which recomputes the hash chain and
 * reads the anchor back from the cluster) for each listing shown, and only a `verified` answer draws the badge.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import { Icon } from '@/design/Icon';
import {
  ChipTabs,
  EmptyLine,
  Fill,
  HeaderBar,
  InfoSheet,
  LoadingRows,
  NoticeRow,
  Press,
  Screen,
  Text,
  colors,
  divider,
  pnlTone,
  radius,
  signIn,
  size,
  space,
} from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { ListRise } from '@/ui/ListRise';
import {
  strategyMarket,
  type InstrumentKind,
  type ListedStrategy,
  type MarketFilters,
  type MarketSort,
  type MarketStats,
  type Verification,
} from '@/strategyMarket/api';
import { VERDICT_LABEL, instrumentSymbol, plainPct, priceShort, returnPct } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { FlexSpark } from '@/strategyMarket/charts';
import { FilterSheet, FiltersChip } from '@/strategyMarket/FilterSheet';
import { activeFilterCount, filterChips, filterKey, profitFactorText, withoutFilter } from '@/strategyMarket/report';

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: 'forward_return', label: 'Live return' },
  { value: 'sharpe', label: 'Sharpe' },
  { value: 'backtest_return', label: 'Backtest return' },
  { value: 'deflated_sharpe', label: 'Skill' },
  { value: 'win_rate', label: 'Win rate' },
  { value: 'profit_factor', label: 'Profit factor' },
  { value: 'drawdown', label: 'Smallest drop' },
  { value: 'subscribers', label: 'Most copied' },
  { value: 'days_live', label: 'Longest live' },
  { value: 'newest', label: 'Newest' },
];

/** What it trades, and whether its record verifies; the KPI floors and sealed or open live in the Filters sheet. */
type Filter = 'all' | InstrumentKind | 'verified';
const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'xstock', label: 'Stocks' },
  { value: 'perp', label: 'Perps' },
  { value: 'sol', label: 'SOL' },
  { value: 'verified', label: 'Verified' },
];
const KINDS: readonly string[] = ['xstock', 'perp', 'sol'];

const DEALER = require('../../assets/art/scenes/strategy-market.png');
const CANDLES = require('../../assets/art/strategy-candles.png');

type Proof = NonNullable<Verification['anchorState']> | 'broken' | 'unchecked';

/** The verifier's answer for each listing shown, asked once per listing. No answer yet means it is being checked. */
function useProofs(ids: readonly string[]): Record<string, Proof> {
  const [proofs, setProofs] = useState<Record<string, Proof>>({});
  const asked = useRef(new Set<string>());
  const key = ids.join(',');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    // Answers land whatever the list shows by then: a re-sort must not drop a check already in flight.
    for (const id of key ? key.split(',') : []) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      strategyMarket
        .verify(id)
        .then((v) => mounted.current && setProofs((p) => ({ ...p, [id]: !v.chain.ok ? 'broken' : (v.anchorState ?? (v.ok ? 'verified' : 'mismatch')) })))
        .catch(() => mounted.current && setProofs((p) => ({ ...p, [id]: 'unchecked' })));
    }
  }, [key]);
  return proofs;
}

export default function StrategyMarket() {
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [sort, setSort] = useState<MarketSort>('forward_return');
  const [filter, setFilter] = useState<Filter>('all');
  const [kpi, setKpi] = useState<MarketFilters>({});
  const [filtering, setFiltering] = useState(false);
  const kind = KINDS.includes(filter) ? (filter as InstrumentKind) : undefined;
  const list = useAsync(() => strategyMarket.list({ sort, kind, ...kpi }), [sort, kind, filterKey(kpi)]);
  useFreshOnReturn(list);
  const stats = useAsync(() => strategyMarket.stats(), []);
  useFreshOnReturn(stats);
  const all = list.data?.strategies ?? [];
  const proofs = useProofs(all.map((s) => s.id));
  const rows = all.filter((s) => (filter === 'verified' ? proofs[s.id] === 'verified' : true));
  const checking = filter === 'verified' && all.some((s) => proofs[s.id] === undefined);
  const logos = useLogos(all.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)));
  const [about, setAbout] = useState(false);
  const sell = () => (signedOut ? signIn() : router.push('/market/new'));
  const kpiCount = activeFilterCount(kpi);
  const narrowed = filter !== 'all' || kpiCount > 0;
  const clearAll = () => {
    setFilter('all');
    setKpi({});
  };

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter, gap: space.s8 }}>
        <HeaderBar
          onBack={goBack}
          title={
            <Text variant="title" numberOfLines={1}>
              Strategies
            </Text>
          }
          right={
            <View style={{ flexDirection: 'row', gap: space.s8 }}>
              <HeaderIcon name="document" label="About the Strategy Market" onPress={() => setAbout(true)} />
              <HeaderIcon name="assets" label="My strategies and copies" onPress={() => (signedOut ? signIn() : router.push('/market/me'))} />
              <HeaderIcon name="plus" label="Sell a strategy" onPress={sell} testID="market-new" />
            </View>
          }
        />
        <StatStrip stats={stats.data} failed={!!stats.error && !stats.data} />
        <ChipTabs testID="market-sorts" options={SORTS} value={sort} onChange={setSort} />
        <ChipTabs
          testID="market-filters"
          options={FILTERS}
          value={filter}
          onChange={setFilter}
          trailing={<FiltersChip count={kpiCount} onPress={() => setFiltering(true)} testID="market-filter-open" />}
        />
      </View>

      <Fill style={{ marginTop: space.s4 }}>
        {list.error && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s12 }}>
            <NoticeRow text={'Strategies didn’t load'} onAction={list.reload} />
          </View>
        ) : list.loading && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <LoadingRows count={5} height={84} />
          </View>
        ) : rows.length === 0 ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            {checking ? (
              <LoadingRows count={2} height={84} />
            ) : narrowed ? (
              <NoMatch
                listed={list.data?.listed}
                filters={kpi}
                kindLabel={filter !== 'all' ? FILTERS.find((f) => f.value === filter)?.label : undefined}
                onDrop={(k) => setKpi((f) => withoutFilter(f, k))}
                onDropKind={() => setFilter('all')}
                onClear={clearAll}
              />
            ) : (
              <EmptyLine title="No strategies listed yet" action="Sell one" onAction={sell} art={DEALER} />
            )}
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30 }}>
            {rows.map((s, i) => (
              <ListRise key={s.id} index={i}>
                <RankRow
                  s={s}
                  rank={i + 1}
                  logos={logos}
                  proof={proofs[s.id]}
                  last={i === rows.length - 1}
                  onPress={() => router.push({ pathname: '/market/[id]', params: { id: s.id } })}
                />
              </ListRise>
            ))}
          </ScrollView>
        )}
      </Fill>
      {filtering ? <FilterSheet filters={kpi} sort={sort} kind={kind} onApply={setKpi} onClose={() => setFiltering(false)} /> : null}
      {about ? (
        <InfoSheet
          title="Strategy Market"
          lines={[
            'Each listing trades on a hash-chained live record, anchored on Solana, scored for luck.',
            'Sealed listings show every trade, never the rules. Copy one with your own limits, or try it on your own numbers first.',
            'Creators set the price; XORR keeps a marketplace fee from it.',
            'Past performance says nothing about tomorrow.',
          ]}
          onClose={() => setAbout(false)}
        />
      ) : null}
    </Screen>
  );
}

/** The market in four counts, as the server holds them: what was tested, what is listed, what held up, what is on Solana. */
function StatStrip({ stats, failed }: { stats?: MarketStats; failed: boolean }) {
  if (failed) return null;
  const n = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US'));
  const items = [
    { label: 'Backtests', value: n(stats?.backtests), spoken: 'backtests run' },
    { label: 'Listed', value: n(stats?.listed), spoken: 'listed' },
    { label: 'Robust', value: n(stats?.verdicts.robust), spoken: 'robust' },
    { label: 'Solana anchors', value: n(stats?.anchors), spoken: 'records anchored on Solana' },
  ];
  return (
    <View
      testID="market-stats"
      accessible
      accessibilityLabel={stats ? items.map((i) => `${i.value} ${i.spoken}`).join(', ') : 'Market counts loading'}
      style={[{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: space.s4, paddingBottom: space.s10 }, divider]}
    >
      {items.map((i) => (
        <View key={i.label} style={{ gap: space.s2 }}>
          <Text variant="rowValue" color={stats ? colors.ink : colors.ink45}>
            {i.value}
          </Text>
          <Text variant="label" numberOfLines={1}>
            {i.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Nothing passes: what is on, each one droppable, how many are listed before any of it, and one way back to them all. */
function NoMatch({
  listed,
  filters,
  kindLabel,
  onDrop,
  onDropKind,
  onClear,
}: {
  listed?: number;
  filters: MarketFilters;
  kindLabel?: string;
  onDrop: (k: ReturnType<typeof filterChips>[number]['key']) => void;
  onDropKind: () => void;
  onClear: () => void;
}) {
  const chips = filterChips(filters);
  return (
    <View testID="market-no-match" style={{ gap: space.s4 }}>
      <EmptyLine
        title="No strategy matches these filters"
        line={listed !== undefined ? `${listed} listed in all · none pass every filter` : undefined}
        action="Clear filters"
        onAction={onClear}
        art={CANDLES}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
        {kindLabel ? <DropChip label={kindLabel} onPress={onDropKind} /> : null}
        {chips.map((c) => (
          <DropChip key={c.key} label={c.label} onPress={() => onDrop(c.key)} />
        ))}
      </View>
    </View>
  );
}

function DropChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Remove the filter ${label}`}
      hitHeight={size.hit}
      style={{ height: size.chipH, flexDirection: 'row', alignItems: 'center', gap: space.s6, paddingLeft: space.s12, paddingRight: space.s10, borderRadius: radius.tile, backgroundColor: colors.chip }}
    >
      <Text variant="pill">{label}</Text>
      <Icon name="close" size={12} color={colors.ink55} strokeWidth={2.4} />
    </Press>
  );
}

/**
 * One listing, ranked: rank, mark, title, its badges and facts, with live return over backtest return on the right;
 * under them the backtest in a line: its equity as a sparkline, its profit factor and its max drawdown.
 */
function RankRow({
  s,
  rank,
  logos,
  proof,
  last,
  onPress,
}: {
  s: ListedStrategy;
  rank: number;
  logos: Record<string, string | null>;
  proof?: Proof;
  last: boolean;
  onPress: () => void;
}) {
  const fwd = s.forward;
  const live = fwd.daysLive > 0;
  const liveTone = live ? pnlTone(fwd.returnPct, 1) : 'neutral';
  const b = s.backtest;
  const bt = b?.metrics.totalReturnPct;
  const pf = b ? profitFactorText(b.profitFactor, b.metrics.trades, true) : '—';
  const dd = b ? plainPct(b.metrics.maxDrawdownPct) : '—';
  const age = !live ? 'not started' : fwd.daysLive < 1 ? '<1d live' : `${Math.floor(fwd.daysLive)}d live`;
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Number ${rank}, ${s.title}. Live ${live ? returnPct(fwd.returnPct) : 'not started'}, backtest ${bt !== undefined ? returnPct(bt) : 'not run'}${b ? `, profit factor ${pf}, max drawdown ${dd}` : ''}. ${s.sealed ? 'Sealed.' : 'Open rules.'}${proof === 'verified' ? ' Verified on Solana.' : ''}`}
      style={[{ gap: space.s10, paddingVertical: space.s12 }, last ? null : divider]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <Text variant="label" color={rank <= 3 ? colors.ink : colors.ink45} style={{ width: 14, textAlign: 'center' }}>
          {String(rank)}
        </Text>
        <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={40} />
        <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
          <Text variant="rowTitle" numberOfLines={2}>
            {s.title}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {`${s.instrument.label} · ${age} · ${priceShort(s.price)}`}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.s4 }}>
            {s.sealed ? <Chip icon="key" label="Sealed" /> : <Chip label="Open" />}
            {proof === 'verified' ? <Chip icon="check" label="Verified on Solana" /> : null}
            {s.luck && proof !== 'verified' ? <Chip label={VERDICT_LABEL[s.luck.verdict]} warn={s.luck.verdict === 'likely luck'} /> : null}
          </View>
        </View>
        {/* Live over backtest, each named: the live record is the one that counts. */}
        <View style={{ gap: space.s6 }}>
          <Figure label="Live" value={live ? returnPct(fwd.returnPct) : '—'} tone={liveTone} strong />
          <Figure label="Backtest" value={bt !== undefined ? returnPct(bt) : '—'} tone={bt !== undefined ? pnlTone(bt, 1) : 'neutral'} />
        </View>
      </View>
      {/* The backtest in a line, under the title so the title keeps its width: its curve, profit factor and drawdown. */}
      {b ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, marginLeft: 64 }}>
          <FlexSpark values={b.spark} height={24} />
          <Figure label="PF" value={pf} tone="neutral" />
          <Figure label="Max DD" value={dd} tone="neutral" />
        </View>
      ) : null}
    </Press>
  );
}

function Figure({ label, value, tone, strong = false }: { label: string; value: string; tone: 'up' | 'down' | 'neutral'; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', gap: space.s6 }}>
      <Text variant="meta" color={colors.ink45}>
        {label}
      </Text>
      <Text
        variant={strong ? 'rowValue' : 'meta'}
        color={tone === 'up' ? colors.up : tone === 'down' ? colors.down : strong ? colors.ink : colors.ink55}
        style={{ fontVariant: ['tabular-nums'], minWidth: 54, textAlign: 'right' }}
      >
        {value}
      </Text>
    </View>
  );
}

function Chip({ label, icon, warn = false }: { label: string; icon?: 'key' | 'check'; warn?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s2,
        height: 20,
        paddingHorizontal: space.s6,
        borderRadius: radius.glyph,
        backgroundColor: warn ? colors.warnBg : colors.control,
      }}
    >
      {icon ? <Icon name={icon} size={10} color={colors.ink70} strokeWidth={2.4} /> : null}
      <Text variant="micro" color={warn ? colors.warn : colors.ink70} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
