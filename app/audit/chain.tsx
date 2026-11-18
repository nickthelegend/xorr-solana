/**
 * Whether the audit trail has been edited.
 *
 * Every row in `audit_log` carries the hash of the row before it, so changing any past entry breaks
 * every hash after it. That property is the whole reason the trail is worth anything, and until now
 * the only way to test it was to curl `/activity/verify`.
 *
 * The screen states the result and the count it was computed over. A green tick with no number
 * behind it would be the same unfalsifiable reassurance this app exists to argue against — "we
 * checked" means nothing without "we checked these".
 *
 * A break is reported with the sequence number where it happens, and is explicitly NOT offered a
 * repair. A chain you can mend is a chain that proves nothing.
 */
import React from 'react';
import { stamp } from '@/format';
import { isSolana } from '@/chain';
import { useGoBack } from '@/nav/useGoBack';
import { ScrollView, View } from 'react-native';
import {
  Button,
  ErrorState,
  Fill,
  HeaderBar,
  ListRow,
  Panel,
  PanelIcon,
  Placeholder,
  Screen,
  StatPair,
  StatPanel,
  Text,
  colors,
  space,
} from '@/ui';
import { useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { system } from '@/data/system';
import { repos } from '@/data';

export default function AuditChain() {
  const goBack = useGoBack();
  const router = useRouter();
  const { data, loading, error, reload } = useAsync(() => system.auditChain(), []);
  /*
   * The rows the count above is about.
   *
   * `/audit/[seq]` had no way in — it was written and then reachable only by typing a URL, which is
   * the orphan this whole set was supposed to avoid. Listing the entries here is also the better
   * shape: a screen that says "168 entries verify" should be able to show you one.
   */
  const entries = useAsync(() => repos.activity.list(), []);

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">The trail</Text>} />

      <Fill style={{ marginTop: space.s8 }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Placeholder height={160} />
        ) : !data ? null : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: space.s30, gap: space.s12 }}
          >
            {/*
              Sanctum's status sheet (2026-11-19). Three headlines, not two: "someone edited this" and "two writers raced"
              are different facts and the server distinguishes them deliberately; collapsing both to "Broken" would make a
              concurrency bug read as tampering, the single most alarming thing this screen could say wrongly.
            */}
            <View style={{ alignItems: 'center', paddingVertical: space.s12, gap: space.s6 }}>
              <PanelIcon
                name={data.ok ? 'shield' : 'warning'}
                size={64}
                tone={data.ok ? 'accent' : data.kind === 'content' ? 'down' : 'muted'}
              />
              <Text
                variant="title"
                color={data.ok ? colors.ink : data.kind === 'content' ? colors.down : colors.warn}
                style={{ marginTop: space.s6 }}
              >
                {data.ok ? 'Unbroken' : data.kind === 'content' ? 'Edited' : 'Forked'}
              </Text>
              <Text variant="body" color={colors.ink70} align="center">
                {data.ok
                  ? `${data.checked} entries, each one committing to the hash of the entry before it.`
                  : data.kind === 'content'
                    ? `Entry ${data.brokenAtSeq ?? '—'} does not hash to its own contents. Something changed a record after it was written.`
                    : `Entry ${data.brokenAtSeq ?? '—'} does not point at the one before it. Two writers claimed the same predecessor — damage, not an edit.`}
              </Text>
            </View>

            {/*
              `intact` is worth showing even when the chain holds: it is the count of rows whose CONTENTS still verify,
              which is a different question from whether the links line up.
            */}
            <StatPair>
              <StatPanel label="Entries checked" value={String(data.checked)} caption="Linked hash to hash" />
              <StatPanel
                label="Still intact"
                value={`${data.intact} of ${data.checked}`}
                tone={data.intact === data.checked ? 'ink' : 'down'}
                caption="Hash to their own contents"
              />
            </StatPair>

            {/*
              Why there is no "repair" button: recomputing the hashes would make the trail verify again while proving
              nothing, which is exactly what an edited trail would want, and a fork stays forked because the trail is
              append-only (PLAN.md O3).
            */}
            <Text variant="meta" align="center">
              A broken chain can be reported, never repaired.
            </Text>

            {/*
              The half of the claim that does not depend on trusting us: the head hash in a contract at a named block.
              Not on Solana (2026-09-23): nothing anchors the trail there, and `/audit/anchor` is a Base screen.
            */}
            {isSolana ? null : (
              <Panel title="On chain" sub="That check is ours. The latest hash is also on chain, where anyone can read it." mark={<PanelIcon name="external" />}>
                <Button label="See it on chain" variant="ghost" onPress={() => router.push('/audit/anchor')} style={{ marginTop: space.s6 }} />
              </Panel>
            )}

            <Panel title="Latest entries" mark={<PanelIcon name="history" />} action={{ label: 'Full trail', onPress: () => router.push('/activity') }}>
              {(entries.data ?? []).slice(0, 25).map((e, i, all) => (
                <ListRow
                  key={e.id}
                  onPress={() => router.push(`/audit/${e.id}`)}
                  title={e.action}
                  meta={`${e.agent} · ${e.at ? stamp(e.at) : e.t}`}
                  value={e.amount ? e.amount : e.kind}
                  valueFigure="own"
                  divider={i < all.length - 1}
                />
              ))}
              {entries.data && entries.data.length === 0 ? <Text variant="meta">No entries yet.</Text> : null}
            </Panel>
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
