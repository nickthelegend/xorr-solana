/**
 * What this executor has done, counted.
 *
 * `/status` says whether the machine is up; this says what it has been doing. Runs by outcome,
 * strategies by state, alerts and what they have fired, and today's spend — the four numbers an
 * operator would actually check, and the ones that make "the scheduler trades unattended" a claim
 * with arithmetic behind it.
 *
 * Deployment-wide rather than wallet-scoped, and the screen says so. A run count that silently
 * mixed every wallet's activity into one figure and called it yours would be worse than no figure.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  ErrorState,
  Fill,
  HeaderBar,
  Panel,
  PanelIcon,
  PanelRow,
  Placeholder,
  Screen,
  StatPair,
  StatPanel,
  Text,
  colors,
  space,
} from '@/ui';
import { money, percent } from '@/format';
import { CHAIN_KEY } from '@/chain';
import { useAsync } from '@/data/useAsync';
import { system, type Metrics as MetricsReport } from '@/data/system';

/** A tick for what landed, an amber mark for what was refused, a cross for what broke; nothing for what is pending. */
function statusMark(status: string): 'ok' | 'warn' | 'bad' | undefined {
  if (status === 'filled') return 'ok';
  if (status === 'failed') return 'bad';
  if (status === 'pending') return undefined;
  return 'warn';
}

/**
 * What the fill figures rest on, in one line.
 *
 * This was a paragraph. The count measured, the count too old to measure (recorded before the
 * arrival price was kept beside each fill), and — on a fork, where the market price is live while
 * fills run against a pinned block — that the figures carry that drift and are no ranking of venues.
 */
function fillBasis(q: NonNullable<MetricsReport['fillQuality']>): string {
  const parts = [`${q.measured} measured`];
  if (q.unmeasurable > 0) parts.push(`${q.unmeasurable} too old to measure`);
  if (q.basis === 'forked') parts.push('includes fork drift');
  return parts.join(' · ');
}

