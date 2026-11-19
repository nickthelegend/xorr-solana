/**
 * Screen 15 — Activity / audit log. screens.md Group D.
 *
 * Filter pills All / Trades / Risk / Blocked. Rows: an 8pt classification dot (up acted /
 * warn risk / down blocked), action + detail + "{agent} · {time}", the on-chain receipt
 * where there is one, and a right-aligned amount (up for credits, ink55 for debits, plain ink
 * for money moved between your own accounts).
 *
 * "The structured trail is the compliance artifact, so it stays a first-class action" — the
 * exports really export (PLAN.md 12.11); they are not decorative buttons. They sit at the end
 * of the trail, not pinned under it (`ExportSection`).
 *
 * [G41] The `yield` row was orphaned by the original filter map; state/derived.ts folds it
 * into Trades so every row is reachable from a tab.
 *
 * 2026-11-19 (mono-proto, Sanctum's lists): rows lead with an icon circle in the kind's colour, the title on one line,
 * the detail capped at two grey lines, and the time over the amount on the right; the filters are Home's chips and the
 * exports one grey panel.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Icon, type IconName } from '@/design/Icon';
import {
  BackButton,
  ChipTabs,
  EmptyList,
  ErrorState,
  Fill,
  LoadingRows,
  Panel,
  Press,
  Price,
  Screen,
  Text,
  colors,
  divider,
  noteDotColor,
  radius,
  space,
} from '@/ui';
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
import { EXPORTS, EXPORT_ORDER, useActivityExports, type ExportKind } from '@/export/activityExports';
import { useDesktop } from '@/desktop/useDesktop';
import { WebActivity } from '@/web/activity/WebActivity';
import { useRefreshControl } from '@/ui/useRefreshControl';
import { useStore } from '@/state/store';
import { useGoBack } from '@/nav/useGoBack';
import { plainAction, plainAgent, plainDetail } from '@/format/activity';
import { clock } from '@/format';

const MARK = 36;
/*
 * A `risk` row is a change to what the agent may risk (a subscription, a signal budget, a limit), not a warning, so it
 * wears a plain shield in ink (2026-11-19); the amber triangle made every budget change read as an alarm.
 */
