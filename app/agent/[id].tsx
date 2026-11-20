/**
 * One agent's profile (2026-11-20, rebuilt in Clashy's profile arrangement for the v10 round).
 *
 * Top to bottom: the agent's face and its actions (Hire, or Fund, Withdraw and Look now), its name and whose it is, four
 * stat tiles (30-day P&L, win rate, trades, the USDC in its own wallet), its recorded P&L as a chart, then four tabs:
 *
 *   - Trades: the runs of the strategies that are its, each one opening its receipt;
 *   - Strategies: the strategies it runs here and the Strategy Market listings it copies;
 *   - Limits: its own rules, the signal budget it hires strategies with, and the wallet-wide risk profile;
 *   - Receipts: every line the activity record holds under its name, a transaction one tap away where there is one.
 *
 * Every figure is the executor's: `/agents` for the record, `/agents/history/:agent` for the chart (snapshots every 15
 * minutes, never back-filled), `/agents/:id/wallet` read from the chain, `/runs`, `/activity` and `/me/subscriptions`.
 * A part that did not answer says so in its own place.
 *
 * Which strategies are "its": strategies are not tagged by agent in the data, so `agentStrategiesOf` reads the strategy
 * kind each agent's mandate covers, and an exit an agent armed itself is that agent's.
 */
import React, { useState } from 'react';
import { isSolana } from '@/chain';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { spendPhrase } from '@/strategies/spend';
import { system, type AgentPolicy, type StrategyRunRow } from '@/data/system';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import {
  AgentOrb,
  AreaChart,
  BackButton,
  ChipTabs,
  EmptyLine,
  ErrorState,
  GlassDisc,
  IconButton,
  InlineError,
  PanelRow,
  Placeholder,
  Press,
  Screen,
  Text,
  TextTabs,
  colors,
  divider,
  money,
  quantity,
  radius,
  size,
  space,
  vsStart,
} from '@/ui';
import { Icon } from '@/design/Icon';
import { Rise } from '@/ui/Rise';
import { TabFade } from '@/ui/TabFade';
import { agentGradient } from '@/design/gradients';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { when } from '@/format';
import { winRate } from '@/state/derived';
import { setupFor } from '@/strategies/ladder';
import { agentKinds, agentStrategiesOf, STATE_LABEL, useHireAgent, useLookNow } from '@/agents/useAgentActions';
import { AGENT_RANGES, agentHistory, shortAddress, type AgentRange } from '@/agents/agentHistory';
import { useDesktop } from '@/desktop/useDesktop';
import { WebAgentDetail } from '@/web/agent/WebAgentDetail';
import { SignalBudgetSection } from '@/strategyMarket/SignalBudgetSection';
import { strategyMarket } from '@/strategyMarket/api';
import { returnPct } from '@/strategyMarket/format';

const ORB = 84 as const;
const CHART_H = 150;

type Tab = 'trades' | 'strategies' | 'limits' | 'receipts';

/** A desktop window gets the agent's page in the desktop app's parts (`src/web/agent`); the phone layout is unchanged. */
export default function AgentDetail() {
  return useDesktop() ? <WebAgentDetail /> : <MobileAgentDetail />;
}

function MobileAgentDetail() {
  const goBack = useGoBack();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  // `listAgents` throws when /agents cannot answer, so a failed read reaches the ErrorState below
  // rather than passing for an agent with a record of zeros. Signed out, that asks for a sign-in.
  const agents = useAsync(() => repos.bot.listAgents(), []);
  const agent = (agents.data ?? []).find((a) => a.id === id || a.personaId === id);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter, height: size.headerStack, flexDirection: 'row', alignItems: 'center' }}>
        <BackButton onPress={goBack} />
        <View style={{ flex: 1 }} />
        {agent && (agent.hired || agent.custom) ? (
          <IconButton
            name="gear"
            accessibilityLabel={`${agent.name}'s rules`}
            circle={40}
            background={colors.control}
            color={colors.ink}
            onPress={() => router.push(`/agent/policy?id=${encodeURIComponent(agent.id)}`)}
          />
        ) : null}
      </View>
      {agents.error ? (
        <View style={{ paddingHorizontal: space.gutter }}>
          <ErrorState error={agents.error} onRetry={agents.reload} />
        </View>
      ) : !agent && agents.loading ? (
        <View style={{ gap: space.s12, paddingHorizontal: space.gutter, marginTop: space.s8 }}>
          <Placeholder width={ORB} height={ORB} style={{ borderRadius: radius.full }} />
          <Placeholder width={200} height={28} />
          <Placeholder width={240} height={14} />
          <Placeholder height={64} style={{ marginTop: space.s12 }} />
          <Placeholder height={CHART_H} />
        </View>
      ) : !agent ? (
        <View style={{ paddingHorizontal: space.gutter }}>
          <EmptyLine title="No such agent" line="It isn't on this wallet's roster" />
        </View>
      ) : (
        <Profile agent={agent} reload={agents.reload} />
      )}
    </Screen>
  );
}

