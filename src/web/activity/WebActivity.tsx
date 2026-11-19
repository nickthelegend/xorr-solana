/**
 * Activity on the desktop (2026-11-13): the account's trail as a table, When, Who, What, Amount and Transaction, with
 * the phone's four filters as tabs, the three CSV exports in the page head, and every row opening the event's own
 * explanation. Same trail (`/activity`), same stored filter, same export code (`src/export/activityExports.ts`) and the
 * same colours for money as the phone: green only for a trade's credit, plain ink for money moved between your own
 * accounts. Replaces the 2026-10-01 laptop page, which predates the desktop app's parts.
 */
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ACTIVITY_FILTERS,
  activityAmountIsCredit,
  activityAmountIsTransfer,
  activityDot,
  filterActivity,
} from '@/state/derived';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useStore } from '@/state/store';
import { plainAction, plainAgent, plainDetail } from '@/format/activity';
import { stamp } from '@/format';
import { EXPORTS, EXPORT_ORDER, useActivityExports } from '@/export/activityExports';
import type { ActivityEvent } from '@/data/types';
import { colors, noteDotColor } from '@/ui';
import { Btn, Hoverable, Page, PageHead, Panel, SkeletonRows, Table, TabStrip, WEmpty, WError, WText, type Column } from '../kit';
import { wspace } from '../theme';

/** What an empty filter says while the trail itself has rows, by the index of `ACTIVITY_FILTERS`. */
const NONE_UNDER: Readonly<Record<number, string>> = {
  1: 'No trades yet.',
  2: 'Nothing flagged as risk.',
  3: 'Nothing blocked.',
};

