/**
 * My strategies and earnings (2026-11-18): what you made and how it is doing live, what you earn from it, and what you
 * follow with a way to stop. Earnings are fees accrued and settled as the executor counts them (`/me/strategy-earnings`);
 * settling is a USDC transfer you sign, which this screen does not pretend to do for you.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import { apiReason } from '@/data/apiError';
import { day } from '@/format';
import {
  radius,
  alpha,
  Panel,
  Button,
  EmptyState,
  ErrorState,
  HeaderBar,
  IconButton,
  LoadingRows,
  Press,
  Price,
  Screen,
  Segmented,
  SignInPrompt,
  Tag,
  Text,
  colors,
  divider,
  money,
  pnlTone,
  size,
  space,
} from '@/ui';
import { strategyMarket, type MySubscription, type StrategyView } from '@/strategyMarket/api';
import { daysLive, instrumentSymbol, priceShort, returnPct } from '@/strategyMarket/format';
import { InstrumentMark, VerdictBadge } from '@/strategyMarket/parts';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';
import { TabFade } from '@/ui/TabFade';

type Tab = 'made' | 'following';

const STATUS: Record<StrategyView['status'], { label: string; bg: string; fg: string }> = {
  draft: { label: 'Draft', bg: colors.neutralBg, fg: colors.ink55 },
  listed: { label: 'Listed', bg: colors.accentBg, fg: colors.accent },
  unlisted: { label: 'Unlisted', bg: colors.neutralBg, fg: colors.ink55 },
};

export default function MyStrategies() {
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [tab, setTab] = useState<Tab>('made');
  const mine = useAsync(() => strategyMarket.mine(), []);
  const earnings = useAsync(() => strategyMarket.earnings(), []);
  const subs = useAsync(() => strategyMarket.subscriptions('active'), []);
  useFreshOnReturn(mine, earnings, subs);
  const made = mine.data?.strategies ?? [];
  const following = subs.data?.subscriptions ?? [];
  const logos = useLogos([
    ...made.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)),
    ...following.flatMap((s) => (s.instrument ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : [])),
  ]);
  const earnedBy = new Map<string, number>();
  for (const e of earnings.data?.asCreator.byStrategy ?? []) {
    earnedBy.set(e.strategyId, (earnedBy.get(e.strategyId) ?? 0) + e.accruedUsdc + e.settledUsdc);
  }

  const header = (
    <HeaderBar
      onBack={goBack}
      title={<Text variant="screenTitle">My strategies</Text>}
      right={<IconButton name="plus" accessibilityLabel="Make a strategy" onPress={() => router.push('/market/new')} />}
    />
  );

  if (signedOut) {
    return (
      <Screen>
        {header}
        <SignInPrompt text="Sign in to see your strategies and earnings." />
      </Screen>
    );
  }

  const e = earnings.data;
  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>{header}</View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s18, paddingBottom: space.s30, gap: space.s18 }}
      >
        {/* Sanctum's balance card (2026-11-19): what this person has earned as a creator, on the one lavender card. */}
        <Rise index={0} style={{ backgroundColor: colors.brandCard, borderRadius: radius.sheet, padding: space.s20, gap: space.s4 }}>
          <Text variant="meta" color={alpha(colors.brandCardInk, 0.7)}>
            Earned as a creator
          </Text>
          {earnings.error && !e ? (
            <ErrorState error={earnings.error} onRetry={earnings.reload} />
          ) : (
            <>
              {/* What you earned rolls in at its true value, and rolls changed digits over as fees accrue. */}
              <RollingNumber
                value={e ? money(e.asCreator.accruedUsdc + e.asCreator.settledUsdc) : '—'}
                variant="displayL"
                color={colors.brandCardInk}
                split
                roll
              />
              <Text variant="meta" color={alpha(colors.brandCardInk, 0.7)} figure="own">
                {e
                  ? `${money(e.asCreator.settledUsdc)} settled · ${money(e.asCreator.accruedUsdc)} accrued · you owe ${money(e.asSubscriber.owedUsdc)}`
                  : ' '}
              </Text>
            </>
          )}
        </Rise>
        <Rise index={1}>
          <Text variant="meta" color={colors.ink40} style={{ marginTop: -space.s8, paddingHorizontal: space.s4 }}>
            Fees build up as people follow. Each subscriber signs their own USDC payment.
          </Text>
        </Rise>

        <Rise index={2}>
          <Segmented<Tab>
            options={[
              { value: 'made', label: `Made${mine.data ? ` · ${made.length}` : ''}` },
              { value: 'following', label: `Following${subs.data ? ` · ${following.length}` : ''}` },
            ]}
            value={tab}
            onChange={setTab}
          />
        </Rise>

        <TabFade tab={tab}>
          {tab === 'made' ? (
            mine.error && !mine.data ? (
              <ErrorState error={mine.error} onRetry={mine.reload} />
            ) : !mine.data ? (
              <LoadingRows count={3} height={size.rowLg + space.s10} />
            ) : made.length === 0 ? (
              <EmptyState
                icon="strategies"
                title="Nothing made yet"
                text="Describe a strategy in a sentence, backtest it and list it. Its live record starts the moment it is listed."
                actionLabel="Make a strategy"
                onAction={() => router.push('/market/new')}
              />
            ) : (
              <Panel padding={space.s4} style={{ paddingHorizontal: space.s16 }}>
                {made.map((s, i) => (
                  <ListRise key={s.id} index={i} from={3}>
                    <MadeRow
                      s={s}
                      logos={logos}
                      earned={earnedBy.get(s.id) ?? 0}
                      last={i === made.length - 1}
                      onPress={() => router.push(`/market/${s.id}`)}
                    />
                  </ListRise>
                ))}
              </Panel>
            )
          ) : subs.error && !subs.data ? (
            <ErrorState error={subs.error} onRetry={subs.reload} />
          ) : !subs.data ? (
            <LoadingRows count={3} height={size.rowLg + space.s22} />
          ) : following.length === 0 ? (
            <EmptyState
              icon="compass"
              title="Not following anything"
              text="Subscribe to a listing and its signals come to you as proposals, inside the budget and limits you set."
              actionLabel="Browse the market"
              onAction={() => router.push('/market')}
            />
          ) : (
            <Panel padding={space.s4} style={{ paddingHorizontal: space.s16 }}>
              {following.map((s, i) => (
                <ListRise key={s.id} index={i} from={3}>
                  <FollowRow s={s} logos={logos} last={i === following.length - 1} onChanged={subs.reload} />
                </ListRise>
              ))}
            </Panel>
          )}
        </TabFade>
      </ScrollView>
    </Screen>
  );
}

