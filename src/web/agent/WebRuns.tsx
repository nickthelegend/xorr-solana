/**
 * Every run on the desktop (2026-11-13), at `/runs` and `/runs/<id>`: the table the product rests on, including the runs
 * that did nothing, with the one selected read out in full beside it.
 *
 * Refusals sit at the same weight as fills, which is the reason to show runs rather than trades: "daily cap" beside a
 * blocked run is the limit doing its job. The reason a run did not happen is the executor's sentence, verbatim. Each row
 * is the phone's `/runs` read (`system.runs`), the selected one kept in the address so a link and a reload open it again.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { money, price, quantity, when } from '@/format';
import { useAsync } from '@/data/useAsync';
import { NotSignedIn } from '@/data/apiError';
import { system, type StrategyRunRow } from '@/data/system';
import { kindLabel, labelFigure } from '@/strategies/ladder';
import { FillReceipt } from '@/ui/FillReceipt';
import { colors, signIn, type FigureKind } from '@/ui';
import { Btn, Page, PageHead, Panel, SkeletonRows, TabStrip, Table, WEmpty, WError, WText, type Column } from '../kit';
import { wspace } from '../theme';

type Filter = 'All' | 'Filled' | 'Refused' | 'Skipped' | 'Failed';
const FILTERS: readonly Filter[] = ['All', 'Filled', 'Refused', 'Skipped', 'Failed'];

/** Green filled, red failed, amber refused; a skip or a pending run is quiet, neither success nor error. */
function toneFor(status: StrategyRunRow['status']): string {
  if (status === 'filled') return colors.up;
  if (status === 'failed') return colors.down;
  if (status === 'pending' || status === 'skipped') return colors.ink40;
  return colors.warn;
}

/** "Refused" is a limit saying no; a skip is its own thing, so a quiet day never looks like a blocked one. */
function matches(run: StrategyRunRow, filter: Filter): boolean {
  if (filter === 'All') return true;
  if (filter === 'Filled') return run.status === 'filled';
  if (filter === 'Failed') return run.status === 'failed';
  if (filter === 'Skipped') return run.status === 'skipped';
  return run.status === 'blocked';
}

const statusWord = (s: StrategyRunRow['status']) => s.charAt(0).toUpperCase() + s.slice(1);
const atMs = (r: StrategyRunRow) => new Date(r.at).getTime();

export function WebRuns({ selected: routeSelected }: { selected?: string }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ run?: string }>();
  // A row picked on this page wins over the run the address opened on.
  const selectedId = params.run ?? routeSelected;
  const [filter, setFilter] = useState<Filter>('All');
  // The latest 200, as the phone's run page reads them, so a run opened from a link is found here too.
  const { data, loading, error, reload } = useAsync(() => system.runs(200), []);
  const rows = useMemo(() => (data ?? []).filter((r) => matches(r, filter)), [data, filter]);
  const counts = useMemo(() => {
    const all = data ?? [];
    return Object.fromEntries(FILTERS.map((f) => [f, all.filter((r) => matches(r, f)).length])) as Record<Filter, number>;
  }, [data]);
  const selected = (data ?? []).find((r) => r.id === selectedId);

  const head = (
    <PageHead
      title="Runs"
      sub="Every time a strategy ran, including the times a limit said no."
      right={<Btn icon="strategies" label="Strategies" onPress={() => router.push('/strategies')} />}
    />
  );

  if (error instanceof NotSignedIn)
    return (
      <Page maxWidth={720}>
        {head}
        <Panel>
          <WEmpty icon="activity" title="Sign in to see your runs" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );

  const columns: Column<StrategyRunRow>[] = [
    {
      key: 'at',
      label: 'When',
      width: 150,
      sort: (a, b) => atMs(a) - atMs(b),
      render: (r) => (
        <WText role="small" color={colors.ink55} numberOfLines={1}>
          {when(atMs(r))}
        </WText>
      ),
    },
    {
      key: 'symbol',
      label: 'Market',
      width: 110,
      sort: (a, b) => a.symbol.localeCompare(b.symbol),
      render: (r) => (
        <WText role="bodyStrong" numberOfLines={1}>
          {r.symbol}
        </WText>
      ),
    },
    {
      key: 'label',
      label: 'Strategy',
      flex: 2,
      render: (r) => (
        <WText role="body" color={colors.ink70} numberOfLines={1} figure={labelFigure(r.kind)}>
          {r.label}
        </WText>
      ),
    },
    {
      key: 'status',
      label: 'Outcome',
      width: 110,
      sort: (a, b) => a.status.localeCompare(b.status),
      render: (r) => (
        <WText role="smallStrong" color={toneFor(r.status)}>
          {statusWord(r.status)}
        </WText>
      ),
    },
    {
      key: 'usd',
      label: 'Size',
      width: 120,
      align: 'right',
      sort: (a, b) => (a.usd ?? -1) - (b.usd ?? -1),
      // A refused run showing "$0.00" would claim it traded nothing; it did not trade at all.
      render: (r) => (
        <WText role="num" figure="own" color={r.status === 'filled' ? colors.ink : colors.ink38}>
          {r.status === 'filled' && r.usd !== null ? money(r.usd) : '—'}
        </WText>
      ),
    },
  ];

  return (
    <Page maxWidth={1320}>
      {head}
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <Panel
          style={{ flex: 1.7 }}
          title={
            <TabStrip
              label="Show runs"
              tabs={FILTERS.map((f) => ({ value: f, label: f, count: data ? counts[f] : undefined }))}
              value={filter}
              onChange={setFilter}
            />
          }
          flush
          testID="web-runs"
        >
          {error ? (
            <WError error={error} onRetry={reload} />
          ) : loading && !data ? (
            <SkeletonRows count={8} />
          ) : (
            <Table
              columns={columns}
              rows={rows}
              rowKey={(r) => r.id}
              rowLabel={(r) => `${r.symbol}, ${r.label}, ${statusWord(r.status)}`}
              onRowPress={(r) => router.setParams({ run: r.id })}
              selectedKey={selected?.id}
              initialSort={{ key: 'at', dir: 'desc' }}
              scroll={false}
              empty={
                <WEmpty
                  compact
                  icon="activity"
                  title={filter === 'All' ? 'No strategy has run yet' : `No ${filter.toLowerCase()} runs`}
                  body={filter === 'All' ? 'Runs appear here the moment a strategy runs, fills or is refused.' : undefined}
                />
              }
            />
          )}
        </Panel>
        <View style={{ flex: 1, minWidth: 320 }}>
          <RunPanel run={selected} asked={selectedId} loaded={!!data} />
        </View>
      </View>
    </Page>
  );
}

