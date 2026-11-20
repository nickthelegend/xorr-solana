/**
 * My strategies (2026-11-20, v10): what you keep from selling strategies after XORR's marketplace fee, and three tabs —
 * Made (your listings and drafts; a draft opens the sell flow), Earned (each listing's gross, fee and net, settled or
 * accrued) and You owe (fees you owe creators, paid by a transfer you sign). What you copy is on My copies.
 *
 * Every figure is the executor's (`/me/market-strategies`, `/me/strategy-earnings`).
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { useSignedOut } from '@/auth/useSignedOut';
import { day } from '@/format';
import {
  Button,
  ChipTabs,
  EmptyLine,
  ErrorState,
  HeaderBar,
  LoadingRows,
  NavRow,
  NoticeCard,
  Press,
  Screen,
  Sheet,
  SignInPrompt,
  Text,
  colors,
  divider,
  money,
  pnlTone,
  space,
} from '@/ui';
import { HeaderIcon } from '@/trade/AssetDetail';
import { RollingNumber } from '@/ui/RollingNumber';
import { strategyMarket, type Earnings, type StrategyView } from '@/strategyMarket/api';
import { VERDICT_LABEL, daysLive, instrumentSymbol, priceShort, returnPct, shortHash } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { KV, Tile, Tiles } from '@/strategyMarket/flow';
import { useSettle } from '@/strategyMarket/useSettle';

type Tab = 'made' | 'earned' | 'owe';

export default function MyStrategies() {
  const goBack = useGoBack();
  const router = useRouter();
  const signedOut = useSignedOut();
  const [tab, setTab] = useState<Tab>('made');
  const mine = useAsync(() => strategyMarket.mine(), []);
  const earnings = useAsync(() => strategyMarket.earnings(), []);
  useFreshOnReturn(mine, earnings);
  const made = mine.data?.strategies ?? [];
  const logos = useLogos(made.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)));
  const e = earnings.data;

  const header = (
    <HeaderBar
      onBack={goBack}
      title={<Text variant="title">My strategies</Text>}
      right={<HeaderIcon name="plus" label="Sell a strategy" onPress={() => router.push('/market/new')} />}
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

  const owed = (e?.asSubscriber.fees ?? []).filter((f) => f.status === 'accrued');
  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>{header}</View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s14, paddingBottom: space.s30, gap: space.s14 }}
      >
        {/* What you keep, after XORR's fee: the one big figure. */}
        <View style={{ gap: space.s2 }}>
          <Text variant="meta">You keep</Text>
          {earnings.error && !e ? (
            <ErrorState error={earnings.error} onRetry={earnings.reload} />
          ) : (
            <RollingNumber value={e ? money(e.asCreator.net ?? e.asCreator.accruedUsdc + e.asCreator.settledUsdc) : '—'} variant="displayL" figure="own" split roll />
          )}
          <Text variant="meta">{e?.marketFeePct !== undefined ? `after XORR’s ${e.marketFeePct}% marketplace fee` : ' '}</Text>
        </View>
        <Tiles>
          <Tile label="Earned" value={e ? money(e.asCreator.gross ?? e.asCreator.accruedUsdc + e.asCreator.settledUsdc) : '—'} />
          <Tile label="XORR fee" value={e && e.asCreator.marketFee !== undefined ? money(e.asCreator.marketFee) : '—'} />
          <Tile label="Settled" value={e ? money(e.asCreator.settledUsdc) : '—'} />
          <Tile label="You owe" value={e ? money(e.asSubscriber.owedUsdc) : '—'} />
        </Tiles>
        <NavRow icon="copy" title="My copies" onPress={() => router.push('/market/copies')} />

        <ChipTabs
          options={[
            { value: 'made', label: 'Made', badge: mine.data ? String(made.length) : undefined },
            { value: 'earned', label: 'Earned' },
            { value: 'owe', label: 'You owe', badge: e ? String(owed.length) : undefined },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'made' ? (
          mine.error && !mine.data ? (
            <ErrorState error={mine.error} onRetry={mine.reload} />
          ) : !mine.data ? (
            <LoadingRows count={3} height={68} />
          ) : made.length === 0 ? (
            <EmptyLine title="Nothing made yet" action="Sell a strategy" onAction={() => router.push('/market/new')} />
          ) : (
            <View>
              {made.map((s, i) => (
                <MadeRow
                  key={s.id}
                  s={s}
                  logos={logos}
                  last={i === made.length - 1}
                  onPress={() =>
                    s.status === 'draft'
                      ? router.push({ pathname: '/market/new', params: { id: s.id } })
                      : router.push({ pathname: '/market/[id]', params: { id: s.id } })
                  }
                />
              ))}
            </View>
          )
        ) : tab === 'earned' ? (
          <Earned e={e} loading={earnings.loading} />
        ) : (
          <Owe e={e} loading={earnings.loading} onSettled={earnings.reload} />
        )}
      </ScrollView>
    </Screen>
  );
}

