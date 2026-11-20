/**
 * Strategy Market (2026-11-20, v10): every listing as a ranked row on black — its live return beside its backtest
 * return, never one passed off as the other — with Sealed and Verified on Solana badges. Ranked by the server's sorts
 * (`GET /market/strategies`), narrowed by what it trades, sealed or open rules, and whether its record verifies.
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
import { ChipTabs, EmptyLine, Fill, HeaderBar, InfoSheet, LoadingRows, NoticeRow, Press, Screen, Text, colors, divider, pnlTone, radius, signIn, space } from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { ListRise } from '@/ui/ListRise';
import { strategyMarket, type InstrumentKind, type ListedStrategy, type MarketSort, type Verification } from '@/strategyMarket/api';
import { VERDICT_LABEL, instrumentSymbol, priceShort, returnPct } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: 'forward_return', label: 'Live return' },
  { value: 'deflated_sharpe', label: 'Skill' },
  { value: 'subscribers', label: 'Most copied' },
  { value: 'days_live', label: 'Longest live' },
  { value: 'drawdown', label: 'Smallest drop' },
];

type Filter = 'all' | InstrumentKind | 'sealed' | 'open' | 'verified';
const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'xstock', label: 'Stocks' },
  { value: 'perp', label: 'Perps' },
  { value: 'sol', label: 'SOL' },
  { value: 'sealed', label: 'Sealed' },
  { value: 'open', label: 'Open rules' },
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
  const kind = KINDS.includes(filter) ? (filter as InstrumentKind) : undefined;
  const list = useAsync(() => strategyMarket.list({ sort, kind }), [sort, kind]);
  useFreshOnReturn(list);
  const all = list.data?.strategies ?? [];
  const proofs = useProofs(all.map((s) => s.id));
  const rows = all.filter((s) =>
    filter === 'sealed' ? s.sealed : filter === 'open' ? !s.sealed : filter === 'verified' ? proofs[s.id] === 'verified' : true,
  );
  const checking = filter === 'verified' && all.some((s) => proofs[s.id] === undefined);
  const logos = useLogos(all.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)));
  const [about, setAbout] = useState(false);
  const sell = () => (signedOut ? signIn() : router.push('/market/new'));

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
        <ChipTabs testID="market-sorts" options={SORTS} value={sort} onChange={setSort} />
        <ChipTabs testID="market-filters" options={FILTERS} value={filter} onChange={setFilter} />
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
            ) : (
              <EmptyLine
                title={filter !== 'all' ? 'Nothing matches' : 'No strategies listed yet'}
                action={filter !== 'all' ? 'Clear filters' : 'Sell one'}
                onAction={filter !== 'all' ? () => setFilter('all') : sell}
                art={filter !== 'all' ? CANDLES : DEALER}
              />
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

/** One listing, ranked: rank, mark, title, its badges and facts; live return over backtest return on the right. */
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
  const bt = s.backtest?.metrics.totalReturnPct;
  const age = !live ? 'not started' : fwd.daysLive < 1 ? '<1d live' : `${Math.floor(fwd.daysLive)}d live`;
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Number ${rank}, ${s.title}. Live ${live ? returnPct(fwd.returnPct) : 'not started'}, backtest ${bt !== undefined ? returnPct(bt) : 'not run'}. ${s.sealed ? 'Sealed.' : 'Open rules.'}${proof === 'verified' ? ' Verified on Solana.' : ''}`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 84, paddingVertical: space.s12 }, last ? null : divider]}
    >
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
