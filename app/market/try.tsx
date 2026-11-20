/**
 * Try a strategy ("play with it", 2026-11-20): the listing's own rules replayed on the period and starting amount you
 * pick, on real candles (`POST /market/strategies/:id/try`). Nothing is stored and nothing is traded. A sealed listing
 * keeps its rules sealed here too: its trades come back as side, result and length, without dates or prices.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { day } from '@/format';
import {
  AreaChart,
  Button,
  ChipTabs,
  DOCK_CLEARANCE,
  Dock,
  EmptyLine,
  HeaderBar,
  InlineError,
  Placeholder,
  Screen,
  Text,
  colors,
  divider,
  money,
  pnlTone,
  space,
  vsStart,
  wholeMoney,
} from '@/ui';
import { RollingNumber } from '@/ui/RollingNumber';
import { strategyMarket } from '@/strategyMarket/api';
import { plainPct, returnPct, windowLabel } from '@/strategyMarket/format';
import { Heading, Tile, Tiles } from '@/strategyMarket/flow';

const PERIODS = [
  { value: '30', label: '30D' },
  { value: '90', label: '3M' },
  { value: '180', label: '6M' },
  { value: '365', label: '1Y' },
  { value: '730', label: '2Y' },
] as const;
const AMOUNTS = [
  { value: '100', label: '$100' },
  { value: '500', label: '$500' },
  { value: '1000', label: '$1K' },
  { value: '10000', label: '$10K' },
] as const;

const EXIT_WORD: Record<string, string> = { stop: 'Stop', take_profit: 'Target', trailing: 'Trail', time: 'Time', liquidation: 'Liquidated' };

export default function TryStrategy() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack();
  const router = useRouter();
  const [days, setDays] = useState<string>('365');
  const [amount, setAmount] = useState<string>('1000');
  const listing = useAsync(() => strategyMarket.get(id), [id]);
  const run = useAsync(() => strategyMarket.tryIt(id, { days: Number(days), startUsdc: Number(amount) }), [id, days, amount]);
  const r = run.data;
  const values = r?.equity.map(([, v]) => v) ?? [];
  const up = r ? r.endUsdc >= r.startUsdc : true;
  const s = listing.data;
  const canCopy = s && !s.author.isYou && s.status === 'listed';

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter, gap: space.s4 }}>
        <HeaderBar onBack={goBack} title={<Text variant="title">Try it</Text>} />
        <Text variant="meta" numberOfLines={1}>
          {s ? `${s.title} · ${s.instrument.label} · ${s.timeframe}` : ' '}
        </Text>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s16, paddingBottom: DOCK_CLEARANCE, gap: space.s16 }}
      >
        <View style={{ gap: space.s10 }}>
          <ChipTabs testID="try-period" options={PERIODS} value={days} onChange={setDays} />
          <ChipTabs testID="try-amount" options={AMOUNTS} value={amount} onChange={setAmount} />
        </View>

        {run.error && !r ? (
          <InlineError error={run.error} onRetry={run.reload} label="The replay" />
        ) : !r ? (
          <View style={{ gap: space.s12 }}>
            <Placeholder height={64} width={220} />
            <Placeholder height={170} />
            <Placeholder height={64} />
          </View>
        ) : (
          <>
            <View style={{ gap: space.s2, opacity: run.loading ? 0.5 : 1 }}>
              <Text variant="meta">{`${wholeMoney(r.startUsdc)} for ${windowLabel(r.days)} would be`}</Text>
              <RollingNumber value={money(r.endUsdc)} variant="displayL" figure="market" tone={pnlTone(r.endUsdc - r.startUsdc, 0.005)} roll />
              <Text variant="meta" color={up ? colors.up : colors.down}>
                {`${money(r.endUsdc - r.startUsdc, { signed: true })} · ${returnPct(r.metrics.totalReturnPct, 2)}`}
              </Text>
            </View>
            {values.length > 1 ? (
              <AreaChart
                data={values}
                height={170}
                color={up ? colors.up : colors.down}
                figure="market"
                endDot
                drawIn
                seriesKey={`${days}-${amount}`}
                formatValue={vsStart(values[0])}
                accessibilityLabel="Equity in this replay"
              />
            ) : null}
            <Tiles>
              <Tile label="Trades" value={String(r.metrics.trades)} />
              <Tile label="Win rate" value={r.metrics.trades ? plainPct(r.metrics.winRatePct, 0) : '—'} />
              <Tile label="Drawdown" value={plainPct(r.metrics.maxDrawdownPct)} />
              <Tile label="In market" value={plainPct(r.metrics.exposurePct, 0)} />
            </Tiles>

            <Heading title="Trades" right={r.sealed ? <Text variant="meta">Sealed · no dates or prices</Text> : undefined} />
            {r.trades.length === 0 ? (
              <EmptyLine title={`No trade in ${windowLabel(r.days)}`} line={r.openAtEnd ? 'One is still open at the end' : undefined} />
            ) : (
              <View>
                {[...r.trades].reverse().map((t, i, all) => {
                  const pnl = t.netPct;
                  return (
                    <View
                      key={`${i}-${t.entryT ?? i}`}
                      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 56, paddingVertical: space.s8 }, i === all.length - 1 ? null : divider]}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                        <Text variant="rowTitle" numberOfLines={1}>
                          {`${t.side === 'short' ? 'Short' : 'Long'}${t.entryPrice !== undefined && t.exitPrice !== undefined ? ` ${money(t.entryPrice)} → ${money(t.exitPrice)}` : ''}`}
                        </Text>
                        <Text variant="meta" numberOfLines={1}>
                          {`${t.entryT !== undefined ? `${day(t.entryT)} · ` : ''}${t.bars} bar${t.bars === 1 ? '' : 's'} · ${EXIT_WORD[t.exit] ?? t.exit}`}
                        </Text>
                      </View>
                      <Text variant="rowValue" color={pnl > 0 ? colors.up : pnl < 0 ? colors.down : colors.ink} style={{ fontVariant: ['tabular-nums'] }}>
                        {returnPct(t.netPct, 2)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
            <Text variant="meta" numberOfLines={3}>
              {`${r.range.bars} real ${r.timeframe} bars, ${day(r.range.from)} to ${day(r.range.to)} · ${r.costs.feeSource}${r.closeOnly ? ' · closes only' : ''}`}
            </Text>
          </>
        )}
      </ScrollView>
      <Dock>
        {canCopy ? (
          <Button
            style={{ flex: 1 }}
            label={`Copy with ${wholeMoney(Number(amount))}`}
            onPress={() => router.push({ pathname: '/market/copy', params: { id, amount } })}
            testID="try-copy"
          />
        ) : (
          <Button style={{ flex: 1 }} label="Back to the strategy" variant="secondary" onPress={goBack} />
        )}
      </Dock>
    </Screen>
  );
}