const KIND_ICON: Readonly<Record<'acted' | 'risk' | 'blocked', IconName>> = {
  acted: 'check',
  risk: 'shield',
  blocked: 'close',
};
const kindColor = (dot: 'acted' | 'risk' | 'blocked') => (dot === 'risk' ? colors.ink : noteDotColor[dot]);
/** Today's rows by the clock ("1:29 PM"), older ones by the day ("Nov 18"), so the time fits the right column. */
function shortWhen(ms: number): string {
  return new Date(ms).toDateString() === new Date().toDateString()
    ? clock(ms)
    : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** What an empty filter says while the trail itself has rows, by the index of `ACTIVITY_FILTERS`. */
const NONE_UNDER: Readonly<Record<number, string>> = {
  1: 'No trades yet.',
  2: 'Nothing flagged as risk.',
  3: 'Nothing blocked.',
};

/**
 * "Check it on chain" — when there is a chain to check it on.
 *
 * `explorerTx` returns a real URL on a public network and a `fork:`/`local:` label
 * otherwise. Both are shown; only the first is tappable. Pretending a local transaction has
 * an explorer entry would be the sort of small dishonesty this whole screen exists to make
 * impossible.
 */
function ExplorerLink({ explorer }: { explorer: string }) {
  const isUrl = explorer.startsWith('http');
  if (!isUrl) {
    // The hash alone: which network it is on is not named off the money screens (PLAN.md O3).
    const ref = explorer.split(':')[1];
    return (
      <Text variant="footnote" color={colors.ink55}>
        {`${ref?.slice(0, 10) ?? ''}…`}
      </Text>
    );
  }
  return (
    <Press
      onPress={() => void Linking.openURL(explorer)}
      accessibilityRole="link"
      accessibilityLabel="View this transaction"
      hitHeight={24}
    >
      <Text variant="footnote" color={colors.ink55}>
        View transaction ›
      </Text>
    </Press>
  );
}

/** The desktop web draws the trail as a table at laptop widths (2026-10-01); the phone layout is unchanged. */
export default function Activity() {
  return useDesktop() ? <WebActivity /> : <MobileActivity />;
}

function MobileActivity() {
  const goBack = useGoBack();
  const router = useRouter();
  const actFilter = useStore((s) => s.actFilter);
  const setActFilter = useStore((s) => s.setActFilter);
  const trail = useAsync(() => repos.activity.list(), []);
  const { data, loading, error, reload } = trail;
  // The agents go on acting while nobody is looking: read the trail again on return (FEATURES.md #27).
  useFreshOnReturn(trail);
  // Pulling down is the gesture people already try on a list of things that keep changing.
  const refresh = useRefreshControl(reload);
  /** The three files, fetched and delivered by the same code the desktop page uses (`src/export/activityExports.ts`). */
  const { exportingWhich, exportNote, exportFile } = useActivityExports();

  /*
   * The row a notification asked for.
   *
   * A tapped push carries the audit row it recorded (`notifications/routes.ts`), and landing at the
   * top of a hundred rows is not "opening the thing it is about". The list scrolls to it and marks
   * it until the reader takes over.
   */
  const { row: askedFor } = useLocalSearchParams<{ row?: string }>();
  const scroller = useRef<ScrollView>(null);
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  /*
   * Which addressed row the reader has scrolled away from.
   *
   * Set from the scroll gesture — an event, never an effect. The param stays in the URL for as long
   * as the screen is mounted, so without releasing it the list would drag itself back to that row
   * every time the reader scrolled away, which is the behaviour of a screen that will not let go.
   */
  const [released, setReleased] = useState<string>();
  const marked = askedFor && released !== askedFor ? askedFor : undefined;

  /*
   * A filter the addressed row is not under would hide it.
   *
   * A push about a blocked trade opens a list the reader last left on "Trades", while the row it
   * names is filed under "Blocked". Widening to All is the one move that cannot fail to show it.
   *
   * DERIVED rather than written: setting the filter from an effect would cascade a render and,
   * worse, would overwrite a choice the reader made afterwards. As a derivation it applies only
   * while the row is still marked, so the first deliberate tap on a pill takes it back.
   */
  const addressedIsHidden =
    marked !== undefined &&
    data !== undefined &&
    data.some((r) => r.id === marked) &&
    !filterActivity(data, actFilter).some((r) => r.id === marked);
  const showing = addressedIsHidden ? 0 : actFilter;

  const rows = filterActivity(data ?? [], showing);

  // Once the row has a measured offset under the filter now showing, put it on screen. A scroll is
  // a side effect on a ref, not a state write, so it does not cascade.
  useEffect(() => {
    if (!marked) return;
    const y = offsets[marked];
    if (y === undefined) return;
    scroller.current?.scrollTo({ y: Math.max(0, y - space.s12), animated: true });
  }, [marked, offsets]);

  const measure = useCallback(
    (id: string, y: number) => setOffsets((prev) => (prev[id] === y ? prev : { ...prev, [id]: y })),
    [],
  );


  return (
    <Screen>
      {/*
        A pushed screen needs a way back that is visible.

        This had none: the only exit was iOS's edge-swipe, which is undiscoverable and does not
        exist on web at all. Same header as History, which had it right.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={() => goBack()} />
        <View style={{ flex: 1 }}>
          <Text variant="screenTitle">Activity</Text>
        </View>
      </View>
      <Text variant="meta" style={{ marginTop: space.s6 }}>
        What agents did, and didn’t.
      </Text>

      <ChipTabs
        testID="activity-filters"
        options={ACTIVITY_FILTERS.map((f, i) => ({ value: String(i), label: f }))}
        // `showing`, not the stored filter: while a notification's row is being shown the list
        // is widened to All, and a chip claiming otherwise would be describing a different list.
        value={String(showing)}
        onChange={(v) => {
          if (askedFor) setReleased(askedFor);
          setActFilter(Number(v));
        }}
        style={{ marginTop: space.s14 }}
      />

      <Fill style={{ marginTop: space.s10 }}>
        {loading && !data ? (
          <LoadingRows count={5} height={72} />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (data ?? []).length === 0 ? (
          <EmptyList list="activity" />
        ) : (
          <ScrollView
            ref={scroller}
            refreshControl={refresh.control}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: space.s20 }}
            // The reader has taken over. The mark has done its job and stops following them.
            onScrollBeginDrag={() => askedFor && setReleased(askedFor)}
          >
            {/* A pull that failed says so, over the rows it could not replace. A success says nothing. */}
            {refresh.notice}
            {rows.length === 0 ? (
              /* The trail has rows, just none of this kind: "Nothing yet." and a push to start buying would deny the rest. */
              <EmptyList list="activity" text={NONE_UNDER[showing] ?? 'Nothing here.'} />
            ) : null}
            {rows.map((r) => {
              /*
                Green for a trade's money only (2026-09-25). Funding an agent's wallet, or taking money back from it,
                moves money between your own accounts: in profit green "$10.00" read as ten dollars made. Those rows are
                drawn in plain ink; a trade keeps the credit/debit colours it always had.
              */
              const amountColor = activityAmountIsTransfer(r.kind)
                ? colors.ink
                : activityAmountIsCredit(r.amount)
                  ? colors.accent
                  : colors.ink55;
              return (
                /*
                  Every row opens its own explanation, including the ones with nothing to explain.

                  Tapping only the agent's trades would mean the rows that ANSWER are the rows that
                  respond to touch, so a person learns what the agent did by discovering which rows
                  move. Nothing on this list says which is which, and the honest answer — "no
                  reasoning was stored for this one" — is worth arriving at deliberately rather
                  than by finding a row that does not react.
                */
                <Press
                  key={r.id}
                  onPress={() => router.push(`/explain/${r.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Why: ${plainAction(r.action)}`}
                  // Where this row sits in the list, so a notification naming it can be scrolled to.
                  onLayout={(e) => measure(r.id, e.nativeEvent.layout.y)}
                  style={[
                    { flexDirection: 'row', gap: space.s12, paddingVertical: space.s12 },
                    divider,
                    /*
                      The row the notification was about, said in the one way a list can say it.
                      `surfaceAlt` is the design system's own "this one" — the same ink selection
                      uses — so nothing here is a colour invented for this screen.
                    */
                    r.id === marked
                      ? {
                          backgroundColor: colors.surfaceAlt,
                          borderRadius: radius.card,
                          paddingHorizontal: space.s12,
                        }
                      : null,
                  ]}
                >
                  {/* Sanctum's row mark: an icon circle, in the colour the trail already gives each kind. */}
                  <View
                    style={{
                      width: MARK,
                      height: MARK,
                      borderRadius: MARK / 2,
                      backgroundColor: colors.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name={KIND_ICON[activityDot(r.kind)]} size={16} color={kindColor(activityDot(r.kind))} strokeWidth={2.4} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                    <Text variant="rowTitle" numberOfLines={1}>
                      {plainAction(r.action)}
                    </Text>
                    <Text variant="meta" numberOfLines={2}>
                      {plainDetail(r.detail)}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                      <Text variant="label" color={colors.ink45} numberOfLines={1} style={{ flexShrink: 1 }}>
                        {plainAgent(r.agent)}
                      </Text>
                      {/*
                        The receipt, where there is one. A tappable link on a public chain; a
                        plain label on a fork or a local node, because a link to an explorer
                        that has never seen the transaction reads as the transaction not being
                        real.
                      */}
                      {r.explorer ? <ExplorerLink explorer={r.explorer} /> : null}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: space.s2, maxWidth: 120 }}>
                    <Text variant="label" color={colors.ink45} numberOfLines={1}>
                      {r.at ? shortWhen(r.at) : r.t}
                    </Text>
                    {r.amount ? (
                      // What moved, in dollars or in a token's units — "$1,234.56 USDC" — hides while balances are hidden.
                      <Price color={amountColor} figure="units" variant="rowValue">
                        {r.amount}
                      </Price>
                    ) : null}
                  </View>
                </Press>
              );
            })}
            <ExportSection busy={exportingWhich} note={exportNote} onExport={(which) => void exportFile(which)} />
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}

/**
 * The three files, at the end of the trail rather than pinned under it (2026-09-25).
 *
 * Three full-width buttons stood under the list for good and took a quarter of a phone's screen from the one thing this
 * screen is for. They are still three — each file answers a different question for a different reader (see `EXPORTS`)
 * — but as rows after the last event, each saying what is in it, so the feed gets the whole screen and the files are
 * where someone who has read to the end reaches for them. One file at a time: they share one note, said under them.
 */
function ExportSection({
  busy,
  note,
  onExport,
}: {
  busy: ExportKind | undefined;
  note: { text: string; failed: boolean } | undefined;
  onExport: (which: ExportKind) => void;
}) {
  return (
    <View style={{ marginTop: space.s24 }}>
      <Panel title="Export" sub="The trail as files, for your records">
        {EXPORT_ORDER.map((kind) => (
          <Press
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={`Export ${EXPORTS[kind].label} as CSV`}
            // While one is on its way the others wait: a second tap would overwrite the first one's note.
            disabled={!!busy}
            onPress={() => onExport(kind)}
            style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="rowTitle" numberOfLines={1}>
                {EXPORTS[kind].label}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                {EXPORTS[kind].what}
              </Text>
            </View>
            {busy === kind ? (
              <ActivityIndicator size="small" color={colors.ink55} />
            ) : (
              <Text variant="pill" color={colors.accent}>
                CSV
              </Text>
            )}
          </Press>
        ))}
      </Panel>
      {note ? (
        <Text
          variant="secondarySm"
          color={note.failed ? colors.down : colors.warn}
          style={{ marginTop: space.s10 }}
        >
          {note.text}
        </Text>
      ) : null}
    </View>
  );
}
