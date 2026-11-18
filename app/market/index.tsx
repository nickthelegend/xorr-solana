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
  ChipTabs,
  EmptyLine,
  Fill,
  InfoSheet,
  LoadingRows,
  NoticeRow,
  Screen,
  Text,
  TextTabs,
  signIn,
  size,
  space,
} from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { strategyMarket, type InstrumentKind, type MarketSort, type Verdict } from '@/strategyMarket/api';
import { instrumentSymbol } from '@/strategyMarket/format';
import { MarketRow } from '@/strategyMarket/parts';

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: 'forward_return', label: 'Proven live' },
  { value: 'deflated_sharpe', label: 'Deflated Sharpe' },
  { value: 'subscribers', label: 'Subscribers' },
  { value: 'drawdown', label: 'Drawdown' },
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

/** One chip row (level 2): what it trades, then how the luck score judged it. */
const FILTERS: readonly { value: string; label: string }[] = [{ value: 'all', label: 'All' }, ...KINDS, ...VERDICTS];

const CANDLES = require('../../assets/art/strategy-candles.png');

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
  const [about, setAbout] = useState(false);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        {/* G2b: back, the title, My strategies and +. */}
        <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
          <HeaderIcon name="back" label="Back" onPress={goBack} />
          <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>
            Strategy Market
          </Text>
          <HeaderIcon name="document" label="About the Strategy Market" onPress={() => setAbout(true)} />
          <HeaderIcon
            name="assets"
            label="My strategies and earnings"
            onPress={() => (signedOut ? signIn() : router.push('/market/me'))}
          />
          <HeaderIcon name="plus" label="Make a strategy" onPress={make} testID="market-new" />
        </View>
        <TextTabs testID="market-sorts" options={SORTS} value={sort} onChange={setSort} />
        <ChipTabs
          testID="market-filters"
          options={FILTERS}
          value={filter.kind ?? filter.verdict ?? 'all'}
          onChange={(v) =>
            setFilter(
              v === 'all'
                ? {}
                : KINDS.some((k) => k.value === v)
                  ? { kind: v as InstrumentKind }
                  : { verdict: v as Verdict },
            )
          }
          style={{ marginTop: space.s4 }}
        />
        <Text variant="meta" style={{ marginTop: space.s8 }}>
          Past performance says nothing about tomorrow.
        </Text>
      </View>

      <Fill style={{ marginTop: space.s4 }}>
        {list.error && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s12 }}>
            <NoticeRow text="Strategies didn\u2019t load" onAction={list.reload} />
          </View>
        ) : list.loading && !list.data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <LoadingRows count={5} height={76} />
          </View>
        ) : rows.length === 0 ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <EmptyLine
              title={filtered ? 'Nothing matches' : 'No strategies listed yet'}
              line={filtered ? undefined : 'Describe one in a sentence; it is backtested on real candles'}
              action={filtered ? 'Clear filters' : 'Make a strategy'}
              onAction={filtered ? () => setFilter({}) : make}
              art={CANDLES}
            />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30 }}
          >
            {rows.map((s, i) => (
              <MarketRow
                key={s.id}
                s={s}
                logos={logos}
                last={i === rows.length - 1}
                onPress={() => router.push(`/market/${s.id}`)}
              />
            ))}
            <Text variant="label" style={{ marginTop: space.s12 }}>
              {`${list.data?.total ?? rows.length} listed`}
            </Text>
          </ScrollView>
        )}
      </Fill>
      {about ? (
        <InfoSheet
          title="Strategy Market"
          lines={[
            'Each strategy runs on a sealed live record anchored on Solana, scored for luck.',
            'You see its trades, never its rules: they are committed to a hash when it is listed.',
          ]}
          onClose={() => setAbout(false)}
        />
      ) : null}
    </Screen>
  );
}
