/**
 * Portfolio — what the account is worth over time, where the money sits, and what it has made (rebuilt 2026-11-13).
 *
 * It used to be the Base build's bot portfolio: the strategies' positions and runs, which on XORR v2 described nobody's
 * money. It now reads what this account actually holds and did:
 *
 *   - the value over time is the server's snapshots of the wallet, read from the chain (a gap is a gap);
 *   - the classes are each read where they live (`src/portfolio/useAllocation.ts`) — a perp is not valued, because its
 *     venue reports P&L and not margin, and the screen says so;
 *   - realised P&L is from your own fills at average cost (`src/portfolio/basis.ts`), unrealised from a held stock's
 *     live value against those fills, and a perp's from its venue.
 *
 * On a desktop window it is the desktop Portfolio page.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useSignedOut } from '@/auth/useSignedOut';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { system } from '@/data/system';
import { useStore } from '@/state/store';
import { basisFromFills, realisedTotals, unrealised } from '@/portfolio/basis';
import { AllocationBar, classColor } from '@/portfolio/AllocationBar';
import { useAllocation } from '@/portfolio/useAllocation';
import { fillNotional, fillTitle, solAmount } from '@/trade/fillText';
import { WebPortfolio } from '@/web/portfolio/WebPortfolio';
import {
  AreaChart,
  EmptyLine,
  InfoButton,
  InfoSheet,
  ListRow,
  NoticeRow,
  Placeholder,
  Price,
  Panel,
  Screen,
  SignInPrompt,
  Text,
  TextTabs,
  TimeChips,
  colors,
  money,
  percent,
  pnlTone,
  size,
  space,
} from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';
import { TabFade } from '@/ui/TabFade';

const EMPTY_WALLET = require('../assets/art/scenes/portfolio.png');

type Range = '1D' | '1W' | '1M' | 'ALL';
const signed = (v: number) => `${v > 0 ? '+' : ''}${money(v)}`;

export default function Portfolio() {
  return useDesktop() ? <WebPortfolio /> : <PhonePortfolio />;
}

function PhonePortfolio() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const address = useStore((s) => s.wallet?.address);
  const [range, setRange] = useState<Range>('1M');
  const history = useAsync(() => system.portfolioHistory(range), [range, address]);
  const alloc = useAllocation();
  useFreshOnReturn(history, alloc.balance, alloc.fills);
  const fillData = alloc.fills.data;
  const fills = useMemo(() => fillData?.fills ?? [], [fillData]);
  const bases = useMemo(() => basisFromFills(fills), [fills]);
  const totals = realisedTotals(bases);
  const held = (alloc.balance.data?.holdings ?? []).filter((h) => !['USDC', 'SOL'].includes(h.symbol) && h.units > 0);
  const unrealisedParts = held
    .map((h) => unrealised(bases.find((b) => b.kind === 'stocks' && b.market === h.symbol), h.units, h.usd))
    .filter((v): v is number => v != null);
  const perps = alloc.classes.find((c) => c.key === 'perps');

  const points = (history.data?.points ?? []).filter((p) => Number.isFinite(p.totalUsd));
  const first = points[0]?.totalUsd;
  const last = points.at(-1)?.totalUsd;
  const change = first != null && last != null && points.length >= 2 ? last - first : null;

  const [pnlTab, setPnlTab] = useState<'realized' | 'unrealized'>('unrealized');
  const [info, setInfo] = useState(false);
  const unrealisedStocks = unrealisedParts.length ? unrealisedParts.reduce((x, y) => x + y, 0) : null;
  const header = (
    <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
      <HeaderIcon name="back" label="Back" onPress={goBack} />
      <Text variant="title" style={{ flex: 1 }}>
        Portfolio
      </Text>
      <InfoButton onPress={() => setInfo(true)} accessibilityLabel="How these values are counted" />
      {/* How each place is valued, which used to sit under every row. */}
      <InfoSheet
        visible={info}
        title="How it’s counted"
        onClose={() => setInfo(false)}
        lines={[
          'Value is recorded every 15 minutes.',
          'Stocks are xStocks at their Jupiter price. Memes are the ones you bought or starred, at pool price. Predictions are XORR Markets shares at today’s odds.',
          'SOL pays network fees, and sits outside the balance total.',
          'Venues report perps P&L, not margin, so perps are not valued here.',
          'Realized P&L is sales at average cost; memes are in SOL. Unrealized is what you hold against what you paid.',
        ]}
      />
    </View>
  );

  if (signedOut)
    return (
      <Screen>
        {header}
        <SignInPrompt />
      </Screen>
    );

  return (
    <Screen>
      {header}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s14, paddingTop: space.s8, paddingBottom: space.s30 }}
      >
        {/* §16, fomo's value block and Robinhood's chart: the value, its move, the line full-bleed, the range. */}
        <Rise index={0} style={{ gap: space.s12 }}>
          <View style={{ gap: space.s2 }}>
            <Text variant="label">Account value</Text>
            {/* Rolls in at its true value, and hands changed digits over when it moves. */}
            <RollingNumber value={last == null ? '\u2014' : money(last)} variant="displayL" split roll />
            {change != null ? (
              <Price variant="pill" tone={pnlTone(change)} figure="own">
                {`${signed(change)}${first ? ` (${percent((change / first) * 100)})` : ''} this ${range === 'ALL' ? 'history' : range === '1D' ? 'day' : range === '1W' ? 'week' : 'month'}`}
              </Price>
            ) : null}
          </View>
          {history.error ? (
            <NoticeRow text="Value history didn\u2019t load" onAction={history.reload} />
          ) : history.loading ? (
            <Placeholder height={200} />
          ) : points.length >= 2 && points.some((p) => p.totalUsd > 0) ? (
            <View style={{ marginHorizontal: -space.gutter }}>
              <AreaChart
                data={points.map((p) => p.totalUsd)}
                times={points.map((p) => p.at)}
                height={200}
                color={change != null && change < 0 ? colors.down : colors.up}
                formatValue={(v) => money(v)}
                // Your recorded value draws itself in from the left as it arrives (revealed, never interpolated).
                drawIn
              />
            </View>
          ) : (
            <EmptyLine title="No history yet" line="Value is recorded every 15 minutes" art={EMPTY_WALLET} />
          )}
          <TimeChips
            options={[
              { value: '1D', label: '1D' },
              { value: '1W', label: '1W' },
              { value: '1M', label: '1M' },
              { value: 'ALL', label: 'All' },
            ]}
            value={range}
            onChange={setRange}
          />
        </Rise>

        <Rise index={1}>
          <Panel plain title="Where it sits" sub={alloc.total > 0 ? `${money(alloc.total)} across ${alloc.classes.filter((c) => (c.value ?? 0) > 0).length} places` : undefined}>
            {alloc.loading && !alloc.total ? (
              <Placeholder height={120} />
            ) : (
              <>
                <AllocationBar classes={alloc.classes} total={alloc.total} />
                <View>
                  {alloc.classes.map((c, i) => (
                    <ListRise key={c.key} index={i} from={1}>
                      <ListRow
                        style={{ minHeight: 56 }}
                        mark={<View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: classColor(c.key) }} />}
                        title={c.label}
                        // Only a figure that could not be read says why; how each place is valued is behind (i).
                        meta={c.error ? 'Couldn’t be read' : c.value === null && (c.key === 'memes' || c.key === 'predictions') ? c.note : undefined}
                        value={
                          c.key === 'perps'
                            ? undefined
                            : c.value == null
                              ? '\u2014'
                              : money(c.value)
                        }
                        valueFigure="own"
                        change={
                          c.key === 'perps' && c.pnl != null ? { label: signed(c.pnl), tone: pnlTone(c.pnl) } : null
                        }
                        valueMeta={
                          c.key === 'perps' ? (
                            c.pnl == null ? <Text variant="meta">{c.count ? '\u2014' : 'None open'}</Text> : undefined
                          ) : c.value != null && alloc.total > 0 && c.value > 0 ? (
                            <Text variant="meta">{`${Math.round((c.value / alloc.total) * 100)}%`}</Text>
                          ) : undefined
                        }
                      />
                    </ListRise>
                  ))}
                </View>
              </>
            )}
          </Panel>
        </Rise>

        <Rise index={2}>
          <Panel plain title="Profit and loss">
            <TextTabs
              options={[
                { value: 'unrealized', label: 'Unrealized' },
                { value: 'realized', label: 'Realized' },
              ]}
              value={pnlTab}
              onChange={setPnlTab}
            />
            <TabFade tab={pnlTab}>
              {pnlTab === 'realized' ? (
                <View>
                  <PnlLine label="Stocks" value={totals.anyUsd ? signed(totals.usd) : null} tone={totals.anyUsd ? totals.usd : null} note={totals.anyUsd ? undefined : 'Nothing sold yet'} />
                  <PnlLine
                    label="Memes"
                    value={totals.anySol ? `${totals.sol >= 0 ? '+' : '\u2212'}${solAmount(Math.abs(totals.sol))}` : null}
                    tone={totals.anySol ? totals.sol : null}
                  />
                </View>
              ) : (
                <View>
                  <PnlLine label="Stocks" value={unrealisedStocks == null ? null : signed(unrealisedStocks)} tone={unrealisedStocks} note={unrealisedStocks == null ? 'No known cost' : undefined} />
                  <PnlLine label="Perps" value={perps?.pnl == null ? null : signed(perps.pnl)} tone={perps?.pnl ?? null} note={perps?.count ? `${perps.count} open` : 'None open'} />
                </View>
              )}
            </TabFade>
            {totals.incomplete ? <NoticeRow text="Some figures are partial" onInfo={() => router.push('/trades')} /> : null}
          </Panel>
        </Rise>

        <Rise index={3}>
          <Panel plain title="Latest trades" action={{ label: 'All', onPress: () => router.push('/trades') }}>
            {alloc.fills.error ? (
              <NoticeRow text="Trades didn\u2019t load" onAction={alloc.fills.reload} />
            ) : fills.length ? (
              fills.slice(0, 4).map((f, i) => (
                <ListRise key={f.signature} index={i} from={3}>
                  <ListRow
                    title={fillTitle(f)}
                    meta={new Date(f.landedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    value={fillNotional(f) ?? undefined}
                    valueFigure="own"
                    onPress={() => router.push({ pathname: '/position/[id]', params: { id: f.signature, kind: 'fill' } })}
                  />
                </ListRise>
              ))
            ) : (
              <Text variant="meta" style={{ paddingVertical: space.s8 }}>
                No trades yet
              </Text>
            )}
          </Panel>
        </Rise>
      </ScrollView>
    </Screen>
  );
}

/** A P&L line (G4 without a mark): the class, a status where there is one, and the figure as a filled pill. */
function PnlLine({ label, value, tone, note }: { label: string; value: string | null; tone: number | null; note?: string }) {
  return (
    <ListRow
      style={{ minHeight: 56 }}
      title={label}
      meta={note}
      change={value == null ? null : { label: value, tone: tone == null ? 'neutral' : pnlTone(tone) }}
      valueMeta={value == null ? <Text variant="meta">{'\u2014'}</Text> : undefined}
    />
  );
}
