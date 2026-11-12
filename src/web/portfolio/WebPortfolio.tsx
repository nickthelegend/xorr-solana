/**
 * Portfolio on the desktop (2026-11-13): the account's value over time from the server's snapshots, where the money
 * sits by asset class, what has been made and what is open, and the latest trades.
 *
 * Every number is read, never assumed: the line is the snapshots the server kept (a gap is a gap), the classes are
 * each read where they live (`useAllocation`), realised P&L comes from your own fills at average cost
 * (`src/portfolio/basis.ts`), unrealised from a held stock's live value against those fills, and a perp's from its
 * venue. Where a figure cannot be known, the panel says why.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { errorText } from '@/data/apiError';
import { system } from '@/data/system';
import { useStore } from '@/state/store';
import { basisFromFills, realisedTotals, unrealised } from '@/portfolio/basis';
import { AllocationBar, classColor } from '@/portfolio/AllocationBar';
import { useAllocation } from '@/portfolio/useAllocation';
import { solAmount } from '@/trade/fillText';
import { colors, money, percent } from '@/ui';
import {
  Btn,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  TabStrip,
  Table,
  WEmpty,
  WError,
  WText,
  deltaColor,
  type Column,
} from '../kit';
import { LineChart } from '../LineChart';
import { tradeHref } from '../routes';
import { wspace } from '../theme';
import { FillsTable } from './WebTrades';

type Range = '1D' | '1W' | '1M' | 'ALL';

const signed = (v: number) => `${v > 0 ? '+' : ''}${money(v)}`;

export function WebPortfolio() {
  const router = useRouter();
  const alloc = useAllocation();
  return (
    <Page>
      <PageHead
        title="Portfolio"
        sub="What your account is worth over time, where it sits, and what it has made."
        right={<Btn icon="receipt" label="Trade history" onPress={() => router.push('/trades' as Href)} />}
      />
      <View style={{ flexDirection: 'row', gap: wspace.x4, alignItems: 'stretch' }}>
        <View style={{ flex: 3, minWidth: 0 }}>
          <ValueOverTime />
        </View>
        <View style={{ flex: 2, minWidth: 340 }}>
          <Allocation alloc={alloc} />
        </View>
      </View>
      <Pnl alloc={alloc} />
      <Panel
        flush
        title="Latest trades"
        right={<Btn size="sm" variant="ghost" label="All trades" onPress={() => router.push('/trades' as Href)} />}
      >
        {alloc.fills.error ? (
          <WError error={alloc.fills.error} onRetry={alloc.fills.reload} label="Trades" />
        ) : alloc.fills.loading && !alloc.fills.data ? (
          <SkeletonRows count={4} />
        ) : (
          <FillsTable fills={(alloc.fills.data?.fills ?? []).slice(0, 6)} scroll={false} />
        )}
      </Panel>
    </Page>
  );
}

function ValueOverTime() {
  const address = useStore((s) => s.wallet?.address);
  const [range, setRange] = useState<Range>('1M');
  const history = useAsync(() => system.portfolioHistory(range), [range, address]);
  const points = (history.data?.points ?? [])
    .filter((p) => Number.isFinite(p.totalUsd))
    .map((p) => ({ at: p.at, value: p.totalUsd }));
  const first = points[0]?.value;
  const last = points.at(-1)?.value;
  const change = first != null && last != null && points.length >= 2 ? last - first : null;
  const pct = change != null && first ? (change / first) * 100 : null;
  const hi = points.length ? Math.max(...points.map((p) => p.value)) : null;
  const lo = points.length ? Math.min(...points.map((p) => p.value)) : null;
  return (
    <Panel
      style={{ flex: 1 }}
      title={
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: wspace.x3 }}>
          <WText role="h2">Account value</WText>
          {change != null ? (
            <WText role="num" figure="own" color={deltaColor(change)}>
              {`${signed(change)}${pct != null ? ` (${percent(pct)})` : ''}`}
            </WText>
          ) : null}
        </View>
      }
      right={
        <TabStrip
          boxed
          label="Range"
          tabs={[
            { value: '1D', label: '1D' },
            { value: '1W', label: '1W' },
            { value: '1M', label: '1M' },
            { value: 'ALL', label: 'All' },
          ]}
          value={range}
          onChange={setRange}
        />
      }
    >
      {history.error ? (
        <WError error={history.error} onRetry={history.reload} label="History" />
      ) : history.loading ? (
        <SkeletonRows count={6} height={40} />
      ) : (
        <LineChart
          points={points.some((p) => p.value > 0) ? points : []}
          height={260}
          tone={change != null && change < 0 ? colors.down : colors.up}
          format={(v) => money(v)}
          formatTime={(at) =>
            new Date(at).toLocaleString(
              'en-US',
              range === '1D' ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' },
            )
          }
          emptyText={
            points.length >= 2
              ? 'Nothing was held in this range, so there is no line to draw yet. Fund the wallet and the value is recorded every 15 minutes and after every trade.'
              : 'Not enough snapshots in this range yet. The value is recorded every 15 minutes while you hold something, and after every trade.'
          }
        />
      )}
      <View style={{ flexDirection: 'row', gap: wspace.x5, marginTop: wspace.x3 }}>
        {(
          [
            ['Now', last],
            ['High', hi],
            ['Low', lo],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={{ gap: 2 }}>
            <WText role="label" color={colors.ink40}>
              {k}
            </WText>
            <WText role="num" figure="own">
              {v == null ? '—' : money(v)}
            </WText>
          </View>
        ))}
        <WText role="micro" color={colors.ink38} style={{ flex: 1, textAlign: 'right', alignSelf: 'flex-end' }}>
          {`${points.length} snapshot${points.length === 1 ? '' : 's'} read from the chain; deposits and withdrawals move it too.`}
        </WText>
      </View>
    </Panel>
  );
}

function Allocation({ alloc }: { alloc: ReturnType<typeof useAllocation> }) {
  const { classes, total, loading } = alloc;
  return (
    <Panel style={{ flex: 1 }} title="Where it sits" bodyStyle={{ gap: wspace.x3 }}>
      {loading && !total ? (
        <SkeletonRows count={6} height={30} />
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <WText role="label" color={colors.ink40}>
              Valued
            </WText>
            <WText role="price" figure="own">
              {money(total)}
            </WText>
          </View>
          <AllocationBar classes={classes} total={total} />
          <View>
            {classes.map((c) => (
              <View
                key={c.key}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2 + 2,
                  minHeight: 38,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.hairline,
                }}
              >
                <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: classColor(c.key) }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <WText role="bodyStrong">{c.label}</WText>
                  <WText role="micro" color={c.error ? colors.warn : colors.ink45} numberOfLines={1}>
                    {c.error ? `Could not be read: ${errorText(c.error)}` : c.note}
                  </WText>
                </View>
                {c.key === 'perps' ? (
                  <WText role="num" figure="own" color={deltaColor(c.pnl)}>
                    {c.pnl == null ? (c.count ? '—' : 'None open') : `${signed(c.pnl)} P&L`}
                  </WText>
                ) : (
                  <>
                    <WText role="small" color={colors.ink45} style={{ width: 44, textAlign: 'right' }}>
                      {c.value != null && total > 0 && c.value > 0 ? `${Math.round((c.value / total) * 100)}%` : ''}
                    </WText>
                    <WText role="num" figure="own" style={{ width: 96, textAlign: 'right' }}>
                      {c.value == null ? '—' : money(c.value)}
                    </WText>
                  </>
                )}
              </View>
            ))}
          </View>
        </>
      )}
    </Panel>
  );
}

type PnlRow = {
  key: string;
  name: string;
  kind: 'Stock' | 'Meme' | 'Perp';
  held: string;
  value: number | null;
  unrealised: number | null;
  realised: string | null;
  realisedTone: number | null;
  note?: string;
  href?: Href;
};

function Pnl({ alloc }: { alloc: ReturnType<typeof useAllocation> }) {
  const router = useRouter();
  const fillData = alloc.fills.data;
  const bases = useMemo(() => basisFromFills(fillData?.fills ?? []), [fillData]);
  const totals = realisedTotals(bases);
  const holdings = alloc.balance.data?.holdings ?? [];
  const perps = alloc.classes.find((c) => c.key === 'perps');

  const rows: PnlRow[] = [];
  for (const h of holdings.filter((x) => !['USDC', 'SOL'].includes(x.symbol) && x.units > 0)) {
    const b = bases.find((x) => x.kind === 'stocks' && x.market === h.symbol);
    const u = unrealised(b, h.units, Number.isFinite(h.usd) ? h.usd : null);
    rows.push({
      key: `s:${h.symbol}`,
      name: h.symbol,
      kind: 'Stock',
      held: `${h.units.toLocaleString('en-US', { maximumFractionDigits: 6 })}`,
      value: Number.isFinite(h.usd) ? h.usd : null,
      unrealised: u,
      realised: b && b.sold ? signed(b.realised) : null,
      realisedTone: b && b.sold ? b.realised : null,
      note: u == null ? (b ? 'Holds more than XORR fills bought' : 'Not bought through XORR') : undefined,
      href: tradeHref({ kind: 'stocks', market: h.symbol, venue: 'jupiter' }),
    });
  }
  for (const b of bases.filter((x) => x.kind === 'stocks' && x.sold > 0 && !holdings.some((h) => h.symbol === x.market && h.units > 0)))
    rows.push({
      key: `s:${b.market}`,
      name: b.market,
      kind: 'Stock',
      held: 'Closed',
      value: null,
      unrealised: null,
      realised: signed(b.realised),
      realisedTone: b.realised,
      href: tradeHref({ kind: 'stocks', market: b.market, venue: 'jupiter' }),
    });
  for (const b of bases.filter((x) => x.kind === 'memes' && (x.sold > 0 || x.units > 0)))
    rows.push({
      key: `m:${b.market}`,
      name: `${b.market.slice(0, 4)}…${b.market.slice(-4)}`,
      kind: 'Meme',
      held: b.units > 0 ? b.units.toLocaleString('en-US', { maximumFractionDigits: 0 }) : 'Closed',
      value: null,
      unrealised: null,
      realised: b.sold ? `${b.realised >= 0 ? '+' : '−'}${solAmount(Math.abs(b.realised))}` : null,
      realisedTone: b.sold ? b.realised : null,
      note: 'Kept in SOL, the unit it was paid in',
      href: tradeHref({ kind: 'memes', market: b.market, venue: 'jupiter' }),
    });

  const unrealisedStocks = rows.reduce((s, r) => s + (r.unrealised ?? 0), 0);
  const anyUnrealised = rows.some((r) => r.unrealised != null);
  const columns: Column<PnlRow>[] = [
    {
      key: 'name',
      label: 'Market',
      flex: 1.4,
      render: (r) => (
        <View style={{ minWidth: 0 }}>
          <WText role="bodyStrong" numberOfLines={1}>
            {r.name}
          </WText>
          <WText role="micro" color={colors.ink45} numberOfLines={1}>
            {r.note ? `${r.kind} · ${r.note}` : r.kind}
          </WText>
        </View>
      ),
    },
    {
      key: 'held',
      label: 'Held',
      width: 110,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="units" color={colors.ink70}>
          {r.held}
        </WText>
      ),
    },
    {
      key: 'value',
      label: 'Value',
      width: 110,
      align: 'right',
      sort: (a, b) => (a.value ?? -Infinity) - (b.value ?? -Infinity),
      render: (r) => (
        <WText role="num" figure="own">
          {r.value == null ? '—' : money(r.value)}
        </WText>
      ),
    },
    {
      key: 'u',
      label: 'Unrealised',
      width: 120,
      align: 'right',
      sort: (a, b) => (a.unrealised ?? -Infinity) - (b.unrealised ?? -Infinity),
      render: (r) => (
        <WText role="num" figure="own" color={deltaColor(r.unrealised)}>
          {r.unrealised == null ? '—' : signed(r.unrealised)}
        </WText>
      ),
    },
    {
      key: 'r',
      label: 'Realised',
      width: 130,
      align: 'right',
      render: (r) => (
        <WText role="num" figure="own" color={deltaColor(r.realisedTone)}>
          {r.realised ?? '—'}
        </WText>
      ),
    },
  ];

  const stat = (label: string, value: string, tone: number | null, note: string) => (
    <View style={{ flex: 1, gap: 2 }}>
      <WText role="label" color={colors.ink40}>
        {label}
      </WText>
      <WText role="price" figure="own" color={deltaColor(tone)}>
        {value}
      </WText>
      <WText role="micro" color={colors.ink45}>
        {note}
      </WText>
    </View>
  );
  return (
    <Panel flush title="Profit and loss">
      <View style={{ flexDirection: 'row', gap: wspace.x5, padding: wspace.x4, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
        {stat(
          'Realised, stocks',
          totals.anyUsd ? signed(totals.usd) : '—',
          totals.anyUsd ? totals.usd : null,
          totals.anyUsd ? 'From your sales, at average cost' : 'Nothing sold through XORR yet',
        )}
        {stat(
          'Realised, memes',
          totals.anySol ? `${totals.sol >= 0 ? '+' : '−'}${solAmount(Math.abs(totals.sol))}` : '—',
          totals.anySol ? totals.sol : null,
          'In SOL, the unit memes are paid in',
        )}
        {stat(
          'Unrealised, stocks',
          anyUnrealised ? signed(unrealisedStocks) : '—',
          anyUnrealised ? unrealisedStocks : null,
          anyUnrealised ? 'Held stocks at today’s price against what you paid' : 'No held stock with a known cost',
        )}
        {stat(
          'Unrealised, perps',
          perps?.pnl == null ? '—' : signed(perps.pnl),
          perps?.pnl ?? null,
          perps?.count ? `${perps.count} open, as the venues report it` : 'No open perps',
        )}
      </View>
      {alloc.fills.error ? (
        <WError error={alloc.fills.error} onRetry={alloc.fills.reload} label="Fills" />
      ) : alloc.balance.loading || (alloc.fills.loading && !alloc.fills.data) ? (
        <SkeletonRows count={4} />
      ) : (
        <Table
          scroll={false}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.key}
          rowLabel={(r) => `${r.name}, open in the terminal`}
          onRowPress={(r) => r.href && router.push(r.href)}
          empty={
            <WEmpty
              compact
              icon="activity"
              title="Nothing held or sold yet"
              body="Buy a stock or a meme and its value, cost and P&L show here."
            />
          }
        />
      )}
      {totals.incomplete ? (
        <WText role="micro" color={colors.warn} style={{ padding: wspace.x4 }}>
          Some figures are partial: a sale was larger than the fills XORR booked, or a fill’s transaction could not be read.
        </WText>
      ) : null}
    </Panel>
  );
}
