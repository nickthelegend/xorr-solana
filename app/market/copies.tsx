/**
 * My copies (2026-11-20): every strategy you or your agents copy, with what it has made or lost on the signals it
 * sent (paper P&L sized by the amount, as the executor books it), the fees owed, the last signal, and Stop. Ended copies
 * say why they ended: stopped by you, your stop-if-down limit, or the creator unlisting it.
 *
 * Pause is not offered: the executor has no paused state for a copy, only active or ended.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useLogos } from '@/data/useLogos';
import { repos } from '@/data';
import { apiReason, NotSignedIn } from '@/data/apiError';
import { day, when } from '@/format';
import {
  Button,
  ChipTabs,
  EmptyLine,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Press,
  Screen,
  Sheet,
  SignInPrompt,
  Text,
  colors,
  divider,
  money,
  space,
  wholeMoney,
} from '@/ui';
import { strategyMarket, type MySubscription } from '@/strategyMarket/api';
import { endedReason, instrumentSymbol, priceShort, returnPct } from '@/strategyMarket/format';
import { InstrumentMark } from '@/strategyMarket/parts';
import { KV, Tile, Tiles } from '@/strategyMarket/flow';

type Tab = 'active' | 'ended';

const OUTCOME: Record<string, string> = { proposed: 'Asked you', executed: 'Placed', ticket: 'Ticket', noted: 'Noted', refused: 'Refused' };

export default function MyCopies() {
  const goBack = useGoBack();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('active');
  const all = useAsync(() => strategyMarket.subscriptions('all'), []);
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const agentName = (id: string | null) => (id ? ((agents.data ?? []).find((a) => a.id === id)?.name ?? 'Your agent') : 'You');
  useFreshOnReturn(all);
  const [open, setOpen] = useState<string | null>(null);
  const rows = all.data?.subscriptions ?? [];
  const active = rows.filter((s) => s.status === 'active');
  const ended = rows.filter((s) => s.status !== 'active');
  const shown = tab === 'active' ? active : ended;
  const logos = useLogos(rows.flatMap((s) => (s.instrument ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : [])));
  const pnl = active.reduce((a, s) => a + s.paperPnlUsdc, 0);
  const amount = active.reduce((a, s) => a + s.budgetUsdc, 0);
  const owed = rows.reduce((a, s) => a + s.fees.owedUsdc, 0);
  const chosen = rows.find((s) => s.id === open);

  const header = <HeaderBar onBack={goBack} title={<Text variant="title">My copies</Text>} />;
  if (all.error instanceof NotSignedIn) {
    return (
      <Screen>
        {header}
        <SignInPrompt text="Sign in to see what you copy." />
      </Screen>
    );
  }

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>{header}</View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s30, gap: space.s14 }}>
        <Tiles>
          <Tile label="Copying" value={all.data ? String(active.length) : '—'} />
          <Tile label="Amount" value={all.data ? wholeMoney(amount) : '—'} />
          <Tile label="Signal P&L" value={all.data ? money(pnl, { signed: true }) : '—'} tone={pnl} />
          <Tile label="Fees owed" value={all.data ? money(owed) : '—'} />
        </Tiles>
        <ChipTabs
          options={[
            { value: 'active', label: 'Active', badge: all.data ? String(active.length) : undefined },
            { value: 'ended', label: 'Ended', badge: all.data ? String(ended.length) : undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
        {all.error && !all.data ? (
          <ErrorState error={all.error} onRetry={all.reload} />
        ) : !all.data ? (
          <LoadingRows count={3} height={68} />
        ) : shown.length === 0 ? (
          <EmptyLine
            title={tab === 'active' ? 'Not copying anything' : 'Nothing ended yet'}
            action={tab === 'active' ? 'Find a strategy' : undefined}
            onAction={tab === 'active' ? () => router.push('/market') : undefined}
          />
        ) : (
          <View>
            {shown.map((s, i) => (
              <Press
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={`${s.strategyTitle ?? 'A strategy'}, ${money(s.paperPnlUsdc, { signed: true })}`}
                onPress={() => setOpen(s.id)}
                style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68, paddingVertical: space.s10 }, i === shown.length - 1 ? null : divider]}
              >
                {s.instrument ? <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={44} /> : null}
                <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                  <Text variant="rowTitle" numberOfLines={1}>
                    {s.strategyTitle ?? 'A strategy'}
                  </Text>
                  <Text variant="meta" numberOfLines={1}>
                    {s.status === 'active'
                      ? `${agentName(s.agentId)} · ${wholeMoney(s.budgetUsdc)}${s.limits.stopLossPct ? ` · stop ${s.limits.stopLossPct}%` : ''}`
                      : `${endedReason(s.cancelReason)}${s.cancelledAt ? ` · ${day(Date.parse(s.cancelledAt))}` : ''}`}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
                  <Text
                    variant="rowValue"
                    color={s.paperPnlUsdc > 0 ? colors.up : s.paperPnlUsdc < 0 ? colors.down : colors.ink}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {money(s.paperPnlUsdc, { signed: true })}
                  </Text>
                  <Text variant="meta">{s.strategy ? `live ${returnPct(s.strategy.forward.returnPct)}` : priceShort(s.price)}</Text>
                </View>
              </Press>
            ))}
          </View>
        )}
      </ScrollView>
      {chosen ? <CopySheet s={chosen} by={agentName(chosen.agentId)} onClose={() => setOpen(null)} onChanged={all.reload} /> : null}
    </Screen>
  );
}

function CopySheet({ s, by, onClose, onChanged }: { s: MySubscription; by: string; onClose: () => void; onChanged: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const activeCopy = s.status === 'active';

  async function stop() {
    setBusy(true);
    setError(undefined);
    try {
      await strategyMarket.unsubscribe(s.strategyId, s.agentId);
      onChanged();
      onClose();
    } catch (e) {
      setError(apiReason(e) ?? 'The executor did not end this copy.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={s.strategyTitle ?? 'A strategy'}
      subtitle={activeCopy ? `Copying since ${day(Date.parse(s.startedAt))}` : endedReason(s.cancelReason)}
      onClose={onClose}
      footer={
        <View style={{ gap: space.s10 }}>
          {error ? (
            <Text variant="meta" color={colors.warn}>
              {error}
            </Text>
          ) : null}
          {activeCopy ? (
            confirm ? (
              <View style={{ flexDirection: 'row', gap: space.s10 }}>
                <Button style={{ flex: 1 }} label="Keep it" variant="secondary" onPress={() => setConfirm(false)} />
                <Button style={{ flex: 1 }} label="Stop copying" variant="destructive" loading={busy} onPress={stop} testID="copy-stop-confirm" />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: space.s10 }}>
                <Button style={{ flex: 1 }} label="Open strategy" variant="secondary" onPress={() => { onClose(); router.push({ pathname: '/market/[id]', params: { id: s.strategyId } }); }} />
                <Button style={{ flex: 1 }} label="Stop" variant="secondary" onPress={() => setConfirm(true)} testID="copy-stop" />
              </View>
            )
          ) : (
            <Button label="Open strategy" variant="secondary" onPress={() => { onClose(); router.push({ pathname: '/market/[id]', params: { id: s.strategyId } }); }} />
          )}
        </View>
      }
    >
      <View>
        <KV label="Signal P&L" value={money(s.paperPnlUsdc, { signed: true })} tone={s.paperPnlUsdc} strong />
        <KV label="Copied by" value={by} />
        <KV label="Amount" value={wholeMoney(s.budgetUsdc)} />
        <KV label="Max per trade" value={s.limits.maxUsdcPerTrade ? wholeMoney(s.limits.maxUsdcPerTrade) : 'No cap'} />
        <KV label="Stop if down" value={s.limits.stopLossPct ? `${s.limits.stopLossPct}%` : 'Never'} />
        <KV label="Signals" value={s.autoExecute ? 'Run in my limits' : 'Ask me first'} />
        <KV label="Fees" value={`${money(s.fees.owedUsdc)} owed · ${money(s.fees.settledUsdc)} paid`} last={s.deliveries.length === 0} />
        {s.deliveries.length ? (
          <View style={{ paddingTop: space.s12 }}>
            <Text variant="section">Signals</Text>
            {s.deliveries.slice(0, 6).map((d, i, list) => (
              <View key={d.seq} style={[{ paddingVertical: space.s10, gap: space.s2 }, i === list.length - 1 ? null : divider]}>
                <View style={{ flexDirection: 'row', gap: space.s8 }}>
                  <Text variant="rowTitle" style={{ flex: 1 }} numberOfLines={1}>
                    {`#${d.seq} · ${OUTCOME[d.outcome] ?? d.outcome}`}
                  </Text>
                  {d.pnlUsdc !== null ? (
                    <Text variant="rowValue" color={d.pnlUsdc > 0 ? colors.up : d.pnlUsdc < 0 ? colors.down : colors.ink}>
                      {money(d.pnlUsdc, { signed: true })}
                    </Text>
                  ) : d.usd !== null ? (
                    <Text variant="rowValue">{money(d.usd)}</Text>
                  ) : null}
                </View>
                <Text variant="meta" numberOfLines={2}>
                  {`${when(Date.parse(d.at))} · ${d.detail}`}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <EmptyLine title="No signal since you started" />
        )}
      </View>
    </Sheet>
  );
}