export function WebActivity() {
  const router = useRouter();
  const actFilter = useStore((s) => s.actFilter);
  const setActFilter = useStore((s) => s.setActFilter);
  const trail = useAsync(() => repos.activity.list(), []);
  const { data, loading, error, reload } = trail;
  useFreshOnReturn(trail);
  const { exportingWhich, exportNote, exportFile } = useActivityExports();

  // The row a notification asked for is marked; a filter it is not under widens to All until a tab is chosen.
  const { row: askedFor } = useLocalSearchParams<{ row?: string }>();
  const [released, setReleased] = useState<string>();
  const marked = askedFor && released !== askedFor ? askedFor : undefined;
  const hidden =
    marked !== undefined &&
    data !== undefined &&
    data.some((r) => r.id === marked) &&
    !filterActivity(data, actFilter).some((r) => r.id === marked);
  const showing = hidden ? 0 : actFilter;
  const rows = filterActivity(data ?? [], showing);

  const cols: Column<ActivityEvent>[] = [
    {
      key: 'when',
      label: 'When',
      width: 140,
      sort: (a, b) => (a.at ?? 0) - (b.at ?? 0),
      render: (r) => (
        <WText role="small" color={colors.ink55} numberOfLines={1}>
          {r.at ? stamp(r.at) : r.t}
        </WText>
      ),
    },
    {
      key: 'who',
      label: 'Who',
      width: 160,
      render: (r) => (
        <WText role="bodyStrong" color={colors.ink70} numberOfLines={1}>
          {plainAgent(r.agent)}
        </WText>
      ),
    },
    {
      key: 'what',
      label: 'What',
      flex: 1,
      render: (r) => (
        <View style={{ flexDirection: 'row', gap: wspace.x2 + 2, minWidth: 0, flex: 1 }}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              marginTop: 5,
              backgroundColor: noteDotColor[activityDot(r.kind)],
            }}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <WText role="bodyStrong" numberOfLines={1}>
              {plainAction(r.action)}
            </WText>
            {r.detail ? (
              <WText role="small" color={colors.ink50} numberOfLines={1}>
                {plainDetail(r.detail)}
              </WText>
            ) : null}
          </View>
        </View>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      width: 150,
      align: 'right',
      render: (r) =>
        r.amount ? (
          <WText
            role="num"
            figure="units"
            numberOfLines={1}
            color={
              activityAmountIsTransfer(r.kind) ? colors.ink : activityAmountIsCredit(r.amount) ? colors.up : colors.ink55
            }
          >
            {r.amount}
          </WText>
        ) : (
          <WText role="num" color={colors.ink28}>
            —
          </WText>
        ),
    },
    { key: 'tx', label: 'Transaction', width: 130, align: 'right', render: (r) => <TxLink event={r} /> },
  ];

  return (
    <Page maxWidth={1320}>
      <PageHead
        title="Activity"
        sub="What you and your agents did, and what was refused."
        right={
          <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
            {EXPORT_ORDER.map((kind) => (
              <Btn
                key={kind}
                icon="receipt"
                label={`${EXPORTS[kind].label} CSV`}
                tooltip={EXPORTS[kind].what}
                accessibilityLabel={`Export ${EXPORTS[kind].label} as CSV. ${EXPORTS[kind].what}`}
                loading={exportingWhich === kind}
                disabled={exportingWhich !== undefined}
                onPress={() => void exportFile(kind)}
              />
            ))}
          </View>
        }
      />
      {exportNote ? (
        <WText role="small" color={exportNote.failed ? colors.down : colors.warn} align="right">
          {exportNote.text}
        </WText>
      ) : null}
      <Panel
        flush
        title={
          <TabStrip
            label="Filter activity"
            tabs={ACTIVITY_FILTERS.map((f, i) => ({
              value: String(i),
              label: f,
              count: data ? filterActivity(data, i).length : undefined,
            }))}
            value={String(showing)}
            onChange={(v) => {
              if (askedFor) setReleased(askedFor);
              setActFilter(Number(v));
            }}
          />
        }
        testID="web-activity"
      >
        {loading && !data ? (
          <SkeletonRows count={8} height={52} />
        ) : error ? (
          <WError error={error} onRetry={reload} />
        ) : (
          <Table
            columns={cols}
            rows={rows}
            rowKey={(r) => r.id}
            scroll={false}
            rowHeight={56}
            selectedKey={marked}
            onRowPress={(r) => router.push(`/explain/${r.id}`)}
            rowLabel={(r) => `Why: ${plainAction(r.action)}`}
            empty={
              <WEmpty
                icon="activity"
                title={(data ?? []).length === 0 ? 'Nothing yet' : (NONE_UNDER[showing] ?? 'Nothing here.')}
                body={
                  (data ?? []).length === 0
                    ? 'Deposits, trades, agent runs and refusals are listed here as they happen.'
                    : undefined
                }
              />
            }
          />
        )}
      </Panel>
    </Page>
  );
}

/**
 * The receipt, where there is one: a link on a public chain, the bare signature on a fork or a local node, since a link
 * to an explorer that never saw the transaction reads as the transaction not being real.
 */
function TxLink({ event }: { event: ActivityEvent }) {
  const explorer = event.explorer;
  if (!explorer)
    return (
      <WText role="small" color={colors.ink28}>
        —
      </WText>
    );
  const ref =
    event.signature ??
    (explorer.startsWith('http') ? explorer.split('/').pop()?.split('?')[0] : explorer.split(':')[1]);
  const short = ref ? `${ref.slice(0, 4)}…${ref.slice(-4)}` : 'View';
  if (!explorer.startsWith('http'))
    return (
      <WText role="small" color={colors.ink45}>
        {short}
      </WText>
    );
  return (
    <Hoverable
      accessibilityRole="link"
      accessibilityLabel="View this transaction"
      onPress={() => void Linking.openURL(explorer)}
      hoverStyle={{ opacity: 0.8 }}
    >
      {(h) => (
        <WText role="smallStrong" color={h ? colors.ink : colors.ink55}>
          {`${short} ›`}
        </WText>
      )}
    </Hoverable>
  );
}