function MadeRow({ s, logos, last, onPress }: { s: StrategyView; logos: Record<string, string | null>; last: boolean; onPress: () => void }) {
  const live = s.forward.daysLive > 0;
  const tone = live ? pnlTone(s.forward.returnPct, 1) : 'neutral';
  const state = s.status === 'draft' ? (s.backtestCurrent ? 'Draft · backtested' : 'Draft') : s.status === 'unlisted' ? 'Unlisted' : daysLive(s.forward.daysLive);
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${s.title}, ${state}`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68, paddingVertical: space.s10 }, last ? null : divider]}
    >
      <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={44} />
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {s.title}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {`${state}${s.status !== 'draft' ? ` · ${s.subscribers} copying · ${priceShort(s.price)}` : s.luck ? ` · ${VERDICT_LABEL[s.luck.verdict]}` : ''}`}
        </Text>
      </View>
      {s.status === 'draft' ? (
        <Text variant="pill" color={colors.ink}>
          List
        </Text>
      ) : (
        <Text variant="rowValue" color={tone === 'up' ? colors.up : tone === 'down' ? colors.down : colors.ink} style={{ fontVariant: ['tabular-nums'] }}>
          {live ? returnPct(s.forward.returnPct) : '—'}
        </Text>
      )}
    </Press>
  );
}

/** Each listing's fees: what subscribers paid, XORR's share, and what you keep. */
function Earned({ e, loading }: { e?: Earnings; loading: boolean }) {
  if (!e) return loading ? <LoadingRows count={2} height={68} /> : null;
  const rows = e.asCreator.byStrategy;
  if (rows.length === 0) return <EmptyLine title="No fees yet" line="They start when someone copies a listing" />;
  return (
    <View>
      {rows.map((r, i) => (
        <View
          key={`${r.strategyId}-${r.kind}`}
          style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68, paddingVertical: space.s10 }, i === rows.length - 1 ? null : divider]}
        >
          <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
            <Text variant="rowTitle" numberOfLines={1}>
              {r.title}
            </Text>
            <Text variant="meta" numberOfLines={1}>
              {`${r.subscribers} copying · ${r.kind === 'monthly' ? 'monthly' : 'profit share'} · ${money(r.settledUsdc)} settled`}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
            <Text variant="rowValue" style={{ fontVariant: ['tabular-nums'] }}>
              {money(r.net ?? r.accruedUsdc + r.settledUsdc)}
            </Text>
            <Text variant="meta">{r.gross !== undefined && r.marketFee !== undefined ? `${money(r.gross)} − ${money(r.marketFee)}` : ' '}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Fees you owe creators, by listing, and the payment you sign for each. */
function Owe({ e, loading, onSettled }: { e?: Earnings; loading: boolean; onSettled: () => void }) {
  const { state, settle, reset } = useSettle(onSettled);
  const [open, setOpen] = useState<string | null>(null);
  if (!e) return loading ? <LoadingRows count={2} height={68} /> : null;
  const accrued = e.asSubscriber.fees.filter((f) => f.status === 'accrued');
  const groups = new Map<string, typeof accrued>();
  for (const f of accrued) groups.set(f.strategyId, [...(groups.get(f.strategyId) ?? []), f]);
  const list = [...groups.entries()];
  const chosen = open ? groups.get(open) : undefined;
  const sum = (k: 'gross' | 'marketFee' | 'net', fs: typeof accrued) => fs.reduce((a, f) => a + (f[k] ?? (k === 'gross' ? f.usdc : 0)), 0);

  return (
    <View style={{ gap: space.s10 }}>
      {e.treasuryConfigured === false ? (
        <NoticeCard tone="setup" title="Paying fees is not set up" body="XORR's treasury has no address on this server." detail="Setup required: XORR_TREASURY_ADDRESS" />
      ) : null}
      {list.length === 0 ? (
        <EmptyLine title="You owe nothing" />
      ) : (
        <View>
          {list.map(([sid, fs], i) => (
            <Press
              key={sid}
              accessibilityRole="button"
              accessibilityLabel={`${fs[0]!.title}: ${money(sum('gross', fs))} owed. Pay it.`}
              onPress={() => {
                reset();
                setOpen(sid);
              }}
              style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64, paddingVertical: space.s10 }, i === list.length - 1 ? null : divider]}
            >
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {fs[0]!.title}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {`${fs.length} fee${fs.length === 1 ? '' : 's'} · since ${day(Date.parse(fs[fs.length - 1]!.at))}`}
                </Text>
              </View>
              <Text variant="rowValue" style={{ fontVariant: ['tabular-nums'] }}>
                {money(sum('gross', fs))}
              </Text>
            </Press>
          ))}
        </View>
      )}
      {chosen ? (
        <Sheet
          title={chosen[0]!.title}
          subtitle="Pay what you owe"
          onClose={() => setOpen(null)}
          footer={
            state.phase === 'settled' ? (
              <Button label="Done" onPress={() => setOpen(null)} />
            ) : (
              <Button
                label={state.phase === 'preparing' ? 'Preparing' : state.phase === 'signing' ? 'Sign in your wallet' : state.phase === 'failed' ? 'Try again' : `Pay ${money(sum('gross', chosen))}`}
                loading={state.phase === 'preparing' || state.phase === 'signing'}
                onPress={() => settle(chosen.map((f) => f.id))}
                testID="settle-pay"
              />
            )
          }
        >
          <View>
            <KV label="You pay" value={money(sum('gross', chosen))} strong />
            <KV label="To the creator" value={money(sum('net', chosen))} />
            <KV label={`To XORR · ${chosen[0]!.marketFeePct ?? e.marketFeePct ?? '?'}%`} value={money(sum('marketFee', chosen))} last={state.phase !== 'settled'} />
            {state.phase === 'settled' ? <KV label="Signature" value={shortHash(state.signature, 8, 6)} last /> : null}
          </View>
          {state.phase === 'failed' ? (
            <Text variant="meta" color={colors.warn} style={{ paddingTop: space.s10 }} numberOfLines={5}>
              {state.message}
            </Text>
          ) : state.phase === 'settled' ? (
            <Text variant="meta" style={{ paddingTop: space.s10 }}>
              Settled, read back from the chain
            </Text>
          ) : null}
        </Sheet>
      ) : null}
    </View>
  );
}
