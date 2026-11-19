/**
 * Why the agent took a trade, on the desktop (2026-11-13): a dialog over Activity, opened from a row of the trail.
 *
 * Read back from what the agent wrote down at the moment it decided (`/activity/:seq/explain`), never recomputed now: a
 * fresh analysis would be what the agent would do today, presented as the reason it acted then. A row with no record
 * says so, and does not guess whether it was a trade placed by hand or one from before the agent kept its reasons.
 */
import React from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { plainAgent } from '@/format/activity';
import { explainLines, type TradeExplanation } from '@/bot/explain';
import { colors } from '@/ui';
import { Btn, SkeletonRows, WError, WText } from '../kit';
import { WDialog, WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebExplain() {
  const { seq } = useLocalSearchParams<{ seq: string }>();
  const read = useAsync(() => api.get<TradeExplanation>(`/activity/${encodeURIComponent(seq ?? '')}/explain`), [seq]);
  const found = read.data;
  /*
   * "View transaction" only where there is a chain to check it on. A `fork:` or `local:` label is the reference in
   * plain text: linking it to an explorer would 404 and read as the trade not being real.
   */
  const explorer = found && found.status !== 'no_record' ? found.explorer : undefined;
  const link = explorer?.startsWith('http') ? explorer : undefined;
  return (
    <WDialog
      title="Why this trade"
      sub="What the agent wrote down when it decided, read back as it was."
      width={560}
      testID="web-explain"
      footer={
        link ? (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Btn icon="external" label="View transaction" onPress={() => void Linking.openURL(link)} />
          </View>
        ) : undefined
      }
    >
      {read.error ? (
        <WError error={read.error} onRetry={read.reload} />
      ) : read.loading && !found ? (
        <SkeletonRows count={5} height={36} />
      ) : !found ? null : found.status === 'no_record' ? (
        <>
          <WNote tone="warn">
            No decision record was stored for this one, so there is nothing to show. Only the autonomous agent writes
            down why it acted; a trade placed by hand has no reasoning behind it to read back.
          </WNote>
          <Line label="Recorded by" value={plainAgent(found.agent)} last />
        </>
      ) : (
        <>
          {/* The agent's own sentence, as it wrote it: not re-worded to match how the trade turned out. */}
          <WNote tone="ok">{found.record.opening}</WNote>
          <WText role="body" color={colors.ink70}>
            {found.record.reason}
          </WText>
          <View
            style={{
              borderRadius: wradius.control,
              borderWidth: 1,
              borderColor: wcolor.border,
              paddingHorizontal: wspace.x3,
            }}
          >
            {explainLines(found.record).map((line, i, all) => (
              <Line key={line.label} label={line.label} value={line.value} last={i === all.length - 1} />
            ))}
          </View>
          {explorer && !link ? (
            <WText role="micro" color={colors.ink45} selectable>
              {`Local transaction ${explorer.split(':')[1]?.slice(0, 10) ?? ''}…, on a network with no public explorer.`}
            </WText>
          ) : null}
        </>
      )}
    </WDialog>
  );
}

function Line({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        minHeight: 40,
        paddingVertical: wspace.x2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <WText role="body" color={colors.ink55} style={{ flex: 1 }}>
        {label}
      </WText>
      <WText role="bodyStrong" align="right" style={{ flexShrink: 1 }}>
        {value}
      </WText>
    </View>
  );
}