export default function Metrics() {
  const goBack = useGoBack();
  const { data, loading, error, reload } = useAsync(() => system.metrics(), []);

  const runs = Object.entries(data?.runs ?? {}).sort((a, b) => b[1] - a[1]);
  const strategies = Object.entries(data?.strategies ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Metrics</Text>} />
        <Text variant="meta" style={{ marginTop: space.s4 }}>
          Everything this executor has done, across every wallet on it, not only yours.
        </Text>
      </View>

      <Fill style={{ marginTop: space.s14 }}>
        {error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={error} onRetry={reload} />
          </View>
        ) : loading && !data ? (
          <View style={{ paddingHorizontal: space.gutter, gap: space.s12 }}>
            <Placeholder height={110} />
            <Placeholder height={110} />
          </View>
        ) : !data ? null : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: space.gutter,
              paddingBottom: space.s30,
              gap: space.s10,
            }}
          >
            {/* Sanctum's valuation cards (2026-11-19): the two figures an operator reads first. */}
            <StatPair>
              <StatPanel
                label="Failure rate"
                value={runs.length > 0 ? percent(data.runFailureRate * 100, { digits: 1, explicitSign: false }) : '\u2014'}
                tone={runs.length > 0 && data.runFailureRate > 0 ? 'down' : 'ink'}
                caption="Attempts that broke rather than filled"
              />
              <StatPanel label="Alerts fired" value={String(data.alertsFiredTotal)} caption={`${data.alertsEnabled} enabled`} />
            </StatPair>

            <Panel title="Runs by outcome" mark={<PanelIcon name="pulse" />}>
              {runs.length === 0 ? (
                <Text variant="meta">Nothing has run yet.</Text>
              ) : (
                runs.map(([status, n]) => (
                  <PanelRow key={status} label={status} value={String(n)} status={statusMark(status)} />
                ))
              )}
            </Panel>

            <Panel title="Strategies by state" mark={<PanelIcon name="strategies" />}>
              {strategies.length === 0 ? (
                <Text variant="meta">None exist.</Text>
              ) : (
                strategies.map(([state, n]) => <PanelRow key={state} label={state} value={String(n)} />)
              )}
            </Panel>

            {/*
              Why runs failed, not only how many: these buckets are the things an operator would act on differently,
              the market, the user, or us.
            */}
            {Object.keys(data.failuresByCause).length > 0 ? (
              <Panel title="Why runs failed" sub="Last 7 days" mark={<PanelIcon name="warning" />}>
                {Object.entries(data.failuresByCause)
                  .sort((x, y) => y[1] - x[1])
                  .map(([cause, n]) => (
                    <PanelRow key={cause} label={cause.replace(/_/g, ' ')} value={String(n)} />
                  ))}
              </Panel>
            ) : null}

            {Object.keys(data.fillsByVenue).length > 0 ? (
              <Panel title="Where fills settled" mark={<PanelIcon name="swap" />}>
                {/* The claim the venue integrations rest on, counted from the runs that filled. */}
                {Object.entries(data.fillsByVenue)
                  .sort((x, y) => y[1] - x[1])
                  .map(([venue, n]) => (
                    <PanelRow key={venue} label={venue} value={String(n)} />
                  ))}
              </Panel>
            ) : null}

            {/*
              How WELL each venue filled, not just where: how far each fill landed from the market price when the run
              decided to trade, the same reference for every venue, not any venue grading its own quote.
            */}
            {data.fillQuality ? (
              <Panel title="How close to the market price" mark={<PanelIcon name="target" />}>
                {/* An empty section that explains itself, with the reason that is true on this build. */}
                {data.fillQuality.venues.length === 0 ? (
                  <Text variant="meta">
                    {data.fillQuality.unmeasurable > 0
                      ? `Nothing to compare: ${data.fillQuality.unmeasurable === 1 ? 'the one fill predates' : `all ${data.fillQuality.unmeasurable} fills predate`} this measure.`
                      : CHAIN_KEY === 'base-sepolia'
                        ? 'No fills to measure. Swaps cannot fill on this network.'
                        : 'No fills to measure yet.'}
                  </Text>
                ) : null}
                {data.fillQuality.venues.map((v) => (
                  <View key={`${v.venue}-${v.assetClass ?? ''}`} style={{ paddingVertical: space.s8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s10 }}>
                      <Text variant="meta" style={{ flexShrink: 1 }}>
                        {`${v.venue}${v.assetClass === 'equity' ? ' · equities' : ''} · ${v.fills} fill${v.fills === 1 ? '' : 's'}${v.sells ? `, ${v.sells} sale${v.sells === 1 ? '' : 's'}` : ''}`}
                      </Text>
                      {/* Positive bought more than the market price implied. The sign is the fact. */}
                      <Text variant="rowValue" color={v.meanBps >= 0 ? colors.up : colors.down}>
                        {`${v.meanBps >= 0 ? '+' : ''}${v.meanBps} bps`}
                      </Text>
                    </View>
                    {v.fills > 1 ? (
                      <Text variant="label" color={colors.ink40}>
                        {`worst ${v.worstBps} · best ${v.bestBps >= 0 ? '+' : ''}${v.bestBps}`}
                      </Text>
                    ) : null}
                  </View>
                ))}
                {data.fillQuality.venues.length > 0 ? (
                  <Text variant="label" color={colors.ink40} style={{ marginTop: space.s6 }}>
                    {fillBasis(data.fillQuality)}
                  </Text>
                ) : null}
              </Panel>
            ) : null}

            <Panel title="Spent today" sub="UTC day, every wallet on this executor" mark={<PanelIcon name="deposit" />}>
              <Text variant="title" figure="own" style={{ marginTop: space.s4 }}>
                {money(data.spentTodayUsd)}
              </Text>
            </Panel>
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