/** One run, in full: what it tried, what stopped it, and the transaction if there was one. */
function RunPanel({ run, asked, loaded }: { run: StrategyRunRow | undefined; asked: string | undefined; loaded: boolean }) {
  if (!run)
    return (
      <Panel title="Run">
        <WEmpty
          compact
          icon="receipt"
          title={asked && loaded ? 'Not among your latest 200 runs' : 'Pick a run'}
          body={asked && loaded ? undefined : 'Its outcome, the reason it did not happen if it did not, and its receipt.'}
        />
      </Panel>
    );
  return (
    <Panel title="Run" bodyStyle={{ gap: wspace.x4 }} testID="web-run">
      <View style={{ gap: wspace.x1 }}>
        <WText role="label" color={colors.ink45} figure={labelFigure(run.kind)}>
          {run.label}
        </WText>
        <WText role="title" color={toneFor(run.status)}>
          {statusWord(run.status)}
        </WText>
        {/* The kind as the library names it: "Recurring buy", not `dca`. */}
        <WText role="small" color={colors.ink55}>
          {`${run.symbol} · ${kindLabel(run.kind)} · ${when(atMs(run))}`}
        </WText>
      </View>
      {run.error ? (
        <View style={{ gap: wspace.x1 }}>
          <WText role="label" color={colors.ink45}>
            Why it did not happen
          </WText>
          {/* Verbatim: "daily cap" and "no live market for WETH" need different answers from the reader. */}
          <WText role="body" color={colors.ink70} figure="own" selectable>
            {run.error}
          </WText>
        </View>
      ) : null}
      {run.usd !== null || run.units !== null || run.price !== null ? (
        <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
          {run.usd !== null ? <Figure label="Size" value={money(run.usd)} figure="own" /> : null}
          {run.units !== null ? <Figure label="Units" value={quantity(run.units)} figure="units" /> : null}
          {run.price !== null ? <Figure label="Price" value={price(run.price)} figure="market" /> : null}
        </View>
      ) : null}
      {/* Already happened, so the receipt does not rise into place as if a fill just landed. */}
      {run.signature ? (
        <FillReceipt
          signature={run.signature}
          venue={run.venue}
          slot={run.receipt?.slot}
          receipt={run.receipt}
          animate={false}
        />
      ) : null}
    </Panel>
  );
}

function Figure({ label, value, figure }: { label: string; value: string; figure: FigureKind }) {
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <WText role="micro" color={colors.ink45}>
        {label}
      </WText>
      <WText role="numLg" figure={figure} numberOfLines={1}>
        {value}
      </WText>
    </View>
  );
}