function MadeRow({
  s,
  logos,
  earned,
  last,
  onPress,
}: {
  s: StrategyView;
  logos: Record<string, string | null>;
  earned: number;
  last: boolean;
  onPress: () => void;
}) {
  const st = STATUS[s.status];
  const live = s.forward.daysLive > 0;
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${s.title}, ${st.label}`}
      style={[{ flexDirection: 'row', gap: space.s12, paddingVertical: space.s14 }, last ? null : divider]}
    >
      <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} />
      <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <Text variant="rowPrimary" numberOfLines={1} style={{ flex: 1 }}>
            {s.title}
          </Text>
          <Price variant="rowPrimary" figure="market" tone={live ? pnlTone(s.forward.returnPct, 1) : 'neutral'}>
            {s.status === 'draft' || !live ? '—' : returnPct(s.forward.returnPct)}
          </Price>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          <Tag label={st.label} small colors={{ bg: st.bg, fg: st.fg }} />
          <VerdictBadge verdict={s.luck?.verdict} />
          <Text variant="secondarySm" color={colors.ink55} numberOfLines={1} style={{ flex: 1 }} align="right">
            {s.status === 'draft' ? (s.backtestCurrent ? 'Backtested' : 'Not backtested') : daysLive(s.forward.daysLive)}
          </Text>
        </View>
        <Text variant="secondarySm" color={colors.ink55} numberOfLines={1} figure="own">
          {s.subscribers} subscriber{s.subscribers === 1 ? '' : 's'} · {priceShort(s.price)} · earned {money(earned)}
        </Text>
      </View>
    </Press>
  );
}

function FollowRow({
  s,
  logos,
  last,
  onChanged,
}: {
  s: MySubscription;
  logos: Record<string, string | null>;
  last: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const latest = s.deliveries[0];

  async function stop() {
    setBusy(true);
    setError(undefined);
    try {
      await strategyMarket.unsubscribe(s.strategyId, s.agentId);
      onChanged();
    } catch (e) {
      setError(apiReason(e) ?? 'The executor did not end this subscription.');
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <View style={[{ paddingVertical: space.s14, gap: space.s10 }, last ? null : divider]}>
      <Press
        onPress={() => router.push(`/market/${s.strategyId}`)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${s.strategyTitle ?? 'this strategy'}`}
        style={{ flexDirection: 'row', gap: space.s12 }}
      >
        {s.instrument ? <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} /> : null}
        <View style={{ flex: 1, minWidth: 0, gap: space.s4 }}>
          <View style={{ flexDirection: 'row', gap: space.s10 }}>
            <Text variant="rowPrimary" numberOfLines={1} style={{ flex: 1 }}>
              {s.strategyTitle ?? 'A strategy'}
            </Text>
            <Price variant="rowPrimary" figure="own" tone={pnlTone(s.paperPnlUsdc)}>
              {money(s.paperPnlUsdc, { signed: true })}
            </Price>
          </View>
          <Text variant="secondarySm" color={colors.ink55} numberOfLines={1} figure="own">
            {money(s.budgetUsdc)} budget · {s.autoExecute ? 'runs in your limits' : 'asks first'}
            {s.agentId ? ' · by your agent' : ''} · since {day(Date.parse(s.startedAt))}
          </Text>
          <Text variant="secondarySm" color={colors.ink55} numberOfLines={1} figure="own">
            {priceShort(s.price)} · {money(s.fees.owedUsdc)} owed · {money(s.fees.settledUsdc)} paid
          </Text>
          {latest ? (
            <Text variant="footnote" color={colors.ink45} numberOfLines={2}>
              Last signal: {latest.detail}
            </Text>
          ) : (
            <Text variant="footnote" color={colors.ink45}>
              No signal since you subscribed.
            </Text>
          )}
        </View>
      </Press>
      {error ? (
        <Text variant="secondarySm" color={colors.warn}>
          {error}
        </Text>
      ) : null}
      {confirm ? (
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
          <View style={{ flex: 1 }}>
            <Button label="Keep it" variant="secondary" height={size.ghost} onPress={() => setConfirm(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Stop following" variant="short" height={size.ghost} loading={busy} onPress={stop} />
          </View>
        </View>
      ) : (
        <Press
          onPress={() => setConfirm(true)}
          accessibilityRole="button"
          accessibilityLabel={`Unsubscribe from ${s.strategyTitle ?? 'this strategy'}`}
          hitHeight={size.hit}
          style={{ alignSelf: 'flex-start' }}
        >
          <Text variant="control" color={colors.accent}>
            Unsubscribe
          </Text>
        </Press>
      )}
    </View>
  );
}
