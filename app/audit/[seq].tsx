/**
 * One entry from the trail, with everything it committed to.
 *
 * Activity is a list, and a list has room for a line each. This is the row expanded: what was done,
 * what moved, the signature if there was one, and where to go and check it — which is the whole
 * claim the trail makes and the part a list cannot fit.
 *
 * `explorer` is rendered exactly as the server sends it. On a fork or a local chain it comes back as
 * a `fork:` label rather than a URL, deliberately: a link to a block explorer that has never seen
 * the transaction 404s, and a 404 reads as the transaction not being real rather than the network
 * not being public.
 */
import React from 'react';
import { when } from '@/format';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  AmountHero,
  ArtHero,
  ErrorState,
  Fill,
  HeaderBar,
  Panel,
  PanelIcon,
  PanelRow,
  Placeholder,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';

const EMPTY_ART = require('../../assets/art/notifications-bell.png');

export default function AuditEntry() {
  const goBack = useGoBack();
  /*
   * `seq` is the entry's sequence number, and matching it against `id` is correct: `/activity`
   * answers each row's `id` as `String(seq)` (server/src/routes/index.ts), which is also the value
   * `/audit/chain` links here with.
   *
   * What was wrong was the claim when it is missing. `/activity` returns only the newest entries, so
   * an older sequence number is in the trail and simply not in this list — and the screen said "No
   * entry with that sequence number is in the trail." It now says what it looked through.
   */
  const { seq } = useLocalSearchParams<{ seq: string }>();
  const { data, loading, error, reload } = useAsync(() => repos.activity.list(), []);
  const entry = (data ?? []).find((e) => e.id === seq);
  const searched = (data ?? []).length;

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Entry {seq}</Text>} />
      </View>

      <Fill style={{ marginTop: space.s16, paddingHorizontal: space.gutter }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Placeholder height={170} />
        ) : !entry ? (
          <ArtHero
            art={EMPTY_ART}
            title={searched === 0 ? 'No entries yet' : 'Not in the latest entries'}
            line={searched === 0 ? 'The trail has no entries yet.' : `Entry ${seq ?? ''} is not among the latest ${searched}.`}
          />
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: space.s30, gap: space.s14 }}
          >
            {/* A receipt (2026-11-19): what moved, if anything, as the one big figure; then what happened and who did it. */}
            {/* Empty when the event moved no money — which is most of them, and is the point. */}
            {entry.amount ? <AmountHero figure={entry.amount} sub={entry.action} /> : null}
            <Panel title={entry.amount ? undefined : entry.action} mark={entry.amount ? undefined : <PanelIcon name="receipt" />}>
              <Text variant="body" color={colors.ink70}>
                {entry.detail}
              </Text>
              <View style={{ marginTop: space.s8 }}>
                <PanelRow label="By" value={entry.agent} />
                <PanelRow label="When" value={entry.at ? when(entry.at) : entry.t} tone="muted" />
                <PanelRow label="Kind" value={entry.kind} tone="muted" />
              </View>
            </Panel>

            {entry.signature ? (
              <Panel title="Transaction" mark={<PanelIcon name="external" />}>
                <Text variant="meta" selectable>
                  {entry.signature}
                </Text>
                {entry.explorer ? (
                  <Text variant="meta" color={colors.ink40} style={{ marginTop: space.s8 }}>
                    {/*
                      As sent. A `fork:` label instead of a URL is the server saying this chain has no public explorer,
                      better than a link that 404s and makes a real transaction look fabricated.
                    */}
                    {entry.explorer}
                  </Text>
                ) : null}
              </Panel>
            ) : (
              <Text variant="meta" align="center">
                No transaction. This entry records something the agent decided, not something it sent, which is why the
                trail has more rows than the chain does.
              </Text>
            )}
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
