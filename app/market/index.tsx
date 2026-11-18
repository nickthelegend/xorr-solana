/**
 * Strategy Market (2026-11-18): strategies people and their agents made, each with a sealed forward record anchored on
 * Solana and an honest luck score. Sorted by what has been proven live, by deflated Sharpe, by subscribers or by the
 * shallowest drawdown, and narrowed by what it trades and its verdict. Every row is a listing as `GET
 * /market/strategies` returned it.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import {
  EmptyState,
  ErrorState,
  Fill,
  HeaderBar,
  IconButton,
  LoadingRows,
  Pill,
  PillRow,
  Screen,
  Text,
  colors,
  signIn,
  size,
  space,
} from '@/ui';
import { strategyMarket, type InstrumentKind, type MarketSort, type Verdict } from '@/strategyMarket/api';
import { instrumentSymbol } from '@/strategyMarket/format';
import { MarketRow } from '@/strategyMarket/parts';

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: 'forward_return', label: 'Proven live' },
  { value: 'deflated_sharpe', label: 'Deflated Sharpe' },
  { value: 'subscribers', label: 'Subscribers' },
  { value: 'drawdown', label: 'Lowest drawdown' },
];

type Filter = { kind?: InstrumentKind; verdict?: Verdict };

const KINDS: readonly { value: InstrumentKind; label: string }[] = [
  { value: 'xstock', label: 'Stocks' },
  { value: 'perp', label: 'Perps' },
  { value: 'sol', label: 'SOL' },
];

const VERDICTS: readonly { value: Verdict; label: string }[] = [
  { value: 'robust', label: 'Robust' },
  { value: 'fragile', label: 'Fragile' },
  { value: 'likely luck', label: 'Likely luck' },
];

export default function StrategyMarket() {
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [sort, setSort] = useState<MarketSort>('forward_return');
  const [filter, setFilter] = useState<Filter>({});
  const list = useAsync(() => strategyMarket.list({ sort, ...filter }), [sort, filter.kind, filter.verdict]);
  useFreshOnReturn(list);
  const rows = list.data?.strategies ?? [];
  const logos = useLogos(rows.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)));
  const filtered = !!(filter.kind || filter.verdict);

  const make = () => (signedOut ? signIn() : router.push('/market/new'));

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar
          onBack={goBack}
          title={<Text variant="screenTitle">Strategy Market</Text>}
          right={
            <View style={{ flexDirection: 'row', gap: space.s8 }}>
              <IconButton
                name="assets"
                accessibilityLabel="My strategies and earnings"
                onPress={() => (signedOut ? signIn() : router.push('/market/me'))}
              />
              <IconButton name="plus" accessibilityLabel="Make a strategy" onPress={make} />
            </View>
          }
        />
        <Text variant="secondarySm" color={colors.ink55} style={{ marginTop: space.s8 }}>
          Each one runs on a sealed live record anchored on Solana, scored for luck. You see its trades, never its rules.
        </Text>
      </View>

      <PillRow style={{ marginTop: space.s14 }} contentPadding={space.gutter}>
        {SORTS.map((s) => (
          <Pill key={s.value} label={s.label} selected={s.value === sort} onPress={() => setSort(s.value)} />
        ))}
      </PillRow>
      <PillRow style={{ marginTop: space.s8 }} contentPadding={space.gutter}>
        <Pill label="All" selected={!filtered} onPress={() => setFilter({})} />
        {KINDS.map((k) => (
          <Pill
            key={k.value}
            label={k.label}
            selected={filter.kind === k.value}
            onPress={() => setFilter((f) => ({ ...f, kind: f.kind === k.value ? undefined : k.value }))}
          />
        ))}
        {VERDICTS.map((v) => (
          <Pill
            key={v.value}
            label={v.label}
            selected={filter.verdict === v.value}
            onPress={() => setFilter((f) => ({ ...f, verdict: f.verdict === v.value ? undefined : v.value }))}
          />
        ))}
      </PillRow>

      <Fill style={{ marginTop: space.s6 }}>
        {list.error && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s12 }}>
            <ErrorState error={list.error} onRetry={list.reload} />
          </View>
        ) : list.loading && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <LoadingRows count={5} height={size.rowLg + space.s22} />
          </View>
        ) : rows.length === 0 ? (
          <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s12 }}>
            <EmptyState
              icon="strategies"
              title={filtered ? 'Nothing matches' : 'No strategies listed yet'}
              text={
                filtered
                  ? 'No listing fits these filters right now. Clear them to see every strategy.'
                  : 'Describe a strategy in a sentence, backtest it on real candles and list it here.'
              }
              actionLabel={filtered ? 'Clear filters' : 'Make a strategy'}
              onAction={filtered ? () => setFilter({}) : make}
            />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30 }}
          >
            <Text variant="footnote" color={colors.ink45} style={{ marginTop: space.s8 }}>
              {list.data?.total ?? rows.length} listed · past performance says nothing about tomorrow
            </Text>
            {rows.map((s, i) => (
              <MarketRow
                key={s.id}
                s={s}
                logos={logos}
                last={i === rows.length - 1}
                onPress={() => router.push(`/market/${s.id}`)}
              />
            ))}
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
