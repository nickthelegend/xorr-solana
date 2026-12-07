/**
 * The Strategy Market list's KPI filters (2026-11-22): a chip that says how many are on, and the sheet that sets them.
 *
 * Each filter is a row of presets (a phone picks, it does not type): minimum Sharpe, maximum drawdown, minimum trades,
 * minimum win rate, sealed or open rules. They are the server's own query (`GET /market/strategies?minSharpe=…`), so
 * the sheet's button counts the listings that pass before anything is applied, with the same read the list makes.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useAsync } from '@/data/useAsync';
import { Icon } from '@/design/Icon';
import { Button, Press, Sheet, Text, colors, radius, size, space } from '@/ui';
import { strategyMarket, type InstrumentKind, type MarketFilters, type MarketSort } from './api';
import { ratio } from './format';
import { PillChoices } from './flow';
import { FILTER_PRESETS, activeFilterCount, filterKey } from './report';

/** "Filters", with the count of those on in a lavender dot: the one active-state colour the theme has. */
export function FiltersChip({ count, onPress, testID }: { count: number; onPress: () => void; testID?: string }) {
  return (
    <Press
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `Filters, ${count} on` : 'Filters'}
      hitHeight={size.chipH}
      style={{
        height: size.chipH,
        paddingLeft: space.s10,
        paddingRight: count ? space.s6 : space.s12,
        borderRadius: radius.tile,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s6,
        backgroundColor: colors.chip,
      }}
    >
      <Icon name="sort" size={14} color={colors.ink} strokeWidth={2.2} />
      <Text variant="pill">Filters</Text>
      {count ? (
        <View style={{ minWidth: 20, height: 20, paddingHorizontal: space.s4, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="pill" color={colors.accentInk}>
            {String(count)}
          </Text>
        </View>
      ) : null}
    </Press>
  );
}

type Rules = 'any' | 'sealed' | 'open';

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.s10 }}>
      <Text variant="rowTitle">{title}</Text>
      {children}
    </View>
  );
}

const any = <T,>(values: readonly T[], label: (v: T) => string) => [{ value: null as T | null, label: 'Any' }, ...values.map((v) => ({ value: v as T | null, label: label(v) }))];

export function FilterSheet({
  filters,
  sort,
  kind,
  onApply,
  onClose,
}: {
  filters: MarketFilters;
  sort: MarketSort;
  kind?: InstrumentKind;
  onApply: (f: MarketFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<MarketFilters>(filters);
  // The same read the list makes, one row long: its `total` is how many listings pass these filters.
  const count = useAsync(() => strategyMarket.list({ sort, kind, ...draft, limit: 1 }), [sort, kind, filterKey(draft)]);
  const set = <K extends keyof MarketFilters>(k: K, v: MarketFilters[K] | null) =>
    setDraft((d) => {
      const next = { ...d };
      if (v === null || v === undefined) delete next[k];
      else next[k] = v;
      return next;
    });
  const rules: Rules = draft.sealed === undefined ? 'any' : draft.sealed ? 'sealed' : 'open';
  const total = count.data?.total;
  const n = activeFilterCount(draft);

  return (
    <Sheet
      title="Filters"
      subtitle="On the backtest"
      onClose={onClose}
      testID="market-filter-sheet"
      contentStyle={{ gap: space.s22 }}
      footer={
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <Button style={{ flex: 1 }} label="Clear" variant="secondary" disabled={n === 0} onPress={() => setDraft({})} testID="market-filter-clear" />
          <Button
            style={{ flex: 1.6 }}
            label={
              count.error && !count.data
                ? 'Show results'
                : total === undefined
                  ? 'Counting'
                  : total === 0
                    ? 'No strategy matches'
                    : `Show ${total} strateg${total === 1 ? 'y' : 'ies'}`
            }
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            testID="market-filter-apply"
          />
        </View>
      }
    >
      <Group title="Min Sharpe">
        <PillChoices
          label="Minimum Sharpe"
          options={any(FILTER_PRESETS.minSharpe, (v) => ratio(v, v % 1 ? 1 : 0))}
          value={draft.minSharpe ?? null}
          onChange={(v) => set('minSharpe', v)}
        />
      </Group>
      <Group title="Max drawdown">
        <PillChoices label="Maximum drawdown" options={any(FILTER_PRESETS.maxDrawdown, (v) => `${v}%`)} value={draft.maxDrawdown ?? null} onChange={(v) => set('maxDrawdown', v)} />
      </Group>
      <Group title="Min trades">
        <PillChoices label="Minimum trades" options={any(FILTER_PRESETS.minTrades, (v) => `${v}+`)} value={draft.minTrades ?? null} onChange={(v) => set('minTrades', v)} />
      </Group>
      <Group title="Min win rate">
        <PillChoices label="Minimum win rate" options={any(FILTER_PRESETS.minWinRate, (v) => `${v}%`)} value={draft.minWinRate ?? null} onChange={(v) => set('minWinRate', v)} />
      </Group>
      <Group title="Rules">
        <PillChoices<Rules>
          label="Sealed or open rules"
          options={[
            { value: 'any', label: 'Any' },
            { value: 'sealed', label: 'Sealed' },
            { value: 'open', label: 'Open' },
          ]}
          value={rules}
          onChange={(v) => set('sealed', v === 'any' ? null : v === 'sealed')}
        />
      </Group>
    </Sheet>
  );
}
