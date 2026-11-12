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
  ErrorState,
  Eyebrow,
  HeaderBar,
  NavRow,
  Placeholder,
  Price,
  Screen,
  Segmented,
  SheetCard,
  SignInPrompt,
  Text,
  colors,
  money,
  percent,
  pnlTone,
  space,
} from '@/ui';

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

  if (signedOut)
    return (
      <Screen>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Portfolio</Text>} />
        <SignInPrompt />
      </Screen>
    );

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Portfolio</Text>} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s22, paddingTop: space.s14, paddingBottom: space.s30 }}
      >
        <View style={{ gap: space.s10 }}>
          <View style={{ gap: space.s2 }}>
            <Text variant="secondarySm" color={colors.ink55}>
              Account value
            </Text>
            <Text variant="priceLg" figure="own">
              {last == null ? '—' : money(last)}
            </Text>
            {change != null ? (
              <Price variant="delta" tone={pnlTone(change)} figure="own">
                {`${signed(change)}${first ? ` (${percent((change / first) * 100)})` : ''} this ${range === 'ALL' ? 'history' : range === '1D' ? 'day' : range === '1W' ? 'week' : 'month'}`}
              </Price>
            ) : null}
          </View>
          {history.error ? (
            <ErrorState error={history.error} onRetry={history.reload} />
          ) : history.loading ? (
            <Placeholder height={160} />
          ) : points.length >= 2 && points.some((p) => p.totalUsd > 0) ? (
            <AreaChart
              data={points.map((p) => p.totalUsd)}
              times={points.map((p) => p.at)}
              height={160}
              color={change != null && change < 0 ? colors.down : colors.up}
              formatValue={(v) => money(v)}
            />
          ) : (
            <SheetCard padding={space.s16}>
              <Text variant="secondary" color={colors.ink55}>
                {points.length >= 2
                  ? 'Nothing was held in this range, so there is no line to draw yet. Fund the wallet and the value is recorded every 15 minutes and after every trade.'
                  : 'Not enough snapshots in this range yet. The value is recorded every 15 minutes while you hold something, and after every trade.'}
              </Text>
            </SheetCard>
          )}
          <Segmented
            options={[
              { value: '1D', label: '1D' },
              { value: '1W', label: '1W' },
              { value: '1M', label: '1M' },
              { value: 'ALL', label: 'All' },
            ]}
            value={range}
            onChange={setRange}
          />
        </View>

        <View style={{ gap: space.s10 }}>
          <Eyebrow small>Where it sits</Eyebrow>
          {alloc.loading && !alloc.total ? (
            <Placeholder height={120} />
          ) : (
            <>
              <AllocationBar classes={alloc.classes} total={alloc.total} />
              {alloc.classes.map((c) => (
                <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 48 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: classColor(c.key) }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="rowPrimary">{c.label}</Text>
                    <Text variant="secondarySm" color={c.error ? colors.warn : colors.ink45} numberOfLines={1}>
                      {c.error ? 'Could not be read' : c.note}
                    </Text>
                  </View>
                  {c.key === 'perps' ? (
                    <Price variant="rowPrimary" tone={c.pnl == null ? 'neutral' : pnlTone(c.pnl)} figure="own">
                      {c.pnl == null ? (c.count ? '—' : 'None open') : `${signed(c.pnl)} P&L`}
                    </Price>
                  ) : (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="rowPrimary" figure="own">
                        {c.value == null ? '—' : money(c.value)}
                      </Text>
                      {c.value != null && alloc.total > 0 && c.value > 0 ? (
                        <Text variant="secondarySm" color={colors.ink45}>
                          {`${Math.round((c.value / alloc.total) * 100)}%`}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>
              ))}
            </>
          )}
        </View>

        <View style={{ gap: space.s10 }}>
          <Eyebrow small>Profit and loss</Eyebrow>
          <SheetCard padding={space.s16} style={{ gap: space.s12 }}>
            <PnlLine
              label="Realised on stocks"
              value={totals.anyUsd ? signed(totals.usd) : '—'}
              tone={totals.anyUsd ? totals.usd : null}
              note={totals.anyUsd ? 'Your sales, at average cost' : 'Nothing sold through XORR yet'}
            />
            <PnlLine
              label="Realised on memes"
              value={totals.anySol ? `${totals.sol >= 0 ? '+' : '−'}${solAmount(Math.abs(totals.sol))}` : '—'}
              tone={totals.anySol ? totals.sol : null}
              note="In SOL, the unit memes are paid in"
            />
            <PnlLine
              label="Unrealised on stocks"
              value={unrealisedParts.length ? signed(unrealisedParts.reduce((a, b) => a + b, 0)) : '—'}
              tone={unrealisedParts.length ? unrealisedParts.reduce((a, b) => a + b, 0) : null}
              note={unrealisedParts.length ? 'Held stocks at today’s price against what you paid' : 'No held stock with a known cost'}
            />
            <PnlLine
              label="Unrealised on perps"
              value={perps?.pnl == null ? '—' : signed(perps.pnl)}
              tone={perps?.pnl ?? null}
              note={perps?.count ? `${perps.count} open, as the venues report it` : 'No open perps'}
            />
          </SheetCard>
          {totals.incomplete ? (
            <Text variant="secondarySm" color={colors.warn}>
              Some figures are partial: a sale was larger than the fills XORR booked, or a fill’s transaction could not be
              read.
            </Text>
          ) : null}
        </View>

        <View style={{ gap: space.s4 }}>
          <Eyebrow small>Latest trades</Eyebrow>
          {alloc.fills.error ? (
            <ErrorState error={alloc.fills.error} onRetry={alloc.fills.reload} />
          ) : fills.length ? (
            fills.slice(0, 4).map((f) => (
              <NavRow
                key={f.signature}
                title={fillTitle(f)}
                detail={new Date(f.landedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                value={fillNotional(f) ?? undefined}
                onPress={() => router.push({ pathname: '/trades/[signature]', params: { signature: f.signature } })}
              />
            ))
          ) : (
            <Text variant="secondary" color={colors.ink45}>
              No trades yet.
            </Text>
          )}
          <NavRow icon="activity" title="All trades" detail="Every fill with its receipt" onPress={() => router.push('/trades')} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function PnlLine({ label, value, tone, note }: { label: string; value: string; tone: number | null; note: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="rowPrimary">{label}</Text>
        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
          {note}
        </Text>
      </View>
      <Price variant="rowPrimary" tone={tone == null ? 'neutral' : pnlTone(tone)} figure="own">
        {value}
      </Price>
    </View>
  );
}