type AgentRow = NonNullable<Awaited<ReturnType<typeof repos.bot.listAgents>>[number]>;

const TABS: readonly Tab[] = ['trades', 'strategies', 'limits', 'receipts'];

function Profile({ agent, reload }: { agent: AgentRow; reload: () => void }) {
  const router = useRouter();
  // `?tab=receipts` opens on that tab, so a link can land on an agent's receipts or limits.
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const yours = !!(agent.hired || agent.custom);
  const [tab, setTab] = useState<Tab>(TABS.includes(asked as Tab) ? (asked as Tab) : 'trades');
  const [range, setRange] = useState<AgentRange>('1W');

  const strategies = useAsync(() => repos.strategies.list(), []);
  const wallet = useAsync(() => (isSolana && yours ? system.agentWallet(agent.id) : Promise.resolve(null)), [agent.id, yours]);
  const history = useAsync(
    () => (yours && agent.personaId ? agentHistory(agent.personaId, range) : Promise.resolve(null)),
    [agent.personaId, range, yours],
  );
  const runs = useAsync(() => (yours ? system.runs(100) : Promise.resolve([] as StrategyRunRow[])), [yours]);
  const activity = useAsync(() => (yours ? repos.activity.list() : Promise.resolve([])), [yours]);
  const subs = useAsync(() => (yours ? strategyMarket.subscriptions('active') : Promise.resolve(null)), [yours]);
  useFreshOnReturn(wallet);
  useFreshOnReturn(strategies);

  const mine = agentStrategiesOf(agent, strategies.data ?? []);
  const mineIds = new Set(mine.map((s) => s.id));
  const trades = (runs.data ?? []).filter((r) => mineIds.has(r.strategyId) && r.status !== 'skipped');
  const receipts = (activity.data ?? []).filter((e) => e.agent === agent.name);
  const copies = (subs.data?.subscriptions ?? []).filter((s) => s.agentId === agent.id);
  const setup = setupFor(agentKinds(agent));
  const { hire, hiring, hireError, justHired } = useHireAgent(agent, reload);
  const look = useLookNow(agent.id);

  const w = wallet.data;
  const points = history.data?.points ?? [];
  const pnlSeries = points.map((p) => p.pnlUsd);
  const flat = pnlSeries.every((v) => v === pnlSeries[0]);
  const lastPnl = pnlSeries.length ? pnlSeries[pnlSeries.length - 1]! : agent.pnl30d;
  const pnlColor = (n: number) => (n > 0 ? colors.up : n < 0 ? colors.down : colors.ink);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s44 }}>
      {/* Clashy's head: the face on the left, the actions on the right, level with its foot. */}
      <Rise index={0} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s12, marginTop: space.s8 }}>
        <AgentOrb
          gradient={agentGradient(agent.name)}
          identity={agent.name}
          size={ORB}
          face
          stage={hiring || look.busy ? 'executing' : justHired || look.out?.executed ? 'filled' : undefined}
        />
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: space.s8, paddingBottom: space.s6 }}>
          {!yours ? (
            <Pill label={hiring ? 'Hiring' : `Hire ${agent.name}`} primary disabled={hiring} onPress={() => void hire()} testID="agent-hire" />
          ) : isSolana ? (
            <>
              <Pill
                label="Fund"
                primary
                onPress={() => router.push(`/agent/wallet?id=${encodeURIComponent(agent.id)}&mode=fund`)}
                testID="agent-fund"
              />
              <Pill
                label="Withdraw"
                disabled={!w || !(w.usdc > 0)}
                onPress={() => router.push(`/agent/wallet?id=${encodeURIComponent(agent.id)}&mode=withdraw`)}
                testID="agent-withdraw"
              />
              {!agent.custom ? (
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`Ask ${agent.name} to look now`}
                  hitHeight={size.hit}
                  hitWidth={size.hit}
                  disabled={look.busy}
                  onPress={() => void look.look()}
                  testID="agent-look"
                >
                  <GlassDisc>
                    <Icon name="search" size={18} color={look.busy ? colors.ink40 : colors.ink} />
                  </GlassDisc>
                </Press>
              ) : null}
            </>
          ) : null}
        </View>
      </Rise>

      {/* Name, whose it is, and what it does. */}
      <Rise index={1} style={{ marginTop: space.s12, gap: space.s4 }}>
        <Text variant="title" numberOfLines={1}>
          {agent.name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {[
            agent.custom ? 'Made by you' : agent.hired ? 'Hired by you' : 'Not hired',
            w?.address ? shortAddress(w.address) : null,
            agent.custom ? 'your agent' : 'XORR persona',
          ]
            .filter(Boolean)
            .join(' \u00B7 ')}
        </Text>
        <Text variant="body" color={colors.ink70} numberOfLines={2}>
          {agent.role}
        </Text>
        {hireError ? (
          <Text variant="meta" color={colors.down}>
            {hireError}
          </Text>
        ) : null}
      </Rise>

      {/* Asked to look now: the fill, or why it took nothing. */}
      {look.out || look.error ? (
        <View style={{ marginTop: space.s12, paddingVertical: space.s10, ...divider }} testID={look.out?.executed ? 'agent-look-filled' : 'agent-look-held'}>
          {look.out?.executed ? (
            <Press accessibilityRole="button" accessibilityLabel="Open the receipt" onPress={() => router.push(`/trades/${look.out!.executed ? look.out!.signature : ''}` as never)}>
              <Text variant="rowTitle">{`Bought ${quantity(look.out.units)} ${look.out.symbol} for ${money(look.out.usd)}`}</Text>
              <Text variant="meta" numberOfLines={2}>
                {look.out.reason}
              </Text>
            </Press>
          ) : (
            <Text variant="meta" color={look.error ? colors.down : colors.ink55}>
              {look.error ?? (look.out && !look.out.executed ? look.out.detail : '')}
            </Text>
          )}
        </View>
      ) : null}

      {/* The four stat tiles. */}
      <Rise index={2} style={{ flexDirection: 'row', gap: space.s8, marginTop: space.s16 }}>
        <Tile label="30d P&L" value={money(agent.pnl30d, { signed: true })} color={pnlColor(agent.pnl30d)} />
        <Tile label="Win rate" value={winRate(agent)} />
        <Tile label="Trades" value={String(agent.trades)} />
        <Tile label="Wallet" value={!yours || !isSolana ? '\u2014' : w ? money(w.usdc) : wallet.error ? '!' : '\u2026'} />
      </Rise>
      {wallet.error ? <InlineError error={wallet.error} onRetry={wallet.reload} label="Its wallet" /> : null}

      {/* The recorded P&L, as Clashy's P&L card. */}
      <Rise index={3} style={{ marginTop: space.s16, backgroundColor: colors.surfaceAlt, borderRadius: radius.panelLg, padding: space.s16, gap: space.s10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="rowTitle" style={{ flex: 1 }}>
            P&L
          </Text>
          <Text variant="rowValue" color={pnlColor(lastPnl)} figure="market">
            {money(lastPnl, { signed: true })}
          </Text>
          <Text variant="meta">{'  30 days'}</Text>
        </View>
        {!yours ? (
          <EmptyLine title="No record yet" line="Its P&L is recorded once it is hired" style={{ paddingVertical: space.s8 }} />
        ) : history.error ? (
          <InlineError error={history.error} onRetry={history.reload} label="Its record" />
        ) : !history.data ? (
          <Placeholder height={CHART_H} />
        ) : pnlSeries.length < 2 ? (
          <EmptyLine title="Nothing recorded yet" line="Recorded every 15 minutes" style={{ paddingVertical: space.s8 }} />
        ) : (
          <AreaChart
            data={pnlSeries}
            height={CHART_H}
            color={flat ? colors.ink55 : lastPnl >= pnlSeries[0]! ? colors.up : colors.down}
            figure="market"
            endDot
            drawIn
            seriesKey={range}
            // A record that has not moved sits mid-chart, not pinned to the top edge of an empty box.
            bounds={flat ? { min: pnlSeries[0]! - 1, max: pnlSeries[0]! + 1 } : undefined}
            times={points.map((p) => p.at)}
            formatValue={vsStart(pnlSeries[0])}
            accessibilityLabel={`${agent.name}'s 30-day P&L over time`}
          />
        )}
        {yours ? <ChipTabs options={AGENT_RANGES} value={range} onChange={setRange} /> : null}
      </Rise>

      <Rise index={4} style={{ marginTop: space.s16 }}>
        <TextTabs
          testID="agent-tabs"
          options={[
            { value: 'trades', label: 'Trades', badge: yours && trades.length ? String(trades.length) : undefined },
            { value: 'strategies', label: 'Strategies', badge: yours && mine.length + copies.length ? String(mine.length + copies.length) : undefined },
            { value: 'limits', label: 'Limits' },
            { value: 'receipts', label: 'Receipts', badge: yours && receipts.length ? String(receipts.length) : undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
      </Rise>
      <TabFade tab={tab}>
        {tab === 'trades' ? (
          !yours ? (
            <EmptyLine title="No trades" line="It trades once it is hired" />
          ) : runs.error ? (
            <InlineError error={runs.error} onRetry={runs.reload} label="Its trades" />
          ) : (runs.loading && !runs.data) || (strategies.loading && !strategies.data) ? (
            <Placeholder height={120} />
          ) : trades.length === 0 ? (
            <EmptyLine title="No trades yet" line={mine.length ? 'Its strategies have not traded' : 'It runs no strategy yet'} />
          ) : (
            trades.slice(0, 40).map((r, i) => <TradeRow key={r.id} r={r} last={i === Math.min(trades.length, 40) - 1} onPress={() => router.push(`/runs/${r.id}` as never)} />)
          )
        ) : tab === 'strategies' ? (
          <View>
            {strategies.error ? <InlineError error={strategies.error} onRetry={strategies.reload} label="Strategies" /> : null}
            {strategies.loading && !strategies.data ? <Placeholder height={56} /> : null}
            {mine.map((s) => (
              <PanelRowPlain
                key={s.id}
                title={s.label}
                sub={`${s.symbol} \u00B7 ${s.kind === 'exit-rules' ? (isSolana ? 'checked every 30 seconds' : 'checked daily') : spendPhrase(money(s.dailyAllocationUsd), s.cadence)}`}
                value={STATE_LABEL[s.state] ?? s.state}
                valueColor={s.state === 'live' ? colors.ink : colors.ink40}
                onPress={() => router.push(`/strategy/${s.id}`)}
              />
            ))}
            {copies.map((c) => (
              <PanelRowPlain
                key={c.id}
                title={c.strategyTitle ?? 'Strategy'}
                sub={`Copied \u00B7 ${money(c.budgetUsdc, { decimals: 0 })} in${c.strategy ? ` \u00B7 ${returnPct(c.strategy.forward.returnPct)} live` : ''}`}
                value={money(c.paperPnlUsdc, { signed: true })}
                valueColor={pnlColor(c.paperPnlUsdc)}
                onPress={() => router.push({ pathname: '/market/[id]', params: { id: c.strategyId } })}
              />
            ))}
            {subs.error ? <InlineError error={subs.error} onRetry={subs.reload} label="Its copies" /> : null}
            {yours && strategies.data && mine.length === 0 && copies.length === 0 ? <EmptyLine title="Nothing running yet" /> : null}
            {setup && yours ? <PanelRow label="Add a strategy" icon="plus" onPress={() => router.push(setup.route as never)} /> : null}
            <PanelRow label="Copy from the Strategy Market" icon="compass" onPress={() => router.push('/market')} />
          </View>
        ) : tab === 'limits' ? (
          <View style={{ gap: space.s16 }}>
            <LimitRows agentId={agent.id} policy={(agent.riskLimits ?? {}) as AgentPolicy} editable={yours} />
            <SignalBudgetSection agentId={agent.id} agentName={agent.name} hired={!!agent.hired} />
          </View>
        ) : !yours ? (
          <EmptyLine title="No receipts" line="Its record starts when it is hired" />
        ) : activity.error ? (
          <InlineError error={activity.error} onRetry={activity.reload} label="Its record" />
        ) : activity.loading && !activity.data ? (
          <Placeholder height={120} />
        ) : receipts.length === 0 ? (
          <EmptyLine title="Nothing on its record yet" />
        ) : (
          receipts.slice(0, 40).map((e, i) => (
            <Press
              key={e.id}
              accessibilityRole={e.signature ? 'button' : undefined}
              accessibilityLabel={e.action}
              disabled={!e.signature}
              onPress={() => (e.signature ? router.push(`/trades/${e.signature}` as never) : undefined)}
              style={[{ paddingVertical: space.s12, flexDirection: 'row', gap: space.s12, alignItems: 'center' }, i === Math.min(receipts.length, 40) - 1 ? null : divider]}
            >
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {e.action}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {e.detail}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
                {e.amount ? (
                  <Text variant="rowValue" figure="own">
                    {e.amount}
                  </Text>
                ) : null}
                <Text variant="meta">{e.at ? when(Number(e.at)) : e.t}</Text>
              </View>
              {e.signature ? <Icon name="chevron" size={16} color={colors.ink40} /> : null}
            </Press>
          ))
        )}
      </TabFade>
    </ScrollView>
  );
}

/** A small pill beside the face: the primary one in the accent, the rest on the control grey. */
function Pill({
  label,
  primary = false,
  disabled = false,
  onPress,
  testID,
}: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitHeight={size.hit}
      onPress={onPress}
      testID={testID}
      style={{
        height: 40,
        paddingHorizontal: space.s16,
        borderRadius: radius.full,
        backgroundColor: disabled ? colors.control : primary ? colors.accent : colors.control,
        justifyContent: 'center',
      }}
    >
      <Text variant="pill" color={disabled ? colors.ink35 : primary ? colors.accentInk : colors.ink} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

/** One of the four stat tiles: the figure over its label, on the one card grey. */
function Tile({ label, value, color = colors.ink }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.tile, paddingVertical: space.s12, paddingHorizontal: space.s10, gap: space.s4 }}>
      {/* Shrinks to fit rather than truncating: "$0...." is not a figure. */}
      <Text variant="rowValue" color={color} figure="market" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      <Text variant="label" color={colors.ink55} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A run of one of its strategies: Buy or Sell in its trade colour, what and how much, when, and the price. */
function TradeRow({ r, last, onPress }: { r: StrategyRunRow; last: boolean; onPress: () => void }) {
  const sell = r.side === 'sell';
  const filled = r.status === 'filled';
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${sell ? 'Sell' : 'Buy'} ${r.symbol}, ${r.status}`}
      onPress={onPress}
      style={[{ minHeight: 64, paddingVertical: space.s10, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, last ? null : divider]}
    >
      <View style={{ width: 44, height: 24, borderRadius: radius.glyph, backgroundColor: sell ? colors.downBg : colors.upBg, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" color={sell ? colors.down : colors.up}>
          {sell ? 'Sell' : 'Buy'}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {r.units !== null && filled ? `${quantity(r.units)} ${r.symbol}` : r.symbol}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {`${filled ? 'Filled' : r.status === 'blocked' ? 'Blocked' : r.status === 'failed' ? 'Failed' : 'Pending'} \u00B7 ${when(Date.parse(r.at))}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
        <Text variant="rowValue" figure="own" color={filled ? colors.ink : colors.ink55}>
          {r.usd !== null ? money(r.usd) : '\u2014'}
        </Text>
        {r.price !== null && filled ? <Text variant="meta">{`at ${money(r.price)}`}</Text> : null}
      </View>
    </Press>
  );
}

/** A row in a tab: title over a sub-line, a value on the right, a chevron when it opens something. */
function PanelRowPlain({
  title,
  sub,
  value,
  valueColor,
  onPress,
}: {
  title: string;
  sub: string;
  value: string;
  valueColor: string;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[{ minHeight: 64, paddingVertical: space.s10, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Text variant="rowValue" color={valueColor} figure="market" numberOfLines={1}>
        {value}
      </Text>
      <Icon name="chevron" size={16} color={colors.ink40} />
    </Press>
  );
}

/** Its own rules as label/value rows; each opens the rules screen. */
function LimitRows({ agentId, policy, editable }: { agentId: string; policy: AgentPolicy; editable: boolean }) {
  const router = useRouter();
  const open = editable ? () => router.push(`/agent/policy?id=${encodeURIComponent(agentId)}`) : undefined;
  const rows: [string, string][] = [
    ['Most per trade', policy.maxUsdPerTrade ? money(policy.maxUsdPerTrade, { decimals: 0 }) : 'No limit'],
    ['Most per day', policy.maxUsdPerDay ? money(policy.maxUsdPerDay, { decimals: 0 }) : 'Your daily cap'],
    ['Stocks it may buy', policy.symbols?.length ? policy.symbols.join(', ') : 'All'],
    ['While Nasdaq is shut', policy.allowOffHours === false ? 'No' : 'Yes'],
    ['Furthest stop', policy.maxLossPct ? `${policy.maxLossPct}% under the fill` : 'Its own stop'],
  ];
  return (
    <View>
      {rows.map(([label, value]) => (
        <PanelRowValue key={label} label={label} value={value} onPress={open} />
      ))}
      <PanelRowValue label="Risk profile" value="" onPress={() => router.push('/agent/risk')} />
    </View>
  );
}

function PanelRowValue({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const body = (
    <View style={[{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}>
      <Text variant="body" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: space.s6, minWidth: 0 }}>
        {value ? (
          <Text variant="rowValue" color={colors.ink70} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
            {value}
          </Text>
        ) : null}
        {onPress ? <Icon name="chevron" size={16} color={colors.ink40} /> : null}
      </View>
    </View>
  );
  return onPress ? (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      {body}
    </Press>
  ) : (
    body
  );
}

